// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash, createPublicKey, verify } from "node:crypto";
import { type Dirent, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { themeIdSchema as themeId } from "@postmodem/core";
import { BB_COLORS, COLOR_TOKENS, contrast, type Theme, themeContrastFailures } from "@postmodem/ui";
import { unzipSync } from "fflate";
import semver from "semver";
import { z } from "zod";

const styles = {
  "unread-accent": "tr.pm-unread :is(a.topic-title, a.forum-title) { color: var(--pm-color-accent); }",
  "category-border": ".category-title { border-block-end: 2px solid var(--pm-color-focus); }",
  "quote-border": ".bb-quote { border-inline-start-color: var(--pm-color-focus); }",
  "underlined-links": ":is(main, footer) a { text-decoration: underline; text-underline-offset: 0.15em; }",
  "compact-header": ".site-header { padding-block: var(--pm-space-2); }",
} as const;

export type BundleTheme = Theme & { version: string; extraCss: string };

const hex = z.string().regex(/^#[\da-f]{6}$/i);
const palette = z.record(z.enum(COLOR_TOKENS), hex);
const bbColors = z.record(z.enum(BB_COLORS), hex);
const length = z.string().regex(/^(0|\d{1,2}(\.\d{1,2})?(px|rem))$/);
const font = z
  .string()
  .max(200)
  .regex(/^[a-z\d ,"'-]+$/i);
const tokens = z.strictObject({
  light: palette,
  dark: palette,
  bbColors: z.strictObject({ light: bbColors, dark: bbColors }),
  fonts: z.strictObject({ body: font, mono: font }),
  baseSize: z.number().int().min(12).max(24),
  radius: length,
  density: z.enum(["compact", "comfortable"]),
  listing: z
    .strictObject({
      gap: length,
      shadow: z
        .string()
        .max(120)
        .regex(/^[\da-z .,%()#/-]+$/i),
      background: z.enum(["var(--pm-color-surface)", "transparent"]),
    })
    .optional(),
});
const manifest = z.strictObject({
  format: z.literal(1),
  id: themeId,
  kind: z.literal("theme"),
  tier: z.literal(1),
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
  styles: z
    .array(z.enum(Object.keys(styles) as (keyof typeof styles)[]))
    .max(4)
    .optional(),
});

export function parseThemeBundle(id: string, metadata: unknown, data: unknown, version: string): BundleTheme {
  const m = manifest.parse(metadata);
  if (m.id !== id) throw new Error("theme ID must match its filename");
  if (!semver.satisfies(version, m.engine, { includePrerelease: true }))
    throw new Error(`requires Postmodem ${m.engine}`);
  const theme = { id, name: m.name, version: m.version, ...tokens.parse(data) };
  const [failure] = themeContrastFailures(theme);
  if (failure)
    throw new Error(`${failure.variant} ${failure.pair}: ${failure.ratio.toFixed(2)} < ${failure.minimum}`);
  if (m.styles?.includes("unread-accent")) {
    for (const variant of ["light", "dark"] as const) {
      const p = theme[variant];
      for (const surface of ["bg", "surface", "surfaceAlt"] as const) {
        const ratio = contrast(p.accent, p[surface]);
        if (ratio < 4.5) throw new Error(`${variant} accent/${surface}: ${ratio.toFixed(2)} < 4.5`);
      }
    }
  }
  const extraCss = (m.styles ?? []).map((style) => styles[style]).join("\n");
  return { ...theme, extraCss };
}

const MAX_FILE = 64 * 1024;
const MANIFEST = "postmodem.extension.json";
const TOKENS = "tokens.json";
const SIGNATURE = "signature.json";

function readFile(path: string, limit = MAX_FILE) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size > limit) throw new Error("invalid theme bundle file");
  const bytes = readFileSync(path);
  if (bytes.length > limit) throw new Error("theme bundle file too large");
  return bytes;
}

function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(Buffer.from(bytes).toString("utf8"));
  } catch {
    throw new Error("malformed bundle JSON");
  }
}

function archiveReader(file: string) {
  const seen = new Set<string>();
  const entries = unzipSync(readFile(file, 256 * 1024), {
    filter(entry) {
      if (
        ![MANIFEST, TOKENS, SIGNATURE].includes(entry.name) ||
        seen.has(entry.name) ||
        entry.originalSize > MAX_FILE
      )
        throw new Error("invalid theme archive entry");
      seen.add(entry.name);
      return true;
    },
  });
  return (name: string) => {
    const bytes = entries[name];
    if (!bytes || bytes.length > MAX_FILE) throw new Error("missing or oversized theme archive entry");
    return bytes;
  };
}

function checkSignature(bytes: Uint8Array, metadata: Uint8Array, tokens: Uint8Array, keyDir: string) {
  const signature = z
    .strictObject({
      key: themeId,
      signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
    })
    .parse(parseJson(bytes));
  const key = createPublicKey(readFile(join(keyDir, `${signature.key}.pem`), 4096));
  const message = Buffer.concat([
    Buffer.from("postmodem-theme-v1\0"),
    createHash("sha256").update(metadata).digest(),
    createHash("sha256").update(tokens).digest(),
  ]);
  if (
    key.asymmetricKeyType !== "ed25519" ||
    !verify(null, message, key, Buffer.from(signature.signature, "base64"))
  )
    throw new Error("theme bundle signature verification failed");
}

export function readThemeDirectories(root: string, version: string, keyDir: string) {
  let directories: Dirent[];
  try {
    directories = readdirSync(root, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const sources = new Map<string, Dirent[]>();
  for (const entry of directories) {
    const archive = entry.isFile() && entry.name.endsWith(".pmext");
    if (!archive && !entry.isDirectory()) continue;
    const id = archive ? entry.name.slice(0, -6) : entry.name;
    if (themeId.safeParse(id).success) sources.set(id, [...(sources.get(id) ?? []), entry]);
  }
  return [...sources].map(([id, entries]) => {
    try {
      if (entries.length !== 1) throw new Error("duplicate theme bundle ID");
      const entry = entries[0]!;
      const path = join(root, entry.name);
      const read = entry.isDirectory() ? (name: string) => readFile(join(path, name)) : archiveReader(path);
      const metadata = read(MANIFEST);
      const data = read(TOKENS);
      checkSignature(read(SIGNATURE), metadata, data, keyDir);
      return {
        id,
        theme: parseThemeBundle(id, parseJson(metadata), parseJson(data), version),
        problem: null,
      };
    } catch (error) {
      return {
        id,
        theme: null,
        problem:
          error instanceof z.ZodError
            ? error.issues[0]?.path.join(".") || "manifest/tokens"
            : (error as NodeJS.ErrnoException).code
              ? "required bundle file or trusted key unavailable"
              : (error as Error).message,
      };
    }
  });
}
