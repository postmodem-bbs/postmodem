// SPDX-License-Identifier: AGPL-3.0-or-later
// The board's FAQ (#148, ADR 0029): an ordered list of questions and answers its admins edit.
// It is one setting, not a collection: one short list per board, read from memory.
import { z } from "zod";
import { defineSetting } from "./settings.ts";

/**
 * The built-in entries, in order: `faq-<key>-question` and `faq-<key>-answer` in each locale.
 * They describe only what a vanilla board does: package features (reports, say) aren't here.
 */
export const BUILT_IN_FAQ = [
  "account",
  "password",
  "profile",
  "time",
  "formatting",
  "editing",
  "notifications",
  "messages",
  "ranks",
  "privacy",
] as const;
export type BuiltInFaq = (typeof BUILT_IN_FAQ)[number];

export const FAQ_ENTRIES_MAX = 100;
export const FAQ_QUESTION_MAX = 200;
export const FAQ_ANSWER_MAX = 10_000;
/** An entry's id is its anchor on the page (`/faq#<id>`), so it is kept to a safe grammar. */
export const FAQ_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

export interface FaqEntry {
  id: string;
  /** A built-in entry's key: it follows each reader's language. Null once an admin edits it. */
  key: BuiltInFaq | null;
  /** Plain text. Empty while `key` is set. */
  question: string;
  /** BBCode, rendered as a post is. Empty while `key` is set. */
  answer: string;
}

const entrySchema = z
  .object({
    id: z.string().regex(FAQ_ID),
    key: z.enum(BUILT_IN_FAQ).nullable(),
    question: z.string().max(FAQ_QUESTION_MAX),
    answer: z.string().max(FAQ_ANSWER_MAX),
  })
  .refine((e) => e.key !== null || (e.question.trim() !== "" && e.answer.trim() !== ""), {
    message: "an entry needs a question and an answer",
  });

export const builtInFaq = (): FaqEntry[] =>
  BUILT_IN_FAQ.map((key) => ({ id: key, key, question: "", answer: "" }));

export const faqEntries = defineSetting<FaqEntry[]>({
  key: "core.faq.entries",
  schema: z
    .array(entrySchema)
    .max(FAQ_ENTRIES_MAX)
    .refine((list) => new Set(list.map((e) => e.id)).size === list.length, { message: "entry ids repeat" }),
  default: builtInFaq(),
});

/** An id for a new entry, unlike every id already in the list. */
export function newFaqId(entries: readonly FaqEntry[]): string {
  const taken = new Set(entries.map((e) => e.id));
  let n = entries.length + 1;
  while (taken.has(`q${n}`)) n++;
  return `q${n}`;
}
