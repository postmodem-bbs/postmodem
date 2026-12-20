// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { type CensorWord, censorWords, compileCensor, readCensorWord } from "./censor.ts";

const censor = (text: string, ...list: [string, string][]) =>
  compileCensor(list.map(([word, replacement]): CensorWord => ({ word, replacement })))(text);

describe("the word censor", () => {
  it("replaces whole words in any case, as phpBB2 did", () => {
    expect(censor("Darn, DARN! darned (darn)", ["darn", "****"])).toBe("****, ****! darned (****)");
    expect(censor("darn_it darn2", ["darn", "x"])).toBe("darn_it darn2");
    expect(censor("nothing here", ["darn", "x"])).toBe("nothing here");
    expect(censor("darn")).toBe("darn");
  });
  it("knows letters beyond ASCII", () => {
    // phpBB2's \b saw a word end at "ż", so "rzeż" was found in "rzeżucha".
    expect(censor("Żółw i żółwik", ["żółw", "***"])).toBe("*** i żółwik");
    expect(censor("rzeżucha", ["rze", "x"])).toBe("rzeżucha");
  });
  it("matches * as letters of the same word, or none", () => {
    expect(censor("darn darned undarned dar", ["darn*", "x"])).toBe("x x undarned dar");
    expect(censor("darn undarned", ["*darn*", "x"])).toBe("x x");
    expect(censor("dean darn d-n", ["d**n", "x"])).toBe("x x d-n");
  });
  it("matches phrases and punctuation, over any white space", () => {
    expect(censor("Buy\n  now! buy-now", ["buy now", "x"])).toBe("x! buy-now");
    expect(censor("I like c++! c++x c", ["c++", "Rust"])).toBe("I like Rust! c++x c");
    expect(censor("#tag a#tag", ["#tag", "x"])).toBe("x a#tag");
    expect(censor("spam-a-lot", ["spam-*-lot", "x"])).toBe("x");
  });
  it("prefers phrases, then exact words, then wildcards, and doesn't censor replacements", () => {
    expect(censor("darn it darning", ["darn*", "x"], ["darn it", "y"], ["darning", "darning"])).toBe(
      "y darning",
    );
    expect(censor("one two", ["one", "two"], ["two", "one"])).toBe("two one");
    expect(censor("darn", ["darn", "$&$1"])).toBe("$&$1");
  });
  it("isn't fooled by invisible characters, full-width or decomposed letters", () => {
    expect(censor("da\u00adrn d\u200barn ｄａｒｎ", ["darn", "x"])).toBe("x x x");
    expect(censor("z\u0307o\u0301łw", ["żółw", "x"])).toBe("x");
  });
  it("stays fast on patterns that make a regular expression backtrack", () => {
    const start = performance.now();
    censor("a".repeat(60_000), [`${"*a".repeat(49)}*b`, "x"]);
    expect(performance.now() - start).toBeLessThan(2000);
  });
  it("tidies entries, and refuses ones that can't work", () => {
    expect(readCensorWord("  buy \n now ", " x  y ")).toEqual({ word: "buy now", replacement: "x y" });
    for (const word of ["", " ", "*", "***", "!?", "a".repeat(101)])
      expect(readCensorWord(word, "x"), word).toEqual({ problem: "word" });
    for (const replacement of ["", "  ", "x".repeat(101)])
      expect(readCensorWord("darn", replacement)).toEqual({ problem: "replacement" });
    const valid = (list: unknown) => censorWords.schema.safeParse(list).success;
    expect(valid([{ word: "a", replacement: "b" }])).toBe(true);
    expect(valid([{ word: "*", replacement: "b" }])).toBe(false);
    expect(
      valid([
        { word: "Darn", replacement: "a" },
        { word: "darn", replacement: "b" },
      ]),
    ).toBe(false);
  });
});
