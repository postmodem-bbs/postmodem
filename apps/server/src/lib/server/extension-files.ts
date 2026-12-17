// SPDX-License-Identifier: AGPL-3.0-or-later
// Extensions on disk (ADR 0026): a directory or a `<id>.pmext` ZIP in <dataDir>/extensions,
// with `postmodem.extension.json` at its root. This part knows nothing about any one kind:
// it reads the folder and the files, checks the manifest every kind shares
// (PLATFORM-SERVICES §1), and hands the rest to that kind's loader (themes: theme-bundles.ts).
// A failed check becomes a problem code the admin panel translates. Each bundle also gets a
// digest of its files, which is what an admin enables (ADR 0028). Scans reuse what they read
// before for every bundle whose files haven't changed.
import { createHash } from "node:crypto";
import { type Dirent, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { extensionKeySchema } from "@postmodem/core";
import { Unzip, UnzipInflate } from "fflate";
import semver from "semver";
import { z } from "zod";

/** Where installed bundles live (CONTAINERS.md §2.4); backups include it. */
export const extensionsDir = (dataDir: string) => join(dataDir, "extensions");

export const MANIFEST = "postmodem.extension.json";
export const MANIFEST_SCHEMA = "https://schemas.postmodem.app/extension/1.json";
/**
 * The extension API version a manifest's `engine` range is checked against (PLATFORM-SERVICES
 * §1.2, ADR 0031): the SDK and, for themes, the tokens and the markup their CSS relies on. It
 * is not the board's version, so a board release that breaks nothing disables nothing. Only a
 * breaking change to that API gives it a new major version.
 */
export const EXTENSION_API_VERSION = "1.0.0";
/** Limits on the decoded bytes, whatever the archive says about itself. */
const MAX_FILE = 64 * 1024;
const MAX_TOTAL = 192 * 1024;
export const MAX_ARCHIVE = 256 * 1024;
/** Compressed bytes fed to the inflater at a time, so a ZIP bomb stops near the limit. */
const UNZIP_CHUNK = 512;

export type ProblemCode =
  | "duplicate"
  | "reserved"
  | "unreadable"
  | "malformed"
  | "manifest"
  | "kind"
  | "engine"
  | "tokens"
  | "contrast"
  | "css";

export type Problem = { code: ProblemCode; detail: string };

/** A failed check. `detail` is data for the admin (a file name, a field path, a ratio), not prose. */
export class ExtensionProblem extends Error {
  readonly code: ProblemCode;
  readonly detail: string;
  constructor(code: ProblemCode, detail = "") {
    super(detail ? `${code}: ${detail}` : code);
    this.code = code;
    this.detail = detail;
  }
}

/** Shown in the admin panel and in a CSS comment: one line, no comment or markup characters. */
const label = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[^\n\r*/<>]+$/);

/** The manifest's shared fields (PLATFORM-SERVICES §1). Unknown keys are an error. */
const manifestSchema = z.strictObject({
  $schema: z.literal(MANIFEST_SCHEMA),
  id: extensionKeySchema,
  kind: z.enum(["package", "add-on", "module", "theme"]),
  tier: z.union([z.literal(1), z.literal(2)]),
  mode: z.enum(["declarative", "island", "inline"]),
  version: z.string().refine((value) => !!semver.valid(value)),
  engine: z
    .string()
    .max(120)
    .refine((value) => !!semver.validRange(value)),
  name: z
    .record(z.string().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/), label)
    .refine((names) => Object.hasOwn(names, "en"), { path: ["en"] }),
});
export type Manifest = z.infer<typeof manifestSchema>;

/** Parses a schema, turning its first issue into a problem with the field's path. */
export function parseWith<T>(schema: z.ZodType<T>, value: unknown, code: ProblemCode): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const path = issue?.path.join(".") ?? "";
  const keys = issue?.code === "unrecognized_keys" ? issue.keys.join(",") : "";
  throw new ExtensionProblem(code, [path, keys].filter(Boolean).join("."));
}

/** The manifest fields every kind shares; `id` is the directory or file name. */
export function checkManifest(id: string, raw: unknown): Manifest {
  const manifest = parseWith(manifestSchema, raw, "manifest");
  if (manifest.id !== id) throw new ExtensionProblem("manifest", "id");
  return manifest;
}

