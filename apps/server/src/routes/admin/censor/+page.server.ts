// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/censor: the word censor (#138), phpBB2's admin_words.php. Words are added, changed and
// deleted one form at a time, so it works without JavaScript. A word is its own identity: the
// list never holds it twice.
import {
  CENSOR_REPLACEMENT_MAX,
  CENSOR_WORD_MAX,
  CENSOR_WORDS_MAX,
  censorKey,
  censorWords,
  readCensorWord,
} from "@postmodem/core";
import { fail } from "@sveltejs/kit";
import { requireAdmin } from "#lib/server/admin.ts";
import { changeCensor } from "#lib/server/censor.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  requireAdmin(locals, url, "admin.config");
  const words = locals.ctx.settings.get(censorWords);
  const { compare } = new Intl.Collator(locals.locale);
  return {
    words: [...words].sort((a, b) => compare(a.word, b.word)),
    full: words.length >= CENSOR_WORDS_MAX,
    limits: { word: CENSOR_WORD_MAX, replacement: CENSOR_REPLACEMENT_MAX },
  };
};

async function submitted(event: RequestEvent) {
  requireAdmin(event.locals, event.url, "admin.config");
  const form = await event.request.formData();
  const field = (name: string) => String(form.get(name) ?? "");
  return {
    /** The entry being changed, as the page listed it. */
    id: field("id"),
    values: { word: field("word"), replacement: field("replacement") },
  };
}

export const actions: Actions = {
  create: async (event) => {
    const { values } = await submitted(event);
    const refuse = (status: number, error: string) => fail(status, { action: "create", error, values });
    const entry = readCensorWord(values.word, values.replacement);
    if ("problem" in entry) return refuse(400, entry.problem);
    const refused = await changeCensor(event.locals, (words) => {
      if (words.length >= CENSOR_WORDS_MAX) return { error: "full", status: 400 };
      if (words.some((w) => censorKey(w.word) === censorKey(entry.word)))
        return { error: "duplicate", status: 400 };
      return {
        words: [...words, entry],
        audit: { action: "censor.created", word: entry.word, details: { replacement: entry.replacement } },
      };
    });
    return refused ? refuse(refused.status, refused.error) : { done: "create" };
  },
  update: async (event) => {
    const { id, values } = await submitted(event);
    const refuse = (status: number, error: string) => fail(status, { action: "update", error, id, values });
    const entry = readCensorWord(values.word, values.replacement);
    if ("problem" in entry) return refuse(400, entry.problem);
    const refused = await changeCensor(event.locals, (words) => {
      const before = words.find((w) => w.word === id);
      if (!before) return { error: "missing", status: 404 };
      if (words.some((w) => w !== before && censorKey(w.word) === censorKey(entry.word)))
        return { error: "duplicate", status: 400 };
      if (before.word === entry.word && before.replacement === entry.replacement) return { unchanged: true };
      return {
        words: words.map((w) => (w === before ? entry : w)),
        audit: {
          action: "censor.updated",
          word: entry.word,
          details: {
            replacement: entry.replacement,
            ...(before.word === entry.word ? {} : { before: before.word }),
          },
        },
      };
    });
    return refused ? refuse(refused.status, refused.error) : { done: "update" };
  },
  delete: async (event) => {
    const { id } = await submitted(event);
    const refused = await changeCensor(event.locals, (words) =>
      words.some((w) => w.word === id)
        ? { words: words.filter((w) => w.word !== id), audit: { action: "censor.deleted", word: id } }
        : { error: "missing", status: 404 },
    );
    return refused
      ? fail(refused.status, { action: "delete", error: refused.error, id })
      : { done: "delete" };
  },
};
