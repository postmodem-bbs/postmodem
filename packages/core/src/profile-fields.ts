// SPDX-License-Identifier: AGPL-3.0-or-later
// Profile fields defined by the board's admins (#150, ADR 0027): every profile field but the
// username. A definition is a row the admin panel edits; its values are entity fields on the
// user (PLATFORM-SERVICES §5), under the key `custom.<name>`. This file is what a definition
// means: the value it accepts, who may read and change it, how a form gives it and how it shows.
import { z } from "zod";
import { allows, defineField, type FieldAccess, type FieldDef } from "./platform/fields.ts";

export * from "./domain/profile-field.ts";

import { type DateValue, FIELD_TEXT_MAX, type ProfileField } from "./domain/profile-field.ts";

const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const YEAR_MIN = 1900;

function validDate(year: number | null, month: number, day: number): boolean {
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(day) || day < 1) return false;
  if (year === null) return day <= DAYS_IN_MONTH[month - 1]!;
  if (month === 2 && day === 29) return isLeap(year);
  return day <= DAYS_IN_MONTH[month - 1]!;
}

const dateSchema = z
  .object({
    year: z.number().int().min(YEAR_MIN).max(9999).nullable(),
    month: z.number().int(),
    day: z.number().int(),
    showDay: z.boolean(),
    showYear: z.boolean(),
  })
  .refine((d) => validDate(d.year, d.month, d.day), "not a date");

const LINK = /^https?:\/\/[^\s"'<>]+$/i;

/** The values a field accepts, as stored. */
export function valueSchema(f: Pick<ProfileField, "type" | "options" | "min" | "max">): z.ZodType<unknown> {
  switch (f.type) {
    case "text":
    case "textarea":
    case "link": {
      let s = z.string().min(Math.max(1, f.min ?? 1));
      s = s.max(Math.min(f.max ?? FIELD_TEXT_MAX[f.type], FIELD_TEXT_MAX[f.type]));
      return f.type === "link" ? s.regex(LINK) : s;
    }
    case "number": {
      let n = z.number().int();
      if (f.min !== null) n = n.min(f.min);
      if (f.max !== null) n = n.max(f.max);
      return n;
    }
    case "select":
      return z.string().refine((v) => f.options.includes(v));
    case "date":
      return dateSchema;
  }
}

/** Whether the viewer administers members (admins always see and may change every field). */
const isAdmin = (a: FieldAccess) => a.perms.can("admin.users", null);
const isSelf = (a: FieldAccess) => a.perms.viewer.userId !== null && a.perms.viewer.userId === a.ownerId;
const isStaff = (a: FieldAccess) => a.perms.can("moderate.edit", a.node) || a.perms.can("admin.access", null);

/** The entity-field definition the platform service stores and checks values with. */
export function toFieldDef(f: ProfileField): FieldDef<unknown> {
  const read = (a: FieldAccess) => {
    if (isSelf(a) || isAdmin(a)) return true;
    switch (f.visibility) {
      case "everyone":
        return true;
      case "members":
        return a.perms.viewer.userId !== null;
      case "staff":
        return isStaff(a);
      case "self":
        return false;
    }
  };
  const write = (a: FieldAccess) => isAdmin(a) || (f.editable === "member" && isSelf(a));
  return defineField({
    key: f.key,
    target: "user",
    schema: valueSchema(f),
    read,
    write,
    personal: true,
    sortable: sortColumn(f) !== null,
  });
}

export type FieldInputProblem = "required" | "invalid" | "short" | "long" | "small" | "large" | "date";

/**
 * What a form gave for a field: the value to store, `null` to clear it, or the problem. Inputs
 * are named after the field key: `<key>` (and for a date `<key>.day`, `.month`, `.year`,
 * `.showDay`, `.showYear`).
 */
export function readFieldInput(
  f: ProfileField,
  form: FormData,
): { value: unknown } | { problem: FieldInputProblem } {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  if (f.type === "date") {
    const day = text(`${f.key}.day`);
    const month = text(`${f.key}.month`);
    const year = text(`${f.key}.year`);
    if (!day && !month && !year) return { value: null };
    const d = Number(day);
    const m = Number(month);
    const y = year ? Number(year) : null;
    if (
      !day ||
      !month ||
      (y !== null && (!Number.isInteger(y) || y < YEAR_MIN || y > 9999)) ||
      !validDate(y, m, d)
    )
      return { problem: "date" };
    return {
      value: {
        year: y,
        month: m,
        day: d,
        showDay: form.get(`${f.key}.showDay`) === "on",
        showYear: y !== null && form.get(`${f.key}.showYear`) === "on",
      } satisfies DateValue,
    };
  }
  const raw =
    f.type === "textarea"
      ? String(form.get(f.key) ?? "")
          .replace(/\r\n/g, "\n")
          .trim()
      : text(f.key);
  if (!raw) return { value: null };
  if (f.type === "number") {
    if (!/^-?\d+$/.test(raw)) return { problem: "invalid" };
    const n = Number(raw);
    if (!Number.isSafeInteger(n)) return { problem: "invalid" };
    if (f.min !== null && n < f.min) return { problem: "small" };
    if (f.max !== null && n > f.max) return { problem: "large" };
    return { value: n };
  }
  if (f.type === "select") return f.options.includes(raw) ? { value: raw } : { problem: "invalid" };
  const length = [...raw].length;
  if (f.min !== null && length < f.min) return { problem: "short" };
  if (length > Math.min(f.max ?? FIELD_TEXT_MAX[f.type], FIELD_TEXT_MAX[f.type])) return { problem: "long" };
  if (f.type === "link" && !LINK.test(raw)) return { problem: "invalid" };
  return { value: raw };
}

/** "Today" in a time zone, as a calendar day. */
export function calendarToday(now: number, timeZone: string): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  })
    .formatToParts(now)
    .reduce<Record<string, number>>(
      (o, p) => (p.type === "literal" ? o : { ...o, [p.type]: Number(p.value) }),
      {},
    );
  return { year: parts.year!, month: parts.month!, day: parts.day! };
}