/**
 * Whether the board's extension API is in the manifest's range. Separate from checkManifest, so
 * an incompatible extension keeps its manifest and is listed with its name and version (ADR 0031).
 */
export function checkEngine(manifest: Manifest, apiVersion: string) {
  if (!semver.satisfies(apiVersion, manifest.engine, { includePrerelease: true }))
    throw new ExtensionProblem("engine", manifest.engine);
}

export function parseJson(bytes: Uint8Array, name: string): unknown {
  try {
    return JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch {
    throw new ExtensionProblem("malformed", name);
  }
}

/** What one kind adds: the files it may carry besides the manifest, and its own checks. */
export interface KindLoader<T> {
  files: readonly string[];
  load(manifest: Manifest, raw: unknown, read: (name: string) => Uint8Array | undefined): T;
}

export type DiskExtension<T> = {
  id: string;
  manifest: Manifest | null;
  value: T | null;
  problem: Problem | null;
  /** The digest of the bundle's files, as an admin enables it; null if they couldn't be read. */
  digest: string | null;
};

/** A digest of a bundle's files: the same for a directory and a ZIP with the same contents. */
export function bundleDigest(files: Record<string, Uint8Array>): string {
  const hash = createHash("sha256");
  for (const name of Object.keys(files).sort()) {
    const bytes = files[name]!;
    hash.update(`${name}\0${bytes.length}\0`).update(bytes);
  }
  return hash.digest("hex").slice(0, 32);
}

function readFile(path: string, limit: number) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > limit) throw new ExtensionProblem("unreadable", path.split("/").pop());
  return readFileSync(path);
}

/** A directory bundle's files: only the names a kind allows, each within the limit. */
export function readDirectory(path: string, allowed: readonly string[]): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  let total = 0;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (!allowed.includes(entry.name) || !entry.isFile())
      throw new ExtensionProblem("unreadable", entry.name);
    const bytes = readFile(join(path, entry.name), MAX_FILE);
    total += bytes.length;
    if (total > MAX_TOTAL) throw new ExtensionProblem("unreadable", entry.name);
    files[entry.name] = bytes;
  }
  return files;
}

/**
 * A `.pmext` bundle's files. Sizes are counted as the bytes come out of the inflater, not taken
 * from the archive's own headers, and the input is fed in small pieces so an archive that
 * inflates to far more than the limits stops close to them.
 */
export function readArchive(bytes: Uint8Array, allowed: readonly string[]): Record<string, Uint8Array> {
  const chunks: Record<string, Uint8Array[]> = {};
  const done = new Set<string>();
  let total = 0;
  let failure: ExtensionProblem | null = null;
  const unzip = new Unzip();
  unzip.register(UnzipInflate);
  unzip.onfile = (file) => {
    if (failure) return;
    if (!allowed.includes(file.name) || Object.hasOwn(chunks, file.name)) {
      failure = new ExtensionProblem("unreadable", file.name);
      return;
    }
    const parts: Uint8Array[] = [];
    chunks[file.name] = parts;
    let size = 0;
    file.ondata = (error, chunk, final) => {
      if (failure) return;
      size += chunk?.length ?? 0;
      total += chunk?.length ?? 0;
      if (error || size > MAX_FILE || total > MAX_TOTAL) {
        failure = new ExtensionProblem("unreadable", file.name);
        return;
      }
      parts.push(chunk);
      if (final) done.add(file.name);
    };
    file.start();
  };
  try {
    for (let at = 0; at < bytes.length && !failure; at += UNZIP_CHUNK)
      unzip.push(bytes.subarray(at, at + UNZIP_CHUNK), at + UNZIP_CHUNK >= bytes.length);
  } catch {
    failure ??= new ExtensionProblem("unreadable", "");
  }
  if (failure) throw failure;
  // Anything that isn't a ZIP gives no files rather than an error.
  if (!Object.keys(chunks).length) throw new ExtensionProblem("unreadable", "");
  const files: Record<string, Uint8Array> = {};
  for (const [name, parts] of Object.entries(chunks)) {
    if (!done.has(name)) throw new ExtensionProblem("unreadable", name);
    files[name] = Buffer.concat(parts);
  }
  return files;
}

