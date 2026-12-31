// SPDX-License-Identifier: AGPL-3.0-or-later
// phpBB2's and Przemo's profile columns as board-defined profile fields (#133, ADR 0027, ADR 0037).
// This file decides, without a database: which old columns become fields, who sees them, and
// what each stored value means. przemo.ts creates a field when its first value is saved.
//
// Two rules decide every doubtful case. Nothing becomes more public than on the old board. And a
// value is read by a strict grammar and the field's own schema: what doesn't fit is left out and
// reported, not cleaned.
import {
  FIELD_HELP_MAX,
  FIELD_OPTION_MAX,
  FIELD_OPTIONS_MAX,
  FIELD_TEXT_MAX,
  FIELD_TITLE_MAX,
  type FieldPlacement,
  type FieldVisibility,
  type NewProfileField,
  valueSchema,
} from "@postmodem/core";
import { decodeEntities } from "@postmodem/markup";
import type { Row } from "./source.ts";

type Locale = "en" | "pl";

/** Names of phpBB2's and Przemo's own fields. With a key, the name follows the reader's language. */
export const STANDARD_TITLES = {
  user_occ: { en: "Occupation", pl: "Zawód", key: "profile-field-occupation" },
  user_interests: { en: "Interests", pl: "Zainteresowania", key: "profile-field-interests" },
  gg: { en: "Gadu-Gadu", pl: "Gadu-Gadu", key: null },
  ggHidden: { en: "Gadu-Gadu (hidden)", pl: "Gadu-Gadu (ukryte)", key: "profile-field-gg-hidden" },
  aim: { en: "AIM", pl: "AIM", key: null },
  user_icq: { en: "ICQ", pl: "ICQ", key: null },
  user_yim: { en: "Yahoo Messenger", pl: "Yahoo Messenger", key: null },
  user_msnm: { en: "MSN Messenger", pl: "MSN Messenger", key: null },
  user_gender: { en: "Gender", pl: "Płeć", key: "profile-field-gender" },
} as const;

// The rest is stored as typed text, in the board's language: choices and names have no keys.
const GENDERS = { en: ["Male", "Female"], pl: ["Mężczyzna", "Kobieta"] } as const;
const HIDDEN = { en: " (hidden)", pl: " (ukryte)" } as const;
const UNNAMED = { en: "Field", pl: "Pole" } as const;

export type ReadValue = { value: string | number } | { problem: string } | null;

export interface FieldPlan {
  /** The old column; with ":hidden" for the values their members didn't show. */
  source: string;
  def: NewProfileField;
  requiredBefore: boolean;
  /** This row's value for this field: null when there is none, or it belongs in the other one. */
  read(row: Row): ReadValue;
}

export interface ProfileFieldPlan {
  plans: FieldPlan[];
  /** Columns and config keys this read, so the report doesn't list them as not imported. */
  usedColumns: string[];
  usedConfig: string[];
  usedTable: boolean;
  problems: { kind: "custom-field-left-out" | "unusable-choices"; id: number; note: string }[];
}

export interface ProfileFieldSource {
  /** The columns of the users table. */
  columns: readonly string[];
  config: ReadonlyMap<string, string>;
  /** Rows of Przemo's profile_fields table, if there is one. */
  custom: readonly Row[];
  locale: Locale;
  /** Decodes a stored value's bytes; entities stay as they are. */
  text(value: unknown): string;
}

/** HTML tags dropped as PHP's strip_tags did: a "<" before white space is text, an unclosed tag runs to the end. */
export function stripTags(html: string): string {
  const [before, ...pieces] = html.split("<");
  const kept = pieces.map((piece) => {
    if (/^\s/.test(piece)) return `<${piece}`;
    const end = piece.indexOf(">");
    return end < 0 ? "" : piece.slice(end + 1);
  });
  return before + kept.join("");
}

// What text may hold: letters, marks, numbers, punctuation, symbols, spaces, and the two joiners
// some scripts need. So no control characters, no direction overrides, nothing unassigned, and
// not U+FFFD, which marks bytes that couldn't be decoded.
const LINE = /^(?:(?!\u{FFFD})[\p{L}\p{M}\p{N}\p{P}\p{S}\p{Zs}]|\u{200C}|\u{200D})+$/u;
const LINES = /^(?:(?!\u{FFFD})[\p{L}\p{M}\p{N}\p{P}\p{S}\p{Zs}\n]|\u{200C}|\u{200D})+$/u;