/** The age a date of birth gives on a calendar day. */
export function ageOn(
  born: { year: number; month: number; day: number },
  today: { year: number; month: number; day: number },
) {
  const before = today.month < born.month || (today.month === born.month && today.day < born.day);
  return today.year - born.year - (before ? 1 : 0);
}

/**
 * Whether a date falls on this day. 29 February falls on 28 February in years without one,
 * so a member born on it still has a birthday.
 */
export function fallsOn(
  d: Pick<DateValue, "month" | "day">,
  today: { year: number; month: number; day: number },
) {
  if (d.month === 2 && d.day === 29 && !isLeap(today.year)) return today.month === 2 && today.day === 28;
  return d.month === today.month && d.day === today.day;
}

/** The part of a date others may see: nothing, the day and month, or all of it. */
export function shownDate(d: DateValue): { month: number; day: number; year: number | null } | null {
  if (!d.showDay) return null;
  return { month: d.month, day: d.day, year: d.showYear ? d.year : null };
}

/**
 * The typed column (PLATFORM-SERVICES §5) a field's member-list order reads, or null when the
 * member list can't be sorted by it (#144). Only fields shown there are sortable, and only those
 * with one comparable value: text, link and list fields by `v_text`, numbers by `v_int`. Long
 * text isn't worth sorting, and a date would give away the day or year a member hides.
 */
export function sortColumn(f: Pick<ProfileField, "type" | "placements">): "vText" | "vInt" | null {
  if (!f.placements.includes("memberlist")) return null;
  switch (f.type) {
    case "text":
    case "link":
    case "select":
      return "vText";
    case "number":
      return "vInt";
    case "textarea":
    case "date":
      return null;
  }
}

/**
 * Whether a viewer may sort the member list by a field: it is sortable and they may read every
 * member's value. Otherwise the order would tell them values they can't see.
 */
export function canSortBy(f: ProfileField, perms: FieldAccess["perms"]): boolean {
  return (
    sortColumn(f) !== null && allows(toFieldDef(f).read, { perms, entityId: 0, node: null, ownerId: null })
  );
}

/**
 * The keys a sort index may be built for: a profile field's, in the entity-field key grammar
 * (`defineField`). The key goes into the index's WHERE clause as a literal (a planner only uses
 * a partial index whose condition it can match), so only this grammar is accepted, never a key
 * quoted as it comes.
 */
export const SORTABLE_KEY = /^custom\.[a-zA-Z][a-zA-Z0-9]{0,63}$/;
