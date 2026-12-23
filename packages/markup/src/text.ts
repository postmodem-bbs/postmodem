// SPDX-License-Identifier: AGPL-3.0-or-later
// Outside contexts (EXTENSION-POINTS §7.2): plain text for meta descriptions, feeds, search
// snippets, e-mail. Quotes and hidden content are left out; reader-dependent tags vanish.
import { type Node, parseText, type SourceText } from "./bbcode.ts";

type Censor = (text: string) => string;

function collect(nodes: Node[], out: string[], omit?: ReadonlySet<string>, censor: Censor = (s) => s) {
  for (const n of nodes) {
    if (n.type === "text") out.push(censor(n.value));
    else if (
      n.name === "quote" ||
      n.name === "hide" ||
      n.name === "you" ||
      n.name === "img" ||
      omit?.has(n.name)
    )
      out.push(" ");
    else if (n.name === "*") {
      out.push(" ");
      collect(n.children, out, omit, censor);
    } else {
      collect(n.children, out, omit, censor);
      if (n.name === "code" || n.name === "list" || n.name === "center" || n.name === "scroll") out.push(" ");
    }
  }
}

/** `censor` is the board's word censor; the search index leaves it out and keeps the original. */
export function toPlainText(source: SourceText, omit?: ReadonlySet<string>, censor?: Censor): string {
  const out: string[] = [];
  collect(parseText(source), out, omit, censor);
  return out.join("").replace(/\s+/g, " ").trim();
}

/** A short plain-text summary, cut at a word boundary with an ellipsis. */
export function excerpt(source: SourceText, max = 160, omit?: ReadonlySet<string>, censor?: Censor): string {
  const text = toPlainText(source, omit, censor);
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "")}…`;
}
