// SPDX-License-Identifier: AGPL-3.0-or-later
import { mentionsIn } from "@postmodem/markup";
import { describe, expect, it } from "vitest";
import { mentionOf, typingAt } from "./mentions.ts";

const at = (text: string) => typingAt(text, text.length);

describe("typingAt", () => {
  it("finds the name being typed at the cursor", () => {
    expect(at("@Ka")).toEqual({ start: 0, query: "Ka" });
    expect(at("Hi (@Łuk")).toEqual({ start: 4, query: "Łuk" });
    expect(at('Hi @"Łukasz Ż')).toEqual({ start: 3, query: "Łukasz Ż" });
    expect(at("@jan_k.")).toEqual({ start: 0, query: "jan_k." });
    expect(typingAt("Hi @Kas and more", 7)).toEqual({ start: 3, query: "Kas" });
  });

  it("finds nothing where a mention can't be", () => {
    for (const text of [
      "",
      "@",
      "Kasia",
      "@Kasia ",
      '@"Kasia"',
      '@"Kasia\nB',
      "me@example",
      "a/@Kasia",
      "@@Kasia",
      "x.@Kasia",
    ])
      expect(at(text), text).toBeNull();
    expect(at(`@${"a".repeat(61)}`)).toBeNull();
    // The character that rules it out is just outside the longest name.
    expect(at(`x@"${"a".repeat(60)}`)).toBeNull();
    expect(at(`@"${"a".repeat(60)}`)).toEqual({ start: 0, query: "a".repeat(60) });
  });

  it("stays quick on a long text", () => {
    const started = performance.now();
    for (let i = 0; i < 100; i++) at("@a.".repeat(100_000));
    expect(performance.now() - started).toBeLessThan(1000);
  });
});

describe("mentionOf", () => {
  it("writes a mention the renderer reads as that name", () => {
    for (const name of [
      "Kasia",
      "Łukasz Żółć",
      "jan_k",
      "a-b.c",
      "-=Max=-",
      "O'Neil",
      "大阪",
      "x..y",
      "_x",
      "a.",
    ]) {
      const mention = mentionOf(name)!;
      expect(mentionsIn(`Hello ${mention} and more`, 5), name).toEqual([name]);
    }
    expect(mentionOf("Kasia")).toBe("@Kasia");
    expect(mentionOf("Łukasz Żółć")).toBe('@"Łukasz Żółć"');
  });

  it("gives up on a name with a quote in it", () => {
    expect(mentionOf('The "Max"')).toBeNull();
  });
});
