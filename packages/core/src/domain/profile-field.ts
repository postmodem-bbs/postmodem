// SPDX-License-Identifier: AGPL-3.0-or-later
// What a board-defined profile field is (#150, ADR 0027), apart from what it means
// (../profile-fields.ts), so the repository ports can name it without a cycle.
import type { Id } from "./types.ts";

export const PROFILE_FIELD_TYPES = ["text", "textarea", "link", "number", "select", "date"] as const;
export type ProfileFieldType = (typeof PROFILE_FIELD_TYPES)[number];

/** Who may see a value, besides the member and the board's admins, who always may. */
export const FIELD_VISIBILITY = ["everyone", "members", "staff", "self"] as const;
export type FieldVisibility = (typeof FIELD_VISIBILITY)[number];

/** Who may change a value: the member (and admins), or admins only. */
export const FIELD_EDITORS = ["member", "staff"] as const;
export type FieldEditor = (typeof FIELD_EDITORS)[number];

/** Where a value shows, besides the member's own form. */
export const FIELD_PLACEMENTS = ["profile", "author", "above", "below", "memberlist"] as const;
export type FieldPlacement = (typeof FIELD_PLACEMENTS)[number];

export const FIELD_TITLE_MAX = 50;
export const FIELD_HELP_MAX = 200;
export const FIELD_OPTIONS_MAX = 50;
export const FIELD_OPTION_MAX = 100;
/** The longest a text value may be, whatever the field's own limit says. */
export const FIELD_TEXT_MAX = { text: 255, textarea: 2000, link: 255 } as const;

export interface ProfileField {
  id: Id;
  /** `custom.<name>`: the entity-field key its values are stored under. */
  key: string;
  /** The name as typed; for a ready-made field, in the board's language when it was created. */
  title: string;
  /** A ready-made field's message id: its name follows each reader's language. Null once renamed. */
  titleKey: string | null;
  help: string;
  type: ProfileFieldType;
  /** A select field's choices, in order. */
  options: string[];
  /** Text: the shortest and longest length. Number: the smallest and largest value. */
  min: number | null;
  max: number | null;
  /** Asked for at registration, and of members who haven't filled it in. */
  required: boolean;
  visibility: FieldVisibility;
  editable: FieldEditor;
  placements: FieldPlacement[];
  /** Order on forms and pages: lowest first. */
  position: number;
}

export type NewProfileField = Omit<ProfileField, "id" | "key" | "position"> & {
  key?: string;
  position?: number;
};

/**
 * A date (a birthday, say): a calendar day with no time, so time zones can't move it. The year
 * is optional. The member chooses separately whether others see the day and month, and the
 * year (which tells their age).
 */
export interface DateValue {
  year: number | null;
  month: number;
  day: number;
  showDay: boolean;
  showYear: boolean;
}
