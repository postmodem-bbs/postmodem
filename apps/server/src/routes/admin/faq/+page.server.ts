// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/faq: the board's FAQ (#148, ADR 0029), Przemo's "Admin FAQ Editor" in core. Entries are
// added, edited, deleted and moved one form at a time, so it works without JavaScript.
import {
  builtInFaq,
  FAQ_ANSWER_MAX,
  FAQ_ENTRIES_MAX,
  FAQ_QUESTION_MAX,
  type FaqEntry,
  faqEntries,
  newFaqId,
} from "@postmodem/core";
import { translator } from "@postmodem/i18n";
import { fail } from "@sveltejs/kit";
import { requireAdmin } from "#lib/server/admin.ts";
import { changeFaq, faqText } from "#lib/server/faq.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  requireAdmin(locals, url, "admin.config");
  const t = translator(locals.locale);
  const entries = locals.ctx.settings.get(faqEntries);
  return {
    entries: entries.map((e) => ({ id: e.id, translated: e.key !== null, ...faqText(e, t) })),
    full: entries.length >= FAQ_ENTRIES_MAX,
    limits: { question: FAQ_QUESTION_MAX, answer: FAQ_ANSWER_MAX },
  };
};

function guarded(event: RequestEvent) {
  requireAdmin(event.locals, event.url, "admin.config");
  return event.request.formData();
}

/** The question and answer as typed: trimmed, line endings normalised, within the limits. */
function readEntry(form: FormData): { question: string; answer: string } | { error: string } {
  const question = String(form.get("question") ?? "").trim();
  const answer = String(form.get("answer") ?? "")
    .replace(/\r\n?/g, "\n")
    .trim();
  if (!question || question.length > FAQ_QUESTION_MAX) return { error: "question" };
  if (!answer || answer.length > FAQ_ANSWER_MAX) return { error: "answer" };
  return { question, answer };
}

export const actions: Actions = {
  create: async (event) => {
    const form = await guarded(event);
    const typed = readEntry(form);
    if ("error" in typed)
      return fail(400, { action: "create", error: typed.error, values: Object.fromEntries(form) });
    const out = await changeFaq(event.locals, (entries) => {
      if (entries.length >= FAQ_ENTRIES_MAX) return { error: "full", status: 400 };
      const entry: FaqEntry = { id: newFaqId(entries), key: null, ...typed };
      return {
        entries: [...entries, entry],
        audit: { action: "faq.created", targetId: entry.id, details: { question: entry.question } },
        result: entry.id,
      };
    });
    if ("error" in out)
      return fail(out.status, { action: "create", error: out.error, values: Object.fromEntries(form) });
    return { done: "create", id: out.result };
  },
  update: async (event) => {
    const form = await guarded(event);
    const id = String(form.get("id") ?? "");
    const typed = readEntry(form);
    if ("error" in typed) return fail(400, { action: "update", error: typed.error, id });
    const t = translator(event.locals.locale);
    const out = await changeFaq(event.locals, (entries) => {
      const before = entries.find((e) => e.id === id);
      if (!before) return { error: "missing", status: 404 };
      // A built-in entry keeps following each reader's language until its text is changed;
      // then it is the typed text for everyone (ADR 0029, as ranks and profile fields do).
      const shown = faqText(before, t);
      if (typed.question === shown.question.trim() && typed.answer === shown.answer.trim())
        return { unchanged: id };
      return {
        entries: entries.map((e) => (e.id === id ? { id, key: null, ...typed } : e)),
        audit: { action: "faq.updated", targetId: id, details: { question: typed.question } },
        result: id,
      };
    });
    if ("error" in out) return fail(out.status, { action: "update", error: out.error, id });
    return { done: "update", id };
  },
  delete: async (event) => {
    const form = await guarded(event);
    const id = String(form.get("id") ?? "");
    const t = translator(event.locals.locale);
    const out = await changeFaq(event.locals, (entries) => {
      const entry = entries.find((e) => e.id === id);
      if (!entry) return { error: "missing", status: 404 };
      return {
        entries: entries.filter((e) => e.id !== id),
        audit: { action: "faq.deleted", targetId: id, details: { question: faqText(entry, t).question } },
        result: id,
      };
    });
    if ("error" in out) return fail(out.status, { action: "delete", error: out.error, id });
    return { done: "delete" };
  },
  /** Moves an entry one place up or down. */
  move: async (event) => {
    const form = await guarded(event);
    const id = String(form.get("id") ?? "");
    const step = form.get("direction") === "up" ? -1 : 1;
    const out = await changeFaq(event.locals, (entries) => {
      const from = entries.findIndex((e) => e.id === id);
      if (from < 0) return { error: "missing", status: 404 };
      const to = from + step;
      if (to < 0 || to >= entries.length) return { unchanged: id };
      const next = [...entries];
      [next[from], next[to]] = [next[to]!, next[from]!];
      return {
        entries: next,
        audit: { action: "faq.moved", targetId: id, details: { position: to + 1 } },
        result: id,
      };
    });
    if ("error" in out) return fail(out.status, { action: "move", error: out.error, id });
    return { done: "move", id };
  },
  /** Back to the built-in list, in each reader's language: the board's own entries go. */
  restore: async (event) => {
    const form = await guarded(event);
    if (form.get("confirm") !== "on") return fail(400, { action: "restore", error: "confirm" });
    await changeFaq(event.locals, () => ({
      entries: builtInFaq(),
      audit: { action: "faq.restored", targetId: "" },
      result: null,
    }));
    return { done: "restore" };
  },
};