const oneLine = (v: string) => v.replace(/[\t\r\n]+/g, " ").trim();
const cut = (v: string, max: number) => {
  const chars = [...v];
  return chars.length > max
    ? `${chars
        .slice(0, max - 1)
        .join("")
        .trimEnd()}…`
    : v;
};
const int = (v: string) => (/^-?\d{1,9}$/.test(v) ? Number(v) : 0);

/** A label an old administrator typed, HTML allowed then: plain text here, or "" if it isn't any. */
function label(raw: string, max: number): string {
  const v = oneLine(decodeEntities(stripTags(raw)));
  return LINE.test(v) ? cut(v, max) : "";
}

/** PHP took "0" for empty, so the old board never showed it or counted it as filled in. */
const isEmpty = (v: string) => v === "" || v === "0";

const schemas = new WeakMap<NewProfileField, ReturnType<typeof valueSchema>>();

/** Checks a value the way the board will when it shows it: one that fails would never appear. */
function checked(def: NewProfileField, value: string | number): ReadValue {
  const schema = schemas.get(def) ?? valueSchema(def);
  schemas.set(def, schema);
  if (schema.safeParse(value).success) return { value };
  if (def.type === "select") return { problem: "not one of the field's choices" };
  if (def.type === "number") return { problem: "outside the field's limits" };
  return { problem: `${[...String(value)].length} characters, outside the field's limits` };
}

function readText(def: NewProfileField, raw: string): ReadValue {
  const multiline = def.type === "textarea";
  const v = multiline ? raw.replace(/\r\n?/g, "\n").trim() : oneLine(raw);
  if (isEmpty(v)) return null;
  if (!(multiline ? LINES : LINE).test(v)) return { problem: "characters that aren't text" };
  return checked(def, v);
}

function readDigits(def: NewProfileField, raw: string): ReadValue {
  const v = raw.trim();
  if (/^0*$/.test(v)) return null;
  return /^\d{1,15}$/.test(v) ? checked(def, v) : { problem: "not a number" };
}

/** The choices of a Przemo "jumpbox", each stored value with the name members saw; null if unusable. */
function readChoices(raw: string): Map<string, string> | null {
  const stored = raw.split(",").map(oneLine).filter(Boolean);
  // Choices that were images showed their file name without extension and underscores.
  const images = /\.(gif|jpg)/i.test(stored.at(-1) ?? "");
  const name = (v: string) =>
    images
      ? v
          .replace(/_/g, " ")
          .replace(/\.(gif|jpg)/gi, "")
          .trim()
      : v;
  const out = new Map(stored.map((v) => [v, name(v)]));
  if (new Set(out.values()).size < out.size) for (const v of out.keys()) out.set(v, v);
  const names = [...out.values()];
  const usable =
    names.length > 0 &&
    names.length <= FIELD_OPTIONS_MAX &&
    names.every((v) => LINE.test(v) && [...v].length <= FIELD_OPTION_MAX);
  return usable ? out : null;
}

