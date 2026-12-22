// SPDX-License-Identifier: AGPL-3.0-or-later
// The word censor (#138, PACKAGES.md §0.1): phpBB2's word → replacement list. It changes what
// is shown, never what is stored. One setting, not a collection: one short list per board,
// read from memory (as the FAQ, faq.ts).
import { z } from "zod";
import { defineSetting } from "./settings.ts";

export const CENSOR_WORDS_MAX = 1000;
/** phpBB2's column: `word char(100)`. */
export const CENSOR_WORD_MAX = 100;
export const CENSOR_REPLACEMENT_MAX = 100;

export interface CensorWord {
  /** A word or phrase; `*` stands for any letters, digits or underscores, or none. */
  word: string;
  /** Plain text: it is escaped where it's shown, and BBCode in it isn't read. */
  replacement: string;
}

export type CensorProblem = "word" | "replacement" | "duplicate" | "full";

// What makes up a word. phpBB2's `\b` and `\w` only knew ASCII letters, so a Polish word was cut
// at its "ż". Invisible format characters (soft hyphens, zero-width spaces) count too and are
// dropped by fold(), so they can't split a word.
const WORD_CHARS = "\\p{L}\\p{M}\\p{N}\\p{Cf}_";
const WORDS = new RegExp(`[${WORD_CHARS}]+`, "gu");
const PATTERN_PARTS = new RegExp(`([${WORD_CHARS}*]+)`, "u");

/** The form words are compared in: case, invisible characters and Unicode composition don't count. */
const fold = (s: string) =>
  s
    .replace(/\p{Cf}/gu, "")
    .normalize("NFKC")
    .toLowerCase();
const oneSpace = (s: string) => s.replace(/\s+/g, " ");
const oneLine = (s: string) => oneSpace(s).trim();

/** Two entries with the same key censor the same words. */
export const censorKey = (word: string) => fold(oneLine(word)).replace(/\*+/g, "*");

/** An entry as typed or imported, tidied; or what is wrong with it. */
export function readCensorWord(word: string, replacement: string): CensorWord | { problem: CensorProblem } {
  const entry = { word: oneLine(word), replacement: oneLine(replacement) };
  // A letter or digit is needed: a lone `*` would censor every word on the board.
  if (entry.word.length > CENSOR_WORD_MAX || !/[\p{L}\p{N}]/u.test(entry.word)) return { problem: "word" };
  if (!entry.replacement || entry.replacement.length > CENSOR_REPLACEMENT_MAX)
    return { problem: "replacement" };
  return entry;
}

export const censorWords = defineSetting<CensorWord[]>({
  key: "core.censor.words",
  schema: z
    .array(
      z.object({ word: z.string(), replacement: z.string() }).transform((e, ctx) => {
        const entry = readCensorWord(e.word, e.replacement);
        if (!("problem" in entry)) return entry;
        ctx.addIssue({ code: "custom", message: `bad ${entry.problem}` });
        return z.NEVER;
      }),
    )
    .max(CENSOR_WORDS_MAX)
    .refine((list) => new Set(list.map((e) => censorKey(e.word))).size === list.length, {
      message: "words repeat",
    }),
  default: [],
});

/**
 * Whether a whole word matches a pattern with `*`. Not a regular expression: `*a*a*a*b` would
 * backtrack for minutes on a long word in a post, while this takes at most one pass per letter.
 */
function globMatches(pattern: string, word: string): boolean {
  let p = 0;
  let w = 0;
  let star = -1;
  let mark = 0;
  while (w < word.length) {
    if (pattern[p] === "*") {
      star = p++;
      mark = w;
    } else if (pattern[p] === word[w]) {
      p++;
      w++;
    } else if (star >= 0) {
      p = star + 1;
      w = ++mark;
    } else return false;
  }
  while (pattern[p] === "*") p++;
  return p === pattern.length;
}

interface Phrase {
  /** Punctuation required right before the first word and right after the last. */
  lead: string;
  trail: string;
  words: string[];
  /** What stands between the words: one shorter than `words`. */
  between: string[];
  replacement: string;
}

export type Censor = (text: string) => string;

/**
 * The list as a function on plain text. It matches whole words in any case, as phpBB2 did.
 * Phrases are tried first, then exact words, then wildcards, so an exact entry can make an
 * exception to a wildcard. One pass: a replacement is never censored again.
 */
export function compileCensor(list: readonly CensorWord[]): Censor {
  const exact = new Map<string, string>();
  const globs: { pattern: string; replacement: string }[] = [];
  const phrases: Phrase[] = [];
  for (const { word, replacement } of list) {
    // Odd places hold the words, even ones what is around them.
    const parts = oneLine(word).split(PATTERN_PARTS);
    const words = parts.filter((_, i) => i % 2 === 1).map(censorKey);
    const around = parts.filter((_, i) => i % 2 === 0);
    const lead = around[0] ?? "";
    const trail = around.at(-1) ?? "";
    if (words.length > 1 || lead || trail)
      phrases.push({ lead, trail, words, between: around.slice(1, -1), replacement });
    else if (words[0]!.includes("*")) globs.push({ pattern: words[0]!, replacement });
    else exact.set(words[0]!, replacement);
  }
  if (!list.length) return (text) => text;

  return (text) => {
    const words = [...text.matchAll(WORDS)].map((m) => ({
      start: m.index,
      end: m.index + m[0].length,
      folded: fold(m[0]),
    }));
    const gapBefore = (i: number) => text.slice(words[i - 1]?.end ?? 0, words[i]?.start ?? text.length);
    const matches = (pattern: string, i: number) => {
      const word = words[i];
      return !!word && (pattern.includes("*") ? globMatches(pattern, word.folded) : pattern === word.folded);
    };
    const phraseAt = (phrase: Phrase, i: number, from: number) => {
      const last = i + phrase.words.length - 1;
      if (!phrase.words.every((pattern, n) => matches(pattern, i + n))) return;
      if (!phrase.between.every((gap, n) => gap === oneSpace(gapBefore(i + n + 1)))) return;
      const before = gapBefore(i);
      const after = gapBefore(last + 1);
      // Punctuation counts only when it doesn't touch another word: "c++" isn't in "c++x".
      if (phrase.lead && (!before.endsWith(phrase.lead) || (i > 0 && before === phrase.lead))) return;
      if (
        phrase.trail &&
        (!after.startsWith(phrase.trail) || (last < words.length - 1 && after === phrase.trail))
      )
        return;
      const start = words[i]!.start - phrase.lead.length;
      if (start < from) return;
      return { start, end: words[last]!.end + phrase.trail.length, last, replacement: phrase.replacement };
    };

    let out = "";
    let done = 0;
    for (let i = 0; i < words.length; i++) {
      const { start, end, folded } = words[i]!;
      let hit: ReturnType<typeof phraseAt>;
      for (const phrase of phrases) {
        hit = phraseAt(phrase, i, done);
        if (hit) break;
      }
      if (!hit) {
        const replacement =
          exact.get(folded) ?? globs.find((g) => globMatches(g.pattern, folded))?.replacement;
        if (replacement === undefined) continue;
        hit = { start, end, last: i, replacement };
      }
      out += text.slice(done, hit.start) + hit.replacement;
      done = hit.end;
      i = hit.last;
    }
    return out + text.slice(done);
  };
}
