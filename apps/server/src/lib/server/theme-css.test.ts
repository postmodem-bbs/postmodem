// SPDX-License-Identifier: AGPL-3.0-or-later
// The theme CSS allow list (ADR 0028): what a bundle may use comes out rebuilt in its layer;
// every way around the check we know of is refused, with the reason the admin panel shows.
import { describe, expect, it } from "vitest";
import { ExtensionProblem } from "./extension-files.ts";
import { MAX_THEME_CSS, processThemeCss } from "./theme-css.ts";

const refusal = (css: string) => {
  try {
    processThemeCss("t", css);
  } catch (error) {
    if (error instanceof ExtensionProblem && error.code === "css") return error.detail;
    throw error;
  }
  return null;
};

describe("allowed CSS", () => {
  it("is rebuilt inside the theme's layer, without comments", () => {
    expect(
      processThemeCss(
        "summit",
        "/* note */ tr.pm-unread :is(a.topic-title) { color: var(--pm-color-accent); }",
      ),
    ).toBe("@layer theme.summit{tr.pm-unread :is(a.topic-title){color:var(--pm-color-accent)}}");
    expect(processThemeCss("t", "  /* nothing */ ")).toBe("");
    expect(processThemeCss("t", "")).toBe("");
  });

  it("keeps the rules, at-rules and functions on the list", () => {
    for (const css of [
      "@media (max-width: 40rem) and (prefers-color-scheme: dark) { a { color: red } }",
      "@supports (display: grid) { .x { display: grid } }",
      "@container sidebar (min-width: 400px) { a { color: red } }",
      "@layer base, extra; @layer base { a { color: red } }",
      "a { & b { color: red } }",
      "input[value^='a']::before { content: 'x' }",
      "a { color: rgb(0 0 0 / 50%) !important; background: color-mix(in srgb, red 50%, blue) }",
      "a { width: clamp(1rem, calc(100% - 2px), max(3rem, 4vw)) }",
      "a { background: linear-gradient(to right, #fff, hsl(0 0% 0%)) }",
      "a { transform: rotate(45deg) translateX(1px) scale(1.1); filter: blur(2px) drop-shadow(0 0 1px #000) }",
      "a { --gap: 4px; margin: var(--gap, 2px) }",
      "li:nth-child(2n + 1) { color: red }",
      "a { grid-template-columns: [start] 1fr [end] }",
      // CSS closes what is open at the end of the sheet; it's rebuilt closed.
      "a { color: red",
    ])
      expect(refusal(css), css).toBeNull();
  });
});

describe("refused CSS", () => {
  it.each([
    ["@import 'x.css';", "@import"],
    ["@supports (display: grid) { @import 'x.css'; }", "@import"],
    ["@media screen { @import 'x.css'; }", "@import"],
    ["@font-face { font-family: x; src: local(x) }", "@font-face"],
    ["@namespace svg url(http://www.w3.org/2000/svg);", "@namespace"],
    ["@keyframes spin { to { rotate: 1turn } }", "@keyframes"],
    ["@scope (.x) { a { color: red } }", "@scope"],
    ["a { background: url(https://x.example/a) }", "url()"],
    ["a { background: URL(https://x.example/a) }", "url()"],
    ["a { background: url('https://x.example/a') }", "url()"],
    ["a { background: image-set('x.png' 1x) }", "image-set()"],
    ["a { background: -webkit-image-set('x.png' 1x) }", "-webkit-image-set()"],
    ["a { background: IMAGE-SET('x.png' 1x) }", "IMAGE-SET()"],
    ["a { background: src('x') }", "src()"],
    ["a { background: image('x') }", "image()"],
    ["a { background: cross-fade(red, blue) }", "cross-fade()"],
    ["a { background: element(#x) }", "element()"],
    ["a { content: attr(data-x) }", "attr()"],
    ["a { width: expression(alert(1)) }", "expression()"],
    ["a { width: env(safe-area-inset-top) }", "env()"],
    ["a { background: paint(x) }", "paint()"],
    // A url() hidden in a var() fallback, in a custom property or both.
    ["a { color: var(--y, url(https://x.example/a)) }", "url()"],
    ["a { --x: url(https://x.example/a) }", "url()"],
    ["a { --x: var(--y, url(https://x.example/a)) }", "url()"],
    // Escapes, which could spell any name.
    ["a { background: u\\72l(x) }", "\\"],
    ["a { background: \\75 rl(x) }", "\\"],
    ["@\\69mport 'x.css';", "\\"],
    [".\\61 bc { color: red }", "\\"],
    ["a { b\\61 ckground: red }", "\\"],
    ["a { content: '\\\\' }", "\\"],
    // A comment inside a function name splits it into an identifier and an unknown function.
    ["a { background: u/**/rl(https://x.example/a) }", "syntax"],
    // A comment marker inside a string hides nothing from the parser.
    ['a::before { content: "/*" } input[value^="a"] { background: url(https://x.example/a) } /* */', "url()"],
    // Markup in a string, and outside any rule.
    ["a { content: '</style><script>alert(1)</script>' }", "<"],
    ["</style><script>alert(1)</script>", "syntax"],
    ["a { color: red; } } b { color: blue }", "syntax"],
    ["a { unicode-range: U+0025-00FF }", "UnicodeRange"],
    ["<!-- a { color: red } -->", "CDO"],
  ])("%s", (css, detail) => {
    expect(refusal(css)).toBe(detail);
  });

  it("limits the size before parsing and after rebuilding", () => {
    expect(refusal(`a { color: red; }${" ".repeat(MAX_THEME_CSS)}`)).toBe("size");
    // Rebuilding adds the layer around it; a sheet at the limit doesn't fit afterwards.
    const rule = "a{color:red}";
    expect(refusal(rule.repeat(Math.floor(MAX_THEME_CSS / rule.length)))).toBe("size");
  });

  it("refuses input that nests deeper than the parser handles", () => {
    expect(refusal(`${":is(".repeat(20_000)}a${")".repeat(20_000)} { color: red }`)).not.toBeNull();
  });
});