export function planProfileFields(source: ProfileFieldSource): ProfileFieldPlan {
  const { config, locale } = source;
  const columns = new Set(source.columns);
  const out: ProfileFieldPlan = {
    plans: [],
    usedColumns: ["user_occ", "user_interests", "user_icq", "user_aim", "user_yim", "user_msnm"],
    usedConfig: [],
    usedTable: false,
    problems: [],
  };
  const value = (row: Row, column: string) => decodeEntities(source.text(row[column]));
  const isOne = (row: Row, column: string) => source.text(row[column]).trim() === "1";

  // Vanilla phpBB2 has neither; every Przemo board has both (issue #133).
  const przemo = config.has("cgg") || columns.has("user_viewaim");
  // Guests couldn't open a profile on such a board, so nothing in one was public.
  const closed = ["login_require", "crestrict"].some((key) => !isEmpty((config.get(key) ?? "").trim()));
  const open: FieldVisibility = closed ? "members" : "everyone";
  const setTo1 = (key: string) => {
    if (config.has(key)) out.usedConfig.push(key);
    return (config.get(key) ?? "").trim() === "1";
  };
  /** Przemo's switch for a field. Vanilla had none, so there its fields were on. */
  const on = (key: string) => setTo1(key) || (!przemo && !config.has(key));

  // Two places each, so a "(hidden)" field comes right after its own; 1 and 2 are the ready-made ones.
  let position = 11;
  const add = (
    column: string,
    def: Omit<NewProfileField, "required" | "position">,
    opts: {
      requiredBefore?: boolean;
      read(def: NewProfileField, row: Row): ReadValue;
      /** Whether this member showed the value; hidden ones go to a field of their own. */
      shown?(row: Row): boolean;
      hidden?: Pick<NewProfileField, "title" | "titleKey"> | "leave out";
    },
  ) => {
    const { shown = () => true, hidden, requiredBefore = false } = opts;
    // Never required: that would ask every member who left it empty (ADR 0037).
    const main: NewProfileField = { ...def, required: false, position };
    out.plans.push({
      source: column,
      def: main,
      requiredBefore,
      read(row) {
        const read = opts.read(main, row);
        if (!read || shown(row)) return read;
        return hidden === "leave out" ? { problem: "hidden from the member by an administrator" } : null;
      },
    });
    if (hidden && hidden !== "leave out") {
      const own: NewProfileField = { ...main, ...hidden, visibility: "self", position: position + 1 };
      out.plans.push({
        source: `${column}:hidden`,
        def: own,
        requiredBefore: false,
        read: (row) => (shown(row) ? null : opts.read(own, row)),
      });
    }
    position += 2;
  };

  const standard = (name: keyof typeof STANDARD_TITLES, visibility: FieldVisibility) => {
    const { key, ...titles } = STANDARD_TITLES[name];
    return {
      title: titles[locale],
      titleKey: key,
      help: "",
      type: "text" as const,
      options: [] as string[],
      min: null,
      max: null,
      visibility,
      editable: "member" as const,
      placements: ["profile"] as FieldPlacement[],
    };
  };
  const asText = (column: string) => ({
    read: (def: NewProfileField, row: Row) => readText(def, value(row, column)),
  });
  // The closed services (ADR 0027): the member and staff, for the administrators to decide.
  const messenger = (key: string): FieldVisibility => (on(key) ? "staff" : "self");

  add("user_occ", standard("user_occ", on("cjob") ? open : "self"), asText("user_occ"));
  add("user_interests", standard("user_interests", on("cinter") ? open : "self"), asText("user_interests"));
  if (przemo) {
    out.usedColumns.push("user_viewaim", "user_gender");
    add("user_aim", standard("gg", on("cgg") ? open : "self"), {
      requiredBefore: setTo1("require_aim"),
      read: (def, row) => readDigits(def, value(row, "user_aim")),
      shown: (row) => isOne(row, "user_viewaim"),
      hidden: { title: STANDARD_TITLES.ggHidden[locale], titleKey: STANDARD_TITLES.ggHidden.key },
    });
  } else
    add("user_aim", standard("aim", "staff"), {
      // phpBB2 stored an AIM name's spaces as "+", for the link it made.
      read: (def, row) => readText(def, value(row, "user_aim").replace(/\+/g, " ")),
    });
  add("user_icq", standard("user_icq", messenger("cicq")), {
    read: (def, row) => readDigits(def, value(row, "user_icq")),
  });
  add("user_yim", standard("user_yim", messenger("cyahoo")), asText("user_yim"));
  add("user_msnm", standard("user_msnm", messenger("cmsn")), asText("user_msnm"));
  if (!przemo) return out;

  const genders = GENDERS[locale];
  add(
    "user_gender",
    { ...standard("user_gender", on("gender") ? open : "self"), type: "select", options: [...genders] },
    {
      requiredBefore: setTo1("require_gender"),
      read: (def, row) => {
        const v = value(row, "user_gender").trim();
        if (isEmpty(v)) return null;
        return checked(def, v === "1" ? genders[0] : v === "2" ? genders[1] : "");
      },
    },
  );

  // ── the fields an administrator defined (admin_custom_fields.php) ──────────
  // Another mod has a table of the same name: only Przemo's has these columns.
  const custom = source.custom.filter((row) => "desc_short" in row && "view_by" in row);
  out.usedTable = source.custom.length === custom.length;
  for (const row of custom) {
    const setting = (name: string) => int(source.text(row[name]).trim());
    const id = setting("id");
    const column = `user_field_${id}`;
    const allow = `user_allow_field_${id}`;
    // Przemo's own marks in a name: "-#" hid it in topics, "<br>" broke its line.
    const name = source.text(row.desc_short).replaceAll("-#", "").replaceAll("<br>", "");
    // Not a field but a counter of invited people, for the package that takes that over.
    if (name.trim() === "adv_person") continue;
    if (id < 1 || !columns.has(column)) {
      out.problems.push({ kind: "custom-field-left-out", id, note: "no column with its values" });
      continue;
    }

    const viewBy = setting("view_by"); // 0 all, 1 members, 2 staff, 3 admins, 4 staff + member, 5 admins + member
    const editable = setting("editable") === 1;
    const requiredBefore = setting("requires") === 1;
    const inProfile = setting("view_profile") !== 0;
    const byPosts = setting("view_post");
    // Here a member always sees their own values, so a note about them they never saw stays out.
    const inForm = editable && (inProfile || byPosts !== 0 || requiredBefore);
    const seen = inForm || ([0, 1, 4, 5].includes(viewBy) && (inProfile || byPosts !== 0));
    if (!seen) {
      out.problems.push({ kind: "custom-field-left-out", id, note: "its members never saw it" });
      continue;
    }

    const placements: FieldPlacement[] = inProfile ? ["profile"] : [];
    const place = ({ 1: "above", 2: "author", 3: "below" } as Record<number, FieldPlacement>)[byPosts];
    // Kept out of some forums there; here a place by posts means every forum.
    if (place && source.text(row.no_forum).trim() === "") placements.push(place);
    const audience: Record<number, FieldVisibility> = { 0: open, 1: "members", 2: "staff", 4: "staff" };
    const visibility = placements.length ? (audience[viewBy] ?? "self") : "self";

    const jumpbox = decodeEntities(source.text(row.jumpbox)).trim();
    const choices = jumpbox ? readChoices(jumpbox) : null;
    if (jumpbox && !choices)
      out.problems.push({ kind: "unusable-choices", id, note: "imported as a text field" });
    const numeric = !jumpbox && setting("numerics") === 1;
    const [least, most] = [setting("min_value"), setting("max_value")];
    const longText = setting("set_form") === 1 || most > FIELD_TEXT_MAX.text;
    const type = choices ? "select" : numeric ? "number" : longText ? "textarea" : "text";
    // Both limits count characters: for a number, the smallest and largest with that many digits.
    let min: number | null = null;
    let max: number | null = null;
    if (type === "number") {
      if (least > 1 && least <= 10) min = 10 ** (least - 1);
      if (most >= 1 && most <= 10) max = 10 ** most - 1;
    } else if (type !== "select") {
      if (least > 1 && least <= FIELD_TEXT_MAX[type]) min = least;
      if (most >= 1 && most <= FIELD_TEXT_MAX[type]) max = most;
    }
    if (min !== null && max !== null && min > max) min = max = null;

    const suffix = HIDDEN[locale];
    const title = label(name, FIELD_TITLE_MAX) || `${UNNAMED[locale]} ${id}`;
    out.usedColumns.push(column, allow);
    add(
      column,
      {
        title,
        titleKey: null,
        help: label(source.text(row.desc_long), FIELD_HELP_MAX),
        type,
        options: choices ? [...choices.values()] : [],
        min,
        max,
        visibility,
        editable: editable ? "member" : "staff",
        placements,
      },
      {
        requiredBefore,
        read: (def, r) => {
          const raw = value(r, column);
          if (!choices && !numeric) return readText(def, raw);
          const v = oneLine(raw);
          if (isEmpty(v)) return null;
          if (choices) return checked(def, choices.get(v) ?? "");
          return /^-?\d{1,12}$/.test(v) ? checked(def, Number(v)) : { problem: "not a number" };
        },
        // An administrator could switch the field off for one member.
        shown: (r) => isOne(r, allow),
        hidden: editable
          ? { title: cut(title, FIELD_TITLE_MAX - suffix.length) + suffix, titleKey: null }
          : "leave out",
      },
    );
  }
  return out;
}
