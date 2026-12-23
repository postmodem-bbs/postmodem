// SPDX-License-Identifier: AGPL-3.0-or-later
// What plain text can contain besides smilies: web and e-mail addresses, and mentions (ADR 0032).
import { type Node, parseText, type SourceText } from "./bbcode.ts";

/**
 * Web and e-mail addresses. The part before an "@" is at most 64 characters, as EMAIL_RE allows:
 * without the limit, text like "a.a.a…" was searched to its end from every dot, and one long
 * post took seconds to render.
 */
export const AUTOLINK_RE =
  /\b((?:https?|ftp):\/\/[^\s<>"]+|www\.[a-z0-9-]+\.[^\s<>"]+|[^\s@<>"'()[\]]{1,64}@[a-z0-9.-]+\.[a-z]{2,24})/gi;

/**
 * `@name` or `@"a name"`. A bare name has the shape of a username without spaces (usernames.ts:
 * single dots, underscores and hyphens inside), so punctuation after it stays outside. Not in
 * the middle of a word, an address or a path. The alternatives can't overlap, so it stays linear.
 */
export const MENTION_RE =
  /(?<![\p{L}\p{M}\p{N}_@./-])@(?:"([^"\n]{1,60})"|([\p{L}\p{M}\p{N}]+(?:[._-][\p{L}\p{M}\p{N}]+)*))/gu;

/** No username is longer, so a longer match can't be one (and isn't worth looking up). */
const NAME_MAX = 60;

/**
 * The names mentioned in a post's source, as typed, in order and without repeats, at most
 * `max`. `addressed` leaves out quotes and hidden content: what the author isn't saying to the
 * people named, or not to everyone.
 */
export function mentionsIn(text: SourceText, max: number, { addressed = false } = {}): string[] {
  const names = new Set<string>();
  if (!(typeof text === "string" ? text : text.source).includes("@")) return [];
  const visit = (nodes: Node[]) => {
    for (const n of nodes) {
      if (names.size >= max) return;
      if (n.type === "text") {
        for (const m of n.value.replace(AUTOLINK_RE, " ").matchAll(MENTION_RE)) {
          const name = m[1] ?? m[2]!;
          if (name.length <= NAME_MAX && names.size < max) names.add(name);
        }
      } else if (n.name === "code" || n.name === "img" || n.name === "email" || n.name === "url") continue;
      else if (addressed && (n.name === "quote" || n.name === "hide")) continue;
      else visit(n.children);
    }
  };
  visit(parseText(text));
  return [...names];
}
