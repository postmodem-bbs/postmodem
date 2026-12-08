// SPDX-License-Identifier: AGPL-3.0-or-later
// Theme bundles (#187, ADR 0026 and its amendment ADR 0028): the theme kind on top of the
// generic loader in extension-files.ts. A bundle carries `tokens.json`, checked against the
// token schema and the contrast thresholds in both colour modes, and may carry `theme.css`,
// rebuilt from an allow list by theme-css.ts. Every token value ends up in a custom property,
// so each one has a strict grammar that can't express a function call (no `url()` through a
// token either).
import { BB_COLORS, COLOR_TOKENS, type Theme, themeContrastFailures } from "@postmodem/ui";
import { z } from "zod";
import { ExtensionProblem, type KindLoader, type Manifest, parseJson, parseWith } from "./extension-files.ts";
import { processThemeCss } from "./theme-css.ts";

export const TOKENS = "tokens.json";
export const CSS = "theme.css";

/** A loaded theme: the tokens, its name in every language it has, and its processed CSS. */
export type BundleTheme = Theme & { version: string; names: Record<string, string>; css: string };

const hex = z.string().regex(/^#[\da-f]{6}$/i);
const palette = z.record(z.enum(COLOR_TOKENS), hex);
const bbColors = z.record(z.enum(BB_COLORS), hex);
const LENGTH = /^(0|\d{1,2}(\.\d{1,2})?(px|rem))$/;
const length = z.string().regex(LENGTH);
const font = z
  .string()
  .max(200)
  .regex(/^[a-z\d ,"'-]+$/i);

const SHADOW_LENGTH = /^(0|-?\d{1,3}(\.\d{1,2})?(px|rem|em))$/;
const SHADOW_COLOR = /^(#[\da-f]{3,8}|(rgba?|hsla?)\((\d|\.|%|\s|,|\/|deg){1,60}\))$/i;

/**
 * A `box-shadow` value from a small grammar: `none`, or up to four comma-separated shadows of
 * an optional `inset`, two to four lengths and at most one colour (hex, rgb[a] or hsl[a] with
 * numbers only). Anything else, any other function included, is refused.
 */
export function isShadow(value: string): boolean {
  if (value === "none") return true;
  const layers = value.split(/,(?![^(]*\))/);
  if (layers.length > 4) return false;
  return layers.every((layer) => {
    const parts = layer.trim().match(/(rgba?|hsla?)\([^()]*\)|[^\s()]+|[()]/gi) ?? [];
    // Every character belongs to a part: nothing between them the grammar didn't look at.
    if (parts.join("").replace(/\s/g, "") !== layer.replace(/\s/g, "")) return false;
    let lengths = 0;
    let colors = 0;
    let inset = 0;
    for (const part of parts) {
      if (part.toLowerCase() === "inset") inset++;
      else if (SHADOW_LENGTH.test(part)) lengths++;
      else if (SHADOW_COLOR.test(part)) colors++;
      else return false;
    }
    return lengths >= 2 && lengths <= 4 && colors <= 1 && inset <= 1;
  });
}

export const tokensSchema = z.strictObject({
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
      shadow: z.string().max(160).refine(isShadow),
      background: z.enum(["var(--pm-color-surface)", "transparent"]),
    })
    .optional(),
});

/** A theme from its checked manifest, its tokens and its CSS. Shipped bundles use it too. */
export function parseTheme(manifest: Manifest, data: unknown, css: string): BundleTheme {
  if (manifest.kind !== "theme") throw new ExtensionProblem("kind", manifest.kind);
  // A theme is tokens and CSS: no code, so tier 1 and declarative (PLATFORM-SERVICES §1).
  if (manifest.tier !== 1) throw new ExtensionProblem("manifest", "tier");
  if (manifest.mode !== "declarative") throw new ExtensionProblem("manifest", "mode");
  const theme = {
    id: manifest.id,
    name: manifest.name.en!,
    names: manifest.name,
    version: manifest.version,
    ...parseWith(tokensSchema, data, "tokens"),
  };
  const [failure] = themeContrastFailures(theme);
  if (failure)
    throw new ExtensionProblem(
      "contrast",
      `${failure.variant} ${failure.pair}: ${failure.ratio.toFixed(2)} < ${failure.minimum}`,
    );
  return { ...theme, css: processThemeCss(manifest.id, css) };
}

/** A theme's name in the reader's language, else in English. */
export function themeName(theme: Pick<BundleTheme, "name" | "names">, locale: string): string {
  return Object.hasOwn(theme.names, locale) ? theme.names[locale]! : theme.name;
}

export const themeLoader: KindLoader<BundleTheme> = {
  files: [TOKENS, CSS],
  load(manifest, _raw, read) {
    const data = read(TOKENS);
    if (!data) throw new ExtensionProblem("unreadable", TOKENS);
    const css = read(CSS);
    return parseTheme(manifest, parseJson(data, TOKENS), css ? Buffer.from(css).toString("utf8") : "");
  },
};
