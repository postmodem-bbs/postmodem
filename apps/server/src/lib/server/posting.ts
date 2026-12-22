// SPDX-License-Identifier: AGPL-3.0-or-later
// Helpers for posting.php that aren't rules (those are in @postmodem/core posting.ts).

import { AUTOLINK_RE, mapSourceText, stripHidden } from "@postmodem/markup";

/**
 * Quoting copies the source, minus [hide] blocks and with the word censor applied (#138, as
 * phpBB2 did): quoting must not reveal what reading doesn't. Tags and link addresses stay.
 */
export function quoteSource(
  author: string,
  source: string,
  censor: (text: string) => string = (text) => text,
): string {
  const body = mapSourceText(stripHidden(source), (text) =>
    text
      .split(AUTOLINK_RE) // the capturing group puts the links at odd indexes
      .map((piece, i) => (i % 2 ? piece : censor(piece)))
      .join(""),
  ).trim();
  const name = author.replace(/["\]]/g, "");
  return `[quote="${name}"]${body}[/quote]\n`;
}
