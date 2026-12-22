// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/smilies: phpBB2's admin_smilies.php (#139). Smilies are added, edited, moved and deleted
// one form at a time, or many at once from a pack, so it works without JavaScript.
import { defaultLocale, type Smiley } from "@postmodem/core";
import { smileyUrl } from "@postmodem/markup";
import { fail } from "@sveltejs/kit";
import { requireAdmin } from "#lib/server/admin.ts";
import { readPack, storePackImages } from "#lib/server/smiley-packs.ts";
import {
  addBuiltInSmilies,
  BUILT_IN_SMILIES,
  changeSmilies,
  nextPosition,
  orderSmilies,
  readSmileyCode,
  readSmileyDescription,
  SMILEY_CODE_MAX,
  SMILEY_DESCRIPTION_MAX,
  SMILIES_MAX,
  storeSmileyImage,
} from "#lib/server/smilies.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  requireAdmin(locals, url, "admin.config");
  const list = await locals.ctx.db.repos.smilies.all();
  const taken = new Set(list.map((s) => s.code));
  return {
    smilies: list.map((s) => ({
      id: s.id,
      code: s.code,
      description: s.emotion,
      url: smileyUrl(s.image),
    })),
    builtInMissing: BUILT_IN_SMILIES.filter(([code]) => !taken.has(code)).length,
    full: list.length >= SMILIES_MAX,
    limits: { code: SMILEY_CODE_MAX, description: SMILEY_DESCRIPTION_MAX },
  };
};

function guarded(event: RequestEvent) {
  requireAdmin(event.locals, event.url, "admin.config");
  return event.request.formData();
}

type Fields = { code: string; emotion: string; image?: string };

/** A smiley as the form describes it, with its image stored if one was uploaded. */
async function readSmiley(event: RequestEvent, form: FormData): Promise<Fields | { error: string }> {
  const code = readSmileyCode(String(form.get("code") ?? ""));
  if (!code) return { error: "code" };
  const fields: Fields = { code, emotion: readSmileyDescription(String(form.get("description") ?? "")) };
  const file = form.get("image");
  if (!(file instanceof File) || !file.size) return fields;
  const saved = await storeSmileyImage(
    event.locals.ctx.config.dataDir,
    new Uint8Array(await file.arrayBuffer()),
  );
  return "problem" in saved ? { error: `image-${saved.problem}` } : { ...fields, image: saved.image };
}

const typed = (form: FormData) => ({
  code: String(form.get("code") ?? ""),
  description: String(form.get("description") ?? ""),
});
const find = (list: Smiley[], form: FormData) => list.find((s) => s.id === Number(form.get("id")));
const missing = { error: "missing", status: 404 } as const;

