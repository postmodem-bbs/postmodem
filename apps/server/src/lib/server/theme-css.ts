// SPDX-License-Identifier: AGPL-3.0-or-later
// A theme bundle's own CSS, processed at install (PLATFORM-SERVICES §9.3, ADR 0028): parsed
// with css-tree, checked node by node against an allow list, and rebuilt from the tree inside
// `@layer theme.<id>`. Nothing is matched as text: what the parser doesn't recognise as an
// allowed rule, at-rule, function or value is refused, so a function that fetches something
// can't get through just because nobody thought to ban it. Unlike an add-on's CSS, a theme's
// isn't put in `@scope`: a theme styles the whole page.
import type { CssNode, List, ListItem } from "css-tree";
import generate from "css-tree/generator";
import parse from "css-tree/parser";
import walk from "css-tree/walker";
import { ExtensionProblem } from "./extension-files.ts";

/** Before parsing and again after rebuilding. */
export const MAX_THEME_CSS = 64 * 1024;

/**
 * The cascade layers, in order: core styles (app.css), then themes. Both stylesheets declare it
 * first, so whichever loads first sets the same order and a theme's rules win over core's.
 */
export const LAYER_ORDER = "@layer core, theme;";

const NODE_TYPES = new Set<CssNode["type"]>([
  "StyleSheet",
  "Rule",
  "Block",
  "Declaration",
  "Value",
  "Comment",
  "Atrule",
  "AtrulePrelude",
  "MediaQueryList",
  "MediaQuery",
  "Condition",
  "Feature",
  "FeatureRange",
  "SupportsDeclaration",
  "LayerList",
  "Layer",
  "SelectorList",
  "Selector",
  "TypeSelector",
  "ClassSelector",
  "IdSelector",
  "AttributeSelector",
  "PseudoClassSelector",
  "PseudoElementSelector",
  "NestingSelector",
  "Combinator",
  "Nth",
  "AnPlusB",
  "Identifier",
  "Number",
  "Dimension",
  "Percentage",
  "Ratio",
  "Hash",
  "String",
  "Operator",
  "Parentheses",
  "Brackets",
  "Function",
]);

const AT_RULES = new Set(["media", "supports", "container", "layer"]);

const FUNCTIONS = new Set([
  "var",
  // Maths
  ..."calc min max clamp round mod rem abs sign sin cos tan asin acos atan atan2 pow sqrt hypot log exp".split(
    " ",
  ),
  // Colours
  ..."rgb rgba hsl hsla hwb lab lch oklab oklch color color-mix light-dark".split(" "),
  // Gradients
  ..."linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient".split(
    " ",
  ),
  // Transforms
  ..."matrix matrix3d translate translatex translatey translatez translate3d scale scalex scaley scalez scale3d rotate rotatex rotatey rotatez rotate3d skew skewx skewy perspective".split(
    " ",
  ),
  // Filters
  ..."blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia".split(" "),
]);

/** Why a node isn't allowed, or null when it is. */
function refusal(node: CssNode): string | null {
  if (!NODE_TYPES.has(node.type)) return node.type === "Url" ? "url()" : node.type;
  // Escapes could spell any name; names are compared as written. A string's value is decoded,
  // so a backslash in it is an escaped one.
  for (const value of Object.values(node)) if (typeof value === "string" && value.includes("\\")) return "\\";
  if (node.type === "Atrule" && !AT_RULES.has(node.name.toLowerCase())) return `@${node.name}`;
  if (node.type === "Function" && !FUNCTIONS.has(node.name.toLowerCase())) return `${node.name}()`;
  if (node.type === "String" && node.value.includes("<")) return "<";
  return null;
}

/** The bundle's CSS rebuilt from what is allowed, in the theme's layer; "" for none. */
export function processThemeCss(id: string, css: string): string {
  if (Buffer.byteLength(css) > MAX_THEME_CSS) throw new ExtensionProblem("css", "size");
  if (!css.trim()) return "";
  let ast: CssNode;
  let syntax = false;
  try {
    ast = parse(css, {
      parseCustomProperty: true,
      onParseError: () => {
        syntax = true;
      },
    });
  } catch {
    throw new ExtensionProblem("css", "syntax");
  }
  if (syntax) throw new ExtensionProblem("css", "syntax");
  let refused: string | null = null;
  walk(ast, {
    enter(node: CssNode, item: ListItem<CssNode>, list: List<CssNode> | null) {
      refused ??= refusal(node);
      // Comments carry nothing a stylesheet needs.
      if (node.type === "Comment" && list) list.remove(item);
    },
  });
  if (refused) throw new ExtensionProblem("css", refused);
  const rules = generate(ast);
  if (!rules) return "";
  const out = `@layer theme.${id}{${rules}}`;
  if (Buffer.byteLength(out) > MAX_THEME_CSS) throw new ExtensionProblem("css", "size");
  return out;
}
