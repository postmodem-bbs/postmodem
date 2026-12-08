// SPDX-License-Identifier: AGPL-3.0-or-later
// The FAQ (#148, ADR 0029): as a reader sees it, and how the admin page changes it.
import { coreSettings, type FaqEntry, faqEntries, Settings } from "@postmodem/core";
import { type Translate, translator } from "@postmodem/i18n";
import { readerOf } from "./reader.ts";

/** An entry's question and answer source, translated while it is a built-in one. */
export function faqText(entry: FaqEntry, t: Translate): { question: string; answer: string } {
  return entry.key
    ? { question: t(`faq-${entry.key}-question`), answer: t(`faq-${entry.key}-answer`) }
    : { question: entry.question, answer: entry.answer };
}

/** Built-in entries in the reader's language, the board's own as typed, answers rendered as posts are. */
export async function faqForReader(locals: App.Locals) {
  const t = translator(locals.locale);
  const reader = readerOf(locals);
  return Promise.all(
    locals.ctx.settings.get(faqEntries).map(async (entry) => {
      const { question, answer } = faqText(entry, t);
      return { id: entry.id, question, html: await locals.ctx.renderer.preview(answer, reader) };
    }),
  );
}

export type FaqChange<R> =
  | {
      entries: FaqEntry[];
      audit: { action: string; targetId: string; details?: Record<string, unknown> };
      result: R;
    }
  | { unchanged: R }
  | { error: string; status: 400 | 404 };

/**
 * Changes the list as it is in the database, not as this process last read it: another
 * replica may have saved a change since (AGENTS.md, several replicas), and the list is saved
 * whole. The read, the write and the audit entry share one locked settings transaction, as
 * extensions.ts does for the enabled list.
 */
export async function changeFaq<R>(
  locals: App.Locals,
  change: (entries: readonly FaqEntry[]) => FaqChange<R>,
): Promise<{ result: R } | { error: string; status: 400 | 404 }> {
  const { ctx } = locals;
  const outcome = await ctx.db.updateSettings(async (store, repos) => {
    const settings = new Settings(coreSettings(), store);
    await settings.init();
    const next = change(settings.get(faqEntries));
    if ("entries" in next) {
      await settings.set(faqEntries, next.entries);
      await repos.audit.append({
        actorId: locals.user?.id ?? null,
        action: next.audit.action,
        targetType: "faq",
        targetId: next.audit.targetId,
        details: next.audit.details ?? {},
      });
    }
    return next;
  });
  if ("error" in outcome) return outcome;
  if ("entries" in outcome) await ctx.settings.reload();
  return { result: "entries" in outcome ? outcome.result : outcome.unchanged };
}