/** Changes when any file in a directory bundle, or the archive, changes. */
function stamp(path: string, directory: boolean) {
  const entry = (p: string) => {
    const s = lstatSync(p);
    return `${s.size}:${s.mtimeMs}`;
  };
  try {
    if (!directory) return `f${entry(path)}`;
    const names = readdirSync(path).sort();
    return `d${names.map((name) => `${name}=${entry(join(path, name))}`).join("|")}`;
  } catch {
    return "-";
  }
}

/** The files every loader may read, the manifest first. */
export const allowedFiles = <T>(loaders: Partial<Record<Manifest["kind"], KindLoader<T>>>) => [
  MANIFEST,
  ...new Set(Object.values(loaders).flatMap((l) => l?.files ?? [])),
];

/**
 * Checks a bundle's files: the manifest, `engine`, then the kind's own checks. The same checks
 * whether the files came from a directory, a `.pmext` or `postmodem ext pack` (extension-pack.ts).
 */
export function checkBundle<T>(
  id: string,
  files: Record<string, Uint8Array>,
  apiVersion: string,
  loaders: Partial<Record<Manifest["kind"], KindLoader<T>>>,
): DiskExtension<T> {
  const digest = bundleDigest(files);
  let manifest: Manifest | null = null;
  try {
    const bytes = files[MANIFEST];
    if (!bytes) throw new ExtensionProblem("unreadable", MANIFEST);
    const raw = parseJson(bytes, MANIFEST);
    manifest = checkManifest(id, raw);
    checkEngine(manifest, apiVersion);
    const loader = loaders[manifest.kind];
    if (!loader) throw new ExtensionProblem("kind", manifest.kind);
    const read = (name: string) => (Object.hasOwn(files, name) ? files[name] : undefined);
    return { id, manifest, value: loader.load(manifest, raw, read), problem: null, digest };
  } catch (error) {
    const problem =
      error instanceof ExtensionProblem
        ? { code: error.code, detail: error.detail }
        : { code: "unreadable" as const, detail: (error as NodeJS.ErrnoException).code ?? "" };
    return { id, manifest, value: null, problem, digest };
  }
}

export function extensionFolder<T>(
  root: string,
  apiVersion: string,
  loaders: Partial<Record<Manifest["kind"], KindLoader<T>>>,
) {
  const allowed = allowedFiles(loaders);
  const cache = new Map<string, { stamp: string; result: DiskExtension<T> }>();

  function load(id: string, entry: Dirent): DiskExtension<T> {
    const path = join(root, entry.name);
    let files: Record<string, Uint8Array>;
    try {
      files = entry.isDirectory()
        ? readDirectory(path, allowed)
        : readArchive(readFile(path, MAX_ARCHIVE), allowed);
    } catch (error) {
      const problem =
        error instanceof ExtensionProblem
          ? { code: error.code, detail: error.detail }
          : { code: "unreadable" as const, detail: (error as NodeJS.ErrnoException).code ?? entry.name };
      return { id, manifest: null, value: null, problem, digest: null };
    }
    return checkBundle(id, files, apiVersion, loaders);
  }

  return {
    /**
     * Reads the folder. An empty list when there is no folder; null when it exists but can't be
     * read. Either way only this process's view changes: nothing here writes board state.
     */
    scan(): DiskExtension<T>[] | null {
      let entries: Dirent[];
      try {
        entries = readdirSync(root, { withFileTypes: true });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") {
          cache.clear();
          return [];
        }
        return null;
      }
      const sources = new Map<string, Dirent[]>();
      for (const entry of entries) {
        const archive = entry.isFile() && entry.name.endsWith(".pmext");
        if (!archive && !entry.isDirectory()) continue;
        const id = archive ? entry.name.slice(0, -".pmext".length) : entry.name;
        if (extensionKeySchema.safeParse(id).success) sources.set(id, [...(sources.get(id) ?? []), entry]);
      }
      for (const id of cache.keys()) if (!sources.has(id)) cache.delete(id);
      return [...sources].map(([id, found]) => {
        if (found.length !== 1) {
          cache.delete(id);
          return {
            id,
            manifest: null,
            value: null,
            problem: { code: "duplicate", detail: "" },
            digest: null,
          };
        }
        const entry = found[0]!;
        const key = stamp(join(root, entry.name), entry.isDirectory());
        const cached = cache.get(id);
        if (cached?.stamp === key && key !== "-") return cached.result;
        const result = load(id, entry);
        cache.set(id, { stamp: key, result });
        return result;
      });
    },
  };
}
