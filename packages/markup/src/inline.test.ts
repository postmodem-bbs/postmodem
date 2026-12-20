// SPDX-License-Identifier: AGPL-3.0-or-later
// Mentions (ADR 0032): which names count, and how they render.
import { describe, expect, it } from "vitest";
import { mentionsIn } from "./inline.ts";
import { renderHtml } from "./render.ts";

const names = (source: string) => mentionsIn(source, 50);
const addressed = (source: string) => mentionsIn(source, 50, { addressed: true });
const known = new Map([
  ["Ola", 1],
  ["Łukasz Żółć", 2],
  ["retro_fan", 3],
]);
const render = (source: string) =>
  renderHtml(source, { mention: (name) => (known.has(name) ? `/u?a=1&u=${known.get(name)}` : null) });
const ola = '<a class="bb-mention" href="/u?a=1&#38;u=1">@Ola</a>';

describe("mentionsIn", () => {
  it("finds bare and quoted names once each, without the punctuation around them", () => {
    expect(names('@Ola, (@retro_fan) @"Łukasz Żółć"! @Ola. @jan.kowalski: [b]@Żaneta[/b]')).toEqual([
      "Ola",
      "retro_fan",
      "Łukasz Żółć",
      "jan.kowalski",
      "Żaneta",
    ]);
  });
  it("ignores words, addresses, paths, code and links", () => {
    for (const source of [
      "ola@example.org",
      "x@Ola",
      "@@Ola",
      "a/@Ola",
      "https://example.org/@Ola",
      "www.example.org/@Ola",
      "[code]@Ola[/code]",
      "[url=https://example.org]@Ola[/url]",
      "[img]https://example.org/@Ola[/img]",
      "@ Ola",
      '@""',
      '@"two\nlines"',
    ])
      expect(names(source), source).toEqual([]);
  });
  it("leaves out quotes and hidden text when asked whom the post addresses", () => {
    const source = '[quote="Ola"]@Ola[/quote][b][hide]@Tom[/hide][/b] @Kasia';
    expect(names(source)).toEqual(["Ola", "Tom", "Kasia"]);
    expect(addressed(source)).toEqual(["Kasia"]);
    // An unclosed [hide] hides nothing, and an unclosed quote quotes nothing.
    expect(addressed("[hide]@Ola")).toEqual(["Ola"]);
  });
  it("stops at the limit and stays fast on hostile input", () => {
    const many = Array.from({ length: 500 }, (_, i) => `@user${i}`).join(" ");
    expect(mentionsIn(many, 10)).toHaveLength(10);
    const start = performance.now();
    for (const bad of [
      "@".repeat(60_000),
      `@${"a.".repeat(30_000)}`,
      '@"'.repeat(30_000),
      `@${"a".repeat(60_000)}`,
    ])
      names(bad);
    // The renderer's address links are part of the same pass.
    for (const bad of ["a.".repeat(30_000), `http://x.y/${"!".repeat(60_000)}a`, "a@".repeat(30_000)])
      renderHtml(bad, { mention: () => null });
    expect(performance.now() - start).toBeLessThan(2_000);
  });
});

describe("rendering mentions", () => {
  it("links known names and leaves the rest as typed", () => {
    expect(render("Hi @Ola, @Nobody & @Ola!")).toBe(`Hi ${ola}, @Nobody &#38; ${ola}!`);
    expect(render('@"Łukasz Żółć"')).toBe('<a class="bb-mention" href="/u?a=1&#38;u=2">@Łukasz Żółć</a>');
    expect(render('@"<script>"')).toBe("@&#34;&#60;script&#62;&#34;");
    expect(renderHtml("@Ola")).toBe("@Ola");
  });
  it("never nests a link in a link, and keeps addresses whole", () => {
    expect(render("[url=https://example.org/]@Ola[/url]")).not.toContain("bb-mention");
    expect(render("https://example.org/@Ola")).not.toContain("bb-mention");
    expect(render("[code]@Ola[/code]")).not.toContain("bb-mention");
    expect(render("[quote]@Ola[/quote]")).toContain(ola);
  });
});
