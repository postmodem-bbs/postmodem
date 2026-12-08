// SPDX-License-Identifier: AGPL-3.0-or-later
// The BBCode guide (#148, ADR 0029), phpBB2's faq.php?mode=bbcode. It is built from the
// renderer's tag table, not written by hand, so a tag that is added shows up here: with the
// example below if it has one, or with a generated one if it doesn't (a test makes sure every
// core tag has one). Each example is rendered by the board's own renderer.
import type { Translate } from "@postmodem/i18n";
import { TAGS } from "@postmodem/markup";

/**
 * Written examples. `{text}` is the reader's sample words (`bbcode-guide-<tag>-sample`) and
 * `{origin}` the board's own address, for an image the CSP allows. Item tags (`[*]`) are shown
 * with the tag they belong to.
 */
export const EXAMPLES: Readonly<Record<string, string>> = {
  b: "[b]{text}[/b]",
  i: "[i]{text}[/i]",
  u: "[u]{text}[/u]",
  color: "[color=darkred]{text}[/color]",
  size: "[size=18]{text}[/size]",
  url: "[url=https://www.phpbb.com/]{text}[/url]",
  email: "[email]someone@example.org[/email]",
  img: "[img]{origin}/images/no-avatar.svg[/img]",
  code: "[code]{text}[/code]",
  quote: '[quote="Ola"]{text}[/quote]',
  list: "[list]\n[*]{text}\n[/list]",
  center: "[center]{text}[/center]",
  fade: "[fade]{text}[/fade]",
  glow: "[glow]{text}[/glow]",
  shadow: "[shadow]{text}[/shadow]",
  scroll: "[scroll]{text}[/scroll]",
  hide: "[hide]{text}[/hide]",
  you: "{text} [you]!",
};

export interface GuideEntry {
  tag: string;
  /** What the tag does, in the reader's language. */
  description: string;
  /** The BBCode as a member types it. */
  source: string;
}

/**
 * One entry per tag the renderer accepts, in the order of its table. `tags` is the renderer's
 * table; it is a parameter so the test can add a tag the guide doesn't know.
 */
export function guideEntries(
  t: Translate,
  origin: string,
  tags: Readonly<Record<string, string>> = TAGS,
): GuideEntry[] {
  const known = (id: string) => {
    const text = t(id);
    return text === id ? null : text;
  };
  return Object.entries(tags)
    .filter(([, kind]) => kind !== "item")
    .map(([tag, kind]) => {
      const sample = known(`bbcode-guide-${tag}-sample`) ?? t("bbcode-guide-sample");
      // A list's sample is one item per line, so each becomes a [*].
      const text = tag === "list" ? sample.split(/\s*\n\s*|\s*;\s*/).join("\n[*]") : sample;
      const template = EXAMPLES[tag] ?? (kind === "void" ? `[${tag}]` : `[${tag}]{text}[/${tag}]`);
      return {
        tag,
        description: known(`bbcode-guide-${tag}`) ?? t("bbcode-guide-generic", { tag: `[${tag}]` }),
        source: template.replaceAll("{origin}", origin).replaceAll("{text}", text),
      };
    });
}
