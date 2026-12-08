// SPDX-License-Identifier: AGPL-3.0-or-later
import { SUPPORTED, translator } from "@postmodem/i18n";
import { type Node, parse, TAGS } from "@postmodem/markup";
import { describe, expect, it } from "vitest";
import { EXAMPLES, guideEntries } from "./bbcode-guide.ts";

const tagsIn = (nodes: Node[]): string[] =>
  nodes.flatMap((n) => (n.type === "tag" ? [n.name, ...tagsIn(n.children)] : []));
const ORIGIN = "https://board.example";

describe("the BBCode guide", () => {
  const shown = Object.keys(TAGS).filter((tag) => TAGS[tag as keyof typeof TAGS] !== "item");

  it("has a written example for every tag the renderer accepts", () => {
    expect(shown.filter((tag) => !Object.hasOwn(EXAMPLES, tag))).toEqual([]);
  });

  for (const locale of SUPPORTED) {
    it(`describes every tag in ${locale}, and each example parses as that tag`, () => {
      const t = translator(locale);
      const entries = guideEntries(t, ORIGIN);
      expect(entries.map((e) => e.tag)).toEqual(shown);
      for (const e of entries) {
        expect(e.description, e.tag).not.toBe(t("bbcode-guide-generic", { tag: `[${e.tag}]` }));
        // A translated sample must not break the tag it sits in (a stray "[/b]", say).
        expect(tagsIn(parse(e.source)), e.tag).toContain(e.tag);
      }
    });
  }

  it("shows a list's sample lines as items", () => {
    const list = guideEntries(translator("en"), ORIGIN).find((e) => e.tag === "list")!;
    const items = parse(list.source).flatMap((n) => (n.type === "tag" ? n.children : []));
    expect(items.filter((n) => n.type === "tag" && n.name === "*").length).toBeGreaterThan(1);
  });

  it("points the image at the board itself", () => {
    const img = guideEntries(translator("en"), ORIGIN).find((e) => e.tag === "img")!;
    expect(img.source).toBe(`[img]${ORIGIN}/images/no-avatar.svg[/img]`);
  });

  it("still lists a tag it has no example for, with a generated one", () => {
    const entries = guideEntries(translator("en"), ORIGIN, { ...TAGS, spoiler: "block", br: "void" });
    expect(entries.find((e) => e.tag === "spoiler")).toEqual({
      tag: "spoiler",
      description: translator("en")("bbcode-guide-generic", { tag: "[spoiler]" }),
      source: `[spoiler]${translator("en")("bbcode-guide-sample")}[/spoiler]`,
    });
    expect(entries.find((e) => e.tag === "br")?.source).toBe("[br]");
  });
});
