// SPDX-License-Identifier: AGPL-3.0-or-later
// The FAQ setting's grammar (#148, ADR 0029): ids end up in HTML anchors, so only the safe
// grammar passes, and edited entries can't be blank.
import { describe, expect, it } from "vitest";
import {
  BUILT_IN_FAQ,
  builtInFaq,
  FAQ_ANSWER_MAX,
  FAQ_ENTRIES_MAX,
  type FaqEntry,
  faqEntries,
  newFaqId,
} from "./faq.ts";

const valid = (list: unknown) => faqEntries.schema.safeParse(list).success;
const own = (over: Partial<FaqEntry> = {}): FaqEntry => ({
  id: "q1",
  key: null,
  question: "Where do we meet?",
  answer: "[b]Fridays[/b] at the club.",
  ...over,
});

describe("faqEntries", () => {
  it("defaults to the built-in list, which is valid", () => {
    expect(faqEntries.default.map((e) => e.key)).toEqual([...BUILT_IN_FAQ]);
    expect(valid(faqEntries.default)).toBe(true);
    expect(valid([])).toBe(true);
  });

  it("accepts the board's own entries next to built-in ones", () => {
    expect(valid([...builtInFaq(), own()])).toBe(true);
  });

  it("refuses an edited entry without a question or an answer", () => {
    expect(valid([own({ question: "   " })])).toBe(false);
    expect(valid([own({ answer: "\n" })])).toBe(false);
  });

  it("refuses ids that aren't the anchor grammar", () => {
    for (const id of ["", "Q1", "-q", "q 1", 'q"><script>', "q#1", "ą", "a".repeat(41)])
      expect(valid([own({ id })]), id).toBe(false);
  });

  it("refuses repeated ids, unknown built-in keys and oversized lists or answers", () => {
    expect(valid([own(), own()])).toBe(false);
    expect(valid([own({ key: "nope" as FaqEntry["key"] })])).toBe(false);
    expect(valid([own({ answer: "x".repeat(FAQ_ANSWER_MAX + 1) })])).toBe(false);
    const many = Array.from({ length: FAQ_ENTRIES_MAX + 1 }, (_, i) => own({ id: `q${i}` }));
    expect(valid(many)).toBe(false);
  });

  it("gives a new entry an id no other entry has", () => {
    expect(newFaqId([])).toBe("q1");
    expect(newFaqId([own({ id: "q2" })])).toBe("q3");
    expect(newFaqId([own({ id: "q1" }), own({ id: "q2" })])).toBe("q3");
    expect(newFaqId([own({ id: "q3" }), own({ id: "q4" })])).toBe("q5");
  });
});
