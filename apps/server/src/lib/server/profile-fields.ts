// SPDX-License-Identifier: AGPL-3.0-or-later
// The board's own profile fields (#150, ADR 0027) for the pages: the definitions this process
// knows (reloaded with the settings, so a change made elsewhere arrives within seconds), the
// inputs a form shows, saving them, and the values a page shows where each field is placed.
import {
  ageOn,
  calendarToday,
  type DateValue,
  type FieldInputProblem,
  type FieldPlacement,
  type Id,
  type Permissions,
  type ProfileField,
  type Repositories,
  readFieldInput,
  shownDate,
  toFieldDef,
  type User,
} from "@postmodem/core";
import { type SupportedLocale, translator } from "@postmodem/i18n";
import type { Platform } from "./platform.ts";

export interface BoardFields {
  /** Every field, in order. */
  readonly list: readonly ProfileField[];
  /** Re-reads the definitions and registers them with the entity-fields service. */
  reload(): Promise<void>;
}

export function boardFields(
  repos: Pick<Repositories, "profileFields">,
  platform: Pick<Platform, "fields">,
): BoardFields {
  let list: ProfileField[] = [];
  return {
    get list() {
      return list;
    },
    async reload() {
      const fresh = await repos.profileFields.all();
      platform.fields.replace("custom.", fresh.map(toFieldDef));
      list = fresh;
    },
  };
}

/** A ready-made field's name follows the reader's language; a renamed one is as typed. */
export function fieldTitle(f: Pick<ProfileField, "title" | "titleKey">, locale: SupportedLocale): string {
  if (!f.titleKey) return f.title;
  const translated = translator(locale)(f.titleKey);
  return translated === f.titleKey ? f.title : translated;
}

/** A value as a page shows it. */
export interface ShownField {
  key: string;
  title: string;
  text: string;
  /** A link field's address. */
  href?: string;
  /** A textarea keeps its line breaks. */
  multiline?: boolean;
}

function dateText(d: DateValue, locale: SupportedLocale, timeZone: string, now: number): string | null {
  const shown = shownDate(d);
  if (!shown) return null;
  // Noon UTC on that day: formatting it in UTC can't land on a neighbouring day.
  const at = Date.UTC(shown.year ?? 2000, shown.month - 1, shown.day, 12);
  const text = new Intl.DateTimeFormat(locale, {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    ...(shown.year !== null ? { year: "numeric" } : {}),
  }).format(at);
  if (shown.year === null) return text;
  const age = ageOn({ year: shown.year, month: shown.month, day: shown.day }, calendarToday(now, timeZone));
  return age >= 0 ? `${text} (${translator(locale)("profile-field-age", { age })})` : text;
}

/** How one stored value shows; null when there is nothing to show (a hidden date). */
export function showValue(
  f: ProfileField,
  value: unknown,
  locale: SupportedLocale,
  timeZone: string,
  now = Date.now(),
): ShownField | null {
  const title = fieldTitle(f, locale);
  if (f.type === "date") {
    const text = dateText(value as DateValue, locale, timeZone, now);
    return text ? { key: f.key, title, text } : null;
  }
  if (f.type === "number")
    return {
      key: f.key,
      title,
      text: new Intl.NumberFormat(locale, { useGrouping: false }).format(value as number),
    };
  if (f.type === "link") return { key: f.key, title, text: value as string, href: value as string };
  return { key: f.key, title, text: value as string, ...(f.type === "textarea" ? { multiline: true } : {}) };
}

export interface Reader {
  ctx: App.Locals["ctx"];
  perms: Permissions;
  locale: SupportedLocale;
  dates: { timeZone: string };
}

/**
 * The values each member shows in one place on a page, for every member of the page in one
 * query, as this reader may see them.
 */
export async function shownFields(
  reader: Reader,
  users: Pick<User, "id">[],
  placement: FieldPlacement,
): Promise<Map<Id, ShownField[]>> {
  const placed = reader.ctx.profileFields.list.filter((f) => f.placements.includes(placement));
  const out = new Map<Id, ShownField[]>();
  if (!placed.length || !users.length) return out;
  const values = await reader.ctx.platform.fields.load(
    "user",
    users.map((u) => ({ id: u.id, node: null, ownerId: u.id })),
    reader.perms,
    placed.map((f) => f.key),
  );
  const now = Date.now();
  for (const [id, stored] of values) {
    const shown = placed.flatMap((f) =>
      f.key in stored
        ? [showValue(f, stored[f.key], reader.locale, reader.dates.timeZone, now)].filter((s) => !!s)
        : [],
    ) as ShownField[];
    if (shown.length) out.set(id, shown);
  }
  return out;
}

/** One input of the profile form. */
export interface FieldInput {
  key: string;
  title: string;
  help: string;
  type: ProfileField["type"];
  options: string[];
  min: number | null;
  max: number | null;
  required: boolean;
  /** Whether this viewer may change it; otherwise the form shows it without an input. */
  editable: boolean;
  value: unknown;
  /** The value as text, for a field this viewer can't change. */
  shown: string | null;
}

const accessFor = (perms: Permissions, userId: Id) => ({
  perms,
  entityId: userId,
  node: null,
  ownerId: userId,
});

