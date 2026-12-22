// SPDX-License-Identifier: AGPL-3.0-or-later
// The board's word censor (#138) in use: the current list compiled once, and how the admin page
// changes it. Whatever shows members' text to a reader passes it through `censor.text`; forms
// that edit a text, the search index, the audit log and a member's data export keep the original.
import { createHash } from "node:crypto";
import { type CensorWord, censorWords, compileCensor, coreSettings, Settings } from "@postmodem/core";

export interface BoardCensor {
  /** Plain text as readers see it. */
  text(text: string): string;
  /** Names the current list ("" while it's empty), so cached HTML of another list isn't used. */
  version(): string;
}

/**
 * Follows the setting: every settings refresh brings a new array, usually with the same words,
 * so the list is compiled again (and hashed) only when the words differ.
 */
export function boardCensor(settings: Pick<Settings, "get">): BoardCensor {
  let seen: readonly CensorWord[] | undefined;
  let source = "[]";
  let version = "";
  let censor = compileCensor([]);
  const current = () => {
    const words = settings.get(censorWords);
    if (words === seen) return;
    seen = words;
    const next = JSON.stringify(words);
    if (next === source) return;
    source = next;
    version = words.length ? createHash("sha256").update(next).digest("hex").slice(0, 16) : "";
    censor = compileCensor(words);
  };
  return {
    text(text) {
      current();
      return censor(text);
    },
    version() {
      current();
      return version;
    },
  };
}

export type CensorChange =
  | { words: CensorWord[]; audit: { action: string; word: string; details?: Record<string, unknown> } }
  | { unchanged: true }
  | { error: string; status: 400 | 404 };

/**
 * Changes the list as it is in the database, with its audit entry, in one locked settings
 * transaction: another replica may have saved a change since this one last read it (as the FAQ,
 * faq.ts changeFaq).
 */
export async function changeCensor(
  locals: App.Locals,
  change: (words: readonly CensorWord[]) => CensorChange,
): Promise<{ error: string; status: 400 | 404 } | null> {
  const { ctx } = locals;
  const outcome = await ctx.db.updateSettings(async (store, repos) => {
    const settings = new Settings(coreSettings(), store);
    await settings.init();
    const next = change(settings.get(censorWords));
    if ("words" in next) {
      await settings.set(censorWords, next.words);
      await repos.audit.append({
        actorId: locals.user?.id ?? null,
        action: next.audit.action,
        targetType: "censor",
        targetId: next.audit.word,
        details: next.audit.details ?? {},
      });
    }
    return next;
  });
  if ("error" in outcome) return outcome;
  if ("words" in outcome) await ctx.settings.reload();
  return null;
}
