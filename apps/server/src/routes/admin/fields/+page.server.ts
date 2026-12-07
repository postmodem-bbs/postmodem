// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/fields: the board's own profile fields (#150, ADR 0027). Every profile field but the
// username is one: "From" and "Website" come ready-made, and admins add, change, order and
// delete them. Deleting a field deletes every member's value of it.
import {
  FIELD_EDITORS,
  FIELD_HELP_MAX,
  FIELD_OPTION_MAX,
  FIELD_OPTIONS_MAX,
  FIELD_PLACEMENTS,
  FIELD_TEXT_MAX,
  FIELD_TITLE_MAX,
  FIELD_VISIBILITY,
  type NewProfileField,
  PROFILE_FIELD_TYPES,
  type ProfileField,
  type ProfileFieldType,
} from "@postmodem/core";
import { fail } from "@sveltejs/kit";
import { adminAudit, requireAdmin } from "#lib/server/admin.ts";
import { fieldTitle } from "#lib/server/profile-fields.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

/** The largest number a number field's limits may name. */
const NUMBER_LIMIT = 1_000_000_000_000;

export const load: PageServerLoad = async ({ locals, url }) => {
  requireAdmin(locals, url, "admin.users");
  return {
    fields: (await locals.ctx.db.repos.profileFields.all()).map((f) => ({
      ...f,
      title: fieldTitle(f, locals.locale),
      translated: f.titleKey !== null,
    })),
    types: PROFILE_FIELD_TYPES,
    visibility: FIELD_VISIBILITY,
    editors: FIELD_EDITORS,
    placements: FIELD_PLACEMENTS,
    limits: { title: FIELD_TITLE_MAX, help: FIELD_HELP_MAX },
  };
};

async function guarded(event: RequestEvent) {
  requireAdmin(event.locals, event.url, "admin.users");
  return { form: await event.request.formData(), ctx: event.locals.ctx };
}

type Definition = Omit<NewProfileField, "type" | "titleKey"> & { type?: ProfileFieldType };

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | undefined =>
  list.find((v) => v === value);

function limit(form: FormData, name: string): number | null | "invalid" {
  const raw = String(form.get(name) ?? "").trim();
  if (!raw) return null;
  const n = Number(raw);
  return /^-?\d+$/.test(raw) && Math.abs(n) <= NUMBER_LIMIT ? n : "invalid";
}

/** A field as the form describes it; the type only when creating (values depend on it). */
function readDefinition(form: FormData, type: ProfileFieldType): Definition | { error: string } {
  const title = String(form.get("title") ?? "").trim();
  if (!title || [...title].length > FIELD_TITLE_MAX) return { error: "title" };
  const help = String(form.get("help") ?? "").trim();
  if ([...help].length > FIELD_HELP_MAX) return { error: "help" };
  const options =
    type === "select"
      ? [
          ...new Set(
            String(form.get("options") ?? "")
              .split(/\r?\n/)
              .map((o) => o.trim())
              .filter(Boolean),
          ),
        ]
      : [];
  if (
    type === "select" &&
    (!options.length ||
      options.length > FIELD_OPTIONS_MAX ||
      options.some((o) => [...o].length > FIELD_OPTION_MAX))
  )
    return { error: "options" };
  let min: number | null = null;
  let max: number | null = null;
  if (type === "text" || type === "textarea" || type === "link" || type === "number") {
    const a = limit(form, "min");
    const b = limit(form, "max");
    if (a === "invalid" || b === "invalid") return { error: "limits" };
    if (type !== "number" && ((a !== null && a < 0) || (b !== null && (b < 1 || b > FIELD_TEXT_MAX[type]))))
      return { error: "limits" };
    if (a !== null && b !== null && a > b) return { error: "limits" };
    [min, max] = [a, b];
  }
  const visibility = oneOf(FIELD_VISIBILITY, form.get("visibility"));
  const editable = oneOf(FIELD_EDITORS, form.get("editable"));
  if (!visibility || !editable) return { error: "invalid" };
  const placements = FIELD_PLACEMENTS.filter((p) => form.getAll("placements").includes(p));
  // Asked at registration and of every member until filled in: only a field members change.
  const required = form.get("required") === "on";
  if (required && editable !== "member") return { error: "required" };
  return { title, help, options, min, max, required, visibility, editable, placements };
}

/** After a change: this process sees it at once, other replicas with the next settings refresh. */
const reload = (event: RequestEvent) => event.locals.ctx.profileFields.reload();

export const actions: Actions = {
  create: async (event) => {
    const { form, ctx } = await guarded(event);
    const type = oneOf(PROFILE_FIELD_TYPES, form.get("type"));
    if (!type) return fail(400, { action: "create", error: "type" });
    const def = readDefinition(form, type);
    if ("error" in def) return fail(400, { action: "create", error: def.error });
    const field = await ctx.db.repos.profileFields.create({ ...def, type, titleKey: null });
    await reload(event);
    await adminAudit(event.locals, "profile-field.created", "profile-field", field.id, {
      key: field.key,
      title: field.title,
      type,
    });
    return { done: "create" };
  },
  update: async (event) => {
    const { form, ctx } = await guarded(event);
    const id = Number(form.get("id"));
    const before = await ctx.db.repos.profileFields.get(id);
    if (!before) return fail(404, { action: "update", error: "missing", id });
    const def = readDefinition(form, before.type);
    if ("error" in def) return fail(400, { action: "update", error: def.error, id });
    // A ready-made field's name follows each reader's language until an admin renames it.
    const renamed = def.title !== fieldTitle(before, event.locals.locale);
    const { title, ...rest } = def;
    await ctx.db.repos.profileFields.update(id, renamed ? { ...def, titleKey: null } : rest);
    await reload(event);
    await adminAudit(event.locals, "profile-field.updated", "profile-field", id, {
      key: before.key,
      title,
      renamed,
      required: def.required,
    });
    return { done: "update", id };
  },
  delete: async (event) => {
    const { form, ctx } = await guarded(event);
    const field = await ctx.db.repos.profileFields.get(Number(form.get("id")));
    if (!field) return fail(404, { action: "delete", error: "missing" });
    if (form.get("confirm") !== "on") return fail(400, { action: "delete", error: "confirm", id: field.id });
    await ctx.db.repos.transaction(async (tx) => {
      await tx.fields.removeField("user", field.key);
      await tx.profileFields.delete(field.id);
    });
    await reload(event);
    await adminAudit(event.locals, "profile-field.deleted", "profile-field", field.id, {
      key: field.key,
      title: field.title,
    });
    return { done: "delete" };
  },
  /** Moves a field one place up or down, on forms and pages alike. */
  move: async (event) => {
    const { form, ctx } = await guarded(event);
    const { profileFields } = ctx.db.repos;
    const all = await profileFields.all();
    const i = all.findIndex((f) => f.id === Number(form.get("id")));
    const j = form.get("direction") === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= all.length) return fail(400, { action: "move", error: "invalid" });
    // Number them afresh, so equal positions (an import, say) can't stop a move.
    const order: ProfileField[] = [...all];
    [order[i], order[j]] = [order[j]!, order[i]!];
    for (const [n, f] of order.entries())
      if (f.position !== n + 1) await profileFields.update(f.id, { position: n + 1 });
    await reload(event);
    return { done: "move" };
  },
};