/** The fields a profile form shows for this member, as the viewer may see and change them. */
export async function fieldInputs(reader: Reader, userId: Id): Promise<FieldInput[]> {
  const { fields } = reader.ctx.platform;
  const list = reader.ctx.profileFields.list;
  const stored =
    (await fields.load("user", [{ id: userId, node: null, ownerId: userId }], reader.perms)).get(userId) ??
    {};
  const access = accessFor(reader.perms, userId);
  return list.flatMap((f) => {
    const def = fields.definition(f.key);
    if (!def) return [];
    const editable = typeof def.write === "function" && def.write(access);
    if (!editable && !(f.key in stored)) return [];
    return [
      {
        key: f.key,
        title: fieldTitle(f, reader.locale),
        help: f.help,
        type: f.type,
        options: f.options,
        min: f.min,
        max: f.max,
        required: f.required,
        editable,
        value: stored[f.key] ?? null,
        shown:
          editable || !(f.key in stored)
            ? null
            : (showValue(
                f,
                // The member's own form shows the whole date, whatever others see of it.
                f.type === "date"
                  ? { ...(stored[f.key] as DateValue), showDay: true, showYear: true }
                  : stored[f.key],
                reader.locale,
                reader.dates.timeZone,
              )?.text ?? null),
      },
    ];
  });
}

/** The months' names for the date inputs, in the reader's language. */
export function monthNames(locale: SupportedLocale): string[] {
  const f = new Intl.DateTimeFormat(locale, { month: "long", timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, i) => f.format(Date.UTC(2000, i, 1, 12)));
}

/** What the form gave for each field, by input name, as typed: shown again when saving fails. */
export type TypedFields = Record<string, string>;

export interface ReadFields {
  /** What to store for each field this viewer may change; null clears it. */
  changes: [key: string, value: unknown][];
  /** The problems, by field key. */
  problems: Record<string, FieldInputProblem>;
  typed: TypedFields;
}

/**
 * The fields the board asks every member for (#150): required, and ones the member fills in.
 * A required field only admins change can't be asked of the member, so it isn't one.
 */
export function requiredFields(ctx: Pick<App.Locals["ctx"], "profileFields">): ProfileField[] {
  return ctx.profileFields.list.filter((f) => f.required && f.editable === "member");
}

/** Reads one field, and a required one left empty is a problem. */
function readOne(f: ProfileField, form: FormData, out: ReadFields, required: boolean) {
  const read = readFieldInput(f, form);
  if ("problem" in read) out.problems[f.key] = read.problem;
  else if (read.value === null && required && f.required && f.editable === "member")
    out.problems[f.key] = "required";
  else out.changes.push([f.key, read.value]);
}

function typedOf(form: FormData): TypedFields {
  const typed: TypedFields = {};
  for (const [name, value] of form)
    if (name.startsWith("custom.") && typeof value === "string") typed[name] = value;
  return typed;
}

/**
 * Reads the profile form's fields that this viewer may change. Saves nothing. The member's own
 * form can't leave a required field empty; an admin editing someone else's can.
 */
export function readFieldInputs(reader: Reader, userId: Id, form: FormData): ReadFields {
  const { fields } = reader.ctx.platform;
  const access = accessFor(reader.perms, userId);
  const self = reader.perms.viewer.userId === userId;
  const out: ReadFields = { changes: [], problems: {}, typed: typedOf(form) };
  for (const f of reader.ctx.profileFields.list) {
    const def = fields.definition(f.key);
    if (!def || typeof def.write !== "function" || !def.write(access)) continue;
    readOne(f, form, out, self);
  }
  return out;
}

/** Registration's inputs: the required fields, empty. */
export function registrationInputs(ctx: App.Locals["ctx"], locale: SupportedLocale): FieldInput[] {
  return requiredFields(ctx).map((f) => ({
    key: f.key,
    title: fieldTitle(f, locale),
    help: f.help,
    type: f.type,
    options: f.options,
    min: f.min,
    max: f.max,
    required: true,
    editable: true,
    value: null,
    shown: null,
  }));
}

/** Reads registration's required fields. Saves nothing: the account doesn't exist yet. */
export function readRegistrationFields(ctx: App.Locals["ctx"], form: FormData): ReadFields {
  const out: ReadFields = { changes: [], problems: {}, typed: typedOf(form) };
  for (const f of requiredFields(ctx)) readOne(f, form, out, true);
  return out;
}

/** Stores registration's fields on the new account; readRegistrationFields checked them. */
export async function writeRegistrationFields(
  ctx: App.Locals["ctx"],
  userId: Id,
  changes: ReadFields["changes"],
) {
  for (const [key, value] of changes)
    if (value !== null) await ctx.db.repos.fields.save("user", userId, key, value);
}

/** The names of the required fields this member hasn't filled in, for the reminder on every page. */
export async function missingRequired(ctx: App.Locals["ctx"], userId: Id, locale: SupportedLocale) {
  const required = requiredFields(ctx);
  if (!required.length) return [];
  const stored =
    (
      await ctx.db.repos.fields.load(
        "user",
        [userId],
        required.map((f) => f.key),
      )
    ).get(userId) ?? {};
  return required.filter((f) => !(f.key in stored)).map((f) => fieldTitle(f, locale));
}

/** Stores what readFieldInputs read. */
export async function writeFieldInputs(reader: Reader, userId: Id, changes: ReadFields["changes"]) {
  const access = accessFor(reader.perms, userId);
  for (const [key, value] of changes)
    await reader.ctx.platform.fields.set(key, access, value === null ? undefined : value);
}
