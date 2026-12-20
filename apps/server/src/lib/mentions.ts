// SPDX-License-Identifier: AGPL-3.0-or-later
// Name suggestions in the post editor (ADR 0032): finds the mention being typed at the cursor
// and writes the chosen name. What counts as a mention is up to @postmodem/markup (MENTION_RE);
// it isn't imported here because the whole renderer would come to the browser with it.

/** No username is longer (usernames and MENTION_RE). */
const NAME_MAX = 60;

/** An unfinished `@name` or `@"a name` right before the cursor. */
const TYPING =
  /(?<![\p{L}\p{M}\p{N}_@./-])@(?:"(?<quoted>[^"\n]{1,60})|(?<bare>[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N}._-]{0,59}))$/u;

/** A name that needs no quotes: MENTION_RE's bare form, whole. */
const BARE = /^[\p{L}\p{M}\p{N}]+(?:[._-][\p{L}\p{M}\p{N}]+)*$/u;

export interface Typing {
  /** Where the "@" is. */
  start: number;
  query: string;
}

export function typingAt(text: string, cursor: number): Typing | null {
  // The longest mention, its @ and quote, and the characters before it that rule it out.
  const before = text.slice(Math.max(0, cursor - NAME_MAX - 4), cursor);
  const m = TYPING.exec(before);
  if (!m) return null;
  return { start: cursor - m[0].length, query: m.groups!.quoted ?? m.groups!.bare! };
}

/** How a post names this member; null for a name no mention can hold. */
export function mentionOf(name: string): string | null {
  if (name.length > NAME_MAX || /["\n]/.test(name)) return null;
  return BARE.test(name) ? `@${name}` : `@"${name}"`;
}