export const actions: Actions = {
  create: async (event) => {
    const form = await guarded(event);
    const refuse = (status: number, error: string) =>
      fail(status, { action: "create", error, values: typed(form) });
    const fields = await readSmiley(event, form);
    if ("error" in fields) return refuse(400, fields.error);
    const { image } = fields;
    if (!image) return refuse(400, "image-empty");
    const out = await changeSmilies(event.locals, async (repos, list) => {
      if (list.length >= SMILIES_MAX) return { error: "full", status: 400 };
      if (list.some((s) => s.code === fields.code)) return { error: "duplicate", status: 400 };
      const { id } = await repos.smilies.create({ ...fields, image, position: nextPosition(list) });
      return { result: {}, audit: { action: "smiley.created", id, details: { code: fields.code } } };
    });
    if ("error" in out) return refuse(out.status, out.error);
    return { done: "create" };
  },
  update: async (event) => {
    const form = await guarded(event);
    const id = Number(form.get("id"));
    const refuse = (status: number, error: string) => fail(status, { action: "update", error, id });
    const fields = await readSmiley(event, form);
    if ("error" in fields) return refuse(400, fields.error);
    const place = Number(form.get("place"));
    const out = await changeSmilies(event.locals, async (repos, list) => {
      const before = find(list, form);
      if (!before) return missing;
      if (list.some((s) => s.id !== id && s.code === fields.code)) return { error: "duplicate", status: 400 };
      if (!Number.isInteger(place) || place < 1 || place > list.length)
        return { error: "place", status: 400 };
      await repos.smilies.update(id, fields);
      const order = list.filter((s) => s.id !== id);
      order.splice(place - 1, 0, before);
      await orderSmilies(repos, order);
      return {
        result: {},
        audit: { action: "smiley.updated", id, details: { code: fields.code, before: before.code } },
      };
    });
    if ("error" in out) return refuse(out.status, out.error);
    return { done: "update" };
  },
  /** Moves a smiley one place up or down. */
  move: async (event) => {
    const form = await guarded(event);
    const step = form.get("direction") === "up" ? -1 : 1;
    const out = await changeSmilies(event.locals, async (repos, list) => {
      const smiley = find(list, form);
      if (!smiley) return missing;
      const from = list.indexOf(smiley);
      const to = from + step;
      if (to < 0 || to >= list.length) return { result: {} };
      const order = [...list];
      [order[from], order[to]] = [order[to]!, order[from]!];
      await orderSmilies(repos, order);
      return {
        result: {},
        audit: { action: "smiley.moved", id: smiley.id, details: { code: smiley.code, place: to + 1 } },
      };
    });
    if ("error" in out) return fail(out.status, { action: "move", error: out.error });
    return { done: "move" };
  },
  delete: async (event) => {
    const form = await guarded(event);
    const out = await changeSmilies(event.locals, async (repos, list) => {
      const smiley = find(list, form);
      if (!smiley) return missing;
      await repos.smilies.delete(smiley.id);
      return {
        result: {},
        audit: { action: "smiley.deleted", id: smiley.id, details: { code: smiley.code } },
      };
    });
    if ("error" in out) return fail(out.status, { action: "delete", error: out.error });
    return { done: "delete" };
  },
  deleteAll: async (event) => {
    const form = await guarded(event);
    if (form.get("confirm") !== "on") return fail(400, { action: "deleteAll", error: "confirm" });
    await changeSmilies(event.locals, async (repos, list) => {
      await repos.smilies.deleteAll();
      return { result: {}, audit: { action: "smiley.deleted_all", details: { smilies: list.length } } };
    });
    return { done: "deleteAll" };
  },
  builtIn: async (event) => {
    await guarded(event);
    // One description for every reader, so in the board's language.
    const locale = event.locals.ctx.settings.get(defaultLocale);
    await changeSmilies(event.locals, async (repos) => {
      const added = await addBuiltInSmilies(repos, locale);
      return { result: {}, audit: { action: "smiley.built_in_added", details: { smilies: added } } };
    });
    return { done: "builtIn" };
  },
  /** phpBB2's "Import Smiles Pack": codes the board has are kept, or replaced if asked. */
  import: async (event) => {
    const form = await guarded(event);
    const replace = form.get("replace") === "on";
    const files = form.getAll("files").filter((f): f is File => f instanceof File);
    const pack = await readPack(files);
    if ("problem" in pack) return fail(400, { action: "import", error: pack.problem });
    const { smilies, withoutImage } = await storePackImages(event.locals.ctx.config.dataDir, pack);
    const report = await changeSmilies(event.locals, async (repos, list) => {
      const known = new Map(list.map((s) => [s.code, s.id]));
      const seen = new Set<string>();
      const counts = { added: 0, replaced: 0, kept: 0, full: 0 };
      let position = nextPosition(list);
      for (const s of smilies) {
        // As phpBB2 read a pack: the first line with a code wins.
        if (seen.has(s.code)) continue;
        seen.add(s.code);
        const id = known.get(s.code);
        if (id !== undefined) {
          if (replace) await repos.smilies.update(id, { image: s.image, emotion: s.emotion });
          counts[replace ? "replaced" : "kept"]++;
        } else if (known.size + counts.added >= SMILIES_MAX) counts.full++;
        else {
          await repos.smilies.create({ ...s, position: position++ });
          counts.added++;
        }
      }
      return { result: counts, audit: { action: "smiley.imported", details: counts } };
    });
    if ("error" in report) return fail(report.status, { action: "import", error: report.error });
    return {
      done: "import",
      report: {
        ...report,
        unreadable: pack.unreadable,
        withoutImage: withoutImage.length,
        examples: withoutImage.slice(0, 10).join(", "),
      },
    };
  },
};
