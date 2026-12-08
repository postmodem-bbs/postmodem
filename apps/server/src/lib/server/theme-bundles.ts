// SPDX-License-Identifier: AGPL-3.0-or-later
// Theme bundles (#187, ADR 0026 and its amendment ADR 0028): the theme kind on top of the
// generic loader in extension-files.ts. A bundle carries `tokens.json`, checked against the
// token schema and the contrast thresholds in both colour modes, and may carry `theme.css`,
// appended to the stylesheet generated from the tokens. The CSS is checked so it can't load
// anything from elsewhere (see checkThemeCss); what it does to the page is for the admin who
// enables it to judge.
import { BB_COLORS, COLOR_TOKENS, type Theme, themeContrastFailures } from "@postmodem/ui";
import { z } from "zod";
import { ExtensionProblem, type KindLoader, type Manifest, parseJson, parseWith } from "./extension-files.ts";

export const TOKENS = "tokens.json";
export const CSS = "theme.css";
const MAX_CSS = 64 * 1024;

export type BundleTheme = Theme & { version: string; css: string };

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

/** The manifest fields a theme may have: the shared ones, kind "theme" and tier 1, nothing else. */
const themeManifest = z.strictObject({
  format: z.literal(1),
  id: z.string(),
  kind: z.literal("theme"),
  tier: z.literal(1),
  name: z.string(),
  version: z.string(),
  engine: z.string(),
});

/**
 * Bundle CSS may restyle the page but not reach outside it: no `@import`, no `url()` or
 * `image-set()` (the board's CSP allows images from any https: host, so a selector on an
 * attribute plus a background URL could send page data away), no legacy `expression()`, and no
 * backslash escapes, which could spell any of those. Checked with comments removed.
 */
export function checkThemeCss(css: string): string {
  if (Buffer.byteLength(css) > MAX_CSS) throw new ExtensionProblem("css", "size");
  const text = css.replace(/\/\*[\s\S]*?(\*\/|$)/g, " ").toLowerCase();
  if (text.includes("\\")) throw new ExtensionProblem("css", "\\");
  if (text.includes("</")) throw new ExtensionProblem("css", "</");
  for (const banned of ["@import", "url(", "image-set(", "expression("])
    if (text.includes(banned)) throw new ExtensionProblem("css", banned);
  return css;
}

/** A theme from its checked manifest, its tokens and its CSS. Shipped bundles use it too. */
export function parseTheme(manifest: Manifest, raw: unknown, data: unknown, css: string): BundleTheme {
  parseWith(themeManifest, raw, "manifest");
  const theme = {
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    ...parseWith(tokens, data, "tokens"),
  };
  const [failure] = themeContrastFailures(theme);
  if (failure)
    throw new ExtensionProblem(
      "contrast",
      `${failure.variant} ${failure.pair}: ${failure.ratio.toFixed(2)} < ${failure.minimum}`,
    );
  return { ...theme, css: checkThemeCss(css) };
}

export const themeLoader: KindLoader<BundleTheme> = {
  files: [TOKENS, CSS],
  load(manifest, raw, read) {
    const data = read(TOKENS);
    if (!data) throw new ExtensionProblem("unreadable", TOKENS);
    const css = read(CSS);
    return parseTheme(manifest, raw, parseJson(data, TOKENS), css ? Buffer.from(css).toString("utf8") : "");
  },
};
