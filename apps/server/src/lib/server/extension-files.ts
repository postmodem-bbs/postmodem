// SPDX-License-Identifier: AGPL-3.0-or-later
// Extensions on disk (ADR 0026): a directory or a `<id>.pmext` ZIP in <dataDir>/extensions,
// with `postmodem.extension.json` at its root. This part knows nothing about any one kind:
// it reads the folder and the files, checks the manifest every kind shares (format, id, kind,
// name, version, engine range), and hands the rest to that kind's loader (themes:
// theme-bundles.ts). A failed check becomes a problem code the admin panel translates.
// Scans reuse what they read before for every bundle whose files haven't changed.
import { type Dirent, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync } from "fflate";
import semver from "semver";
import { z } from "zod";

export const MANIFEST = "postmodem.extension.json";
const MAX_FILE = 64 * 1024;
const MAX_ARCHIVE = 256 * 1024;

export type ProblemCode =
  | "duplicate"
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

export const extensionIdSchema = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);

const manifestSchema = z.object({
  format: z.literal(1),
  id: extensionIdSchema,
  kind: z.string().max(20),
  tier: z.number().int(),
  name: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[^\n\r*/<>]+$/),
  version: z.string().refine((value) => !!semver.valid(value)),
  engine: z
    .string()
    .max(120)
    .refine((value) => !!semver.validRange(value)),
});
export type Manifest = z.infer<typeof manifestSchema>;

/** Parses a schema, turning its first issue into a problem with the field's path. */
export function parseWith<T>(schema: z.ZodType<T>, value: unknown, code: ProblemCode): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ExtensionProblem(code, result.error.issues[0]?.path.join(".") ?? "");
  return result.data;
}

/** The manifest fields every kind shares; `id` is the directory or file name. */
export function checkManifest(id: string, raw: unknown, engineVersion: string): Manifest {
  const manifest = parseWith(manifestSchema, raw, "manifest");
  if (manifest.id !== id) throw new ExtensionProblem("manifest", "id");
  if (!semver.satisfies(engineVersion, manifest.engine, { includePrerelease: true }))
    throw new ExtensionProblem("engine", manifest.engine);
  return manifest;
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
};

function readFile(path: string, limit: number) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > limit) throw new ExtensionProblem("unreadable", path.split("/").pop());
  return readFileSync(path);
}

/** Size and modification time of every file a bundle may hold: changes when any of them does. */
function stamp(path: string, names: readonly string[]) {
  return names
    .map((name) => {
      try {
        const s = lstatSync(join(path, name));
        return `${s.size}:${s.mtimeMs}`;
      } catch {
        return "-";
      }
    })
    .join("|");
}

export function extensionFolder<T>(
  root: string,
  engineVersion: string,
  loaders: Record<string, KindLoader<T>>,
) {
  const allowed = [MANIFEST, ...new Set(Object.values(loaders).flatMap((l) => l.files))];
  const cache = new Map<string, { stamp: string; result: DiskExtension<T> }>();

  function load(id: string, entry: Dirent): DiskExtension<T> {
    const path = join(root, entry.name);
    let manifest: Manifest | null = null;
    try {
      let read: (name: string) => Uint8Array | undefined;
      if (entry.isDirectory()) {
        read = (name) => {
          try {
            return readFile(join(path, name), MAX_FILE);
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
            throw error instanceof ExtensionProblem ? error : new ExtensionProblem("unreadable", name);
          }
        };
      } else {
        const seen = new Set<string>();
        let files: Record<string, Uint8Array>;
        try {
          files = unzipSync(readFile(path, MAX_ARCHIVE), {
            filter(file) {
              if (!allowed.includes(file.name) || seen.has(file.name) || file.originalSize > MAX_FILE)
                throw new ExtensionProblem("unreadable", file.name);
              seen.add(file.name);
              return true;
            },
          });
        } catch (error) {
          throw error instanceof ExtensionProblem ? error : new ExtensionProblem("unreadable", entry.name);
        }
        read = (name) => files[name];
      }
      const bytes = read(MANIFEST);
      if (!bytes) throw new ExtensionProblem("unreadable", MANIFEST);
      const raw = parseJson(bytes, MANIFEST);
      manifest = checkManifest(id, raw, engineVersion);
      const loader = loaders[manifest.kind];
      if (!loader) throw new ExtensionProblem("kind", manifest.kind);
      return { id, manifest, value: loader.load(manifest, raw, read), problem: null };
    } catch (error) {
      const problem =
        error instanceof ExtensionProblem
          ? { code: error.code, detail: error.detail }
          : { code: "unreadable" as const, detail: (error as NodeJS.ErrnoException).code ?? "" };
      return { id, manifest, value: null, problem };
    }
  }

  return {
    /** Reads the folder. Null when it exists but can't be read, so nothing counts as missing. */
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
        if (extensionIdSchema.safeParse(id).success) sources.set(id, [...(sources.get(id) ?? []), entry]);
      }
      for (const id of cache.keys()) if (!sources.has(id)) cache.delete(id);
      return [...sources].map(([id, found]) => {
        if (found.length !== 1) {
          cache.delete(id);
          return { id, manifest: null, value: null, problem: { code: "duplicate", detail: "" } };
        }
        const entry = found[0]!;
        const key = entry.isDirectory()
          ? `d${stamp(join(root, entry.name), allowed)}`
          : `f${stamp(root, [entry.name])}`;
        const cached = cache.get(id);
        if (cached?.stamp === key) return cached.result;
        const result = load(id, entry);
        cache.set(id, { stamp: key, result });
        return result;
      });
    },
  };
}
