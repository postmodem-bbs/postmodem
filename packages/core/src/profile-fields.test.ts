// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import type { Permissions } from "./domain/core-permissions.ts";
import { allows } from "./platform/fields.ts";
import {
  ageOn,
  calendarToday,
  canSortBy,
  fallsOn,
  type ProfileField,
  readFieldInput,
  SORTABLE_KEY,
  shownDate,
  sortColumn,
  toFieldDef,
  valueSchema,
} from "./profile-fields.ts";

const field = (over: Partial<ProfileField>): ProfileField => ({
  id: 1,
  key: "custom.f1",
  title: "Field",
  titleKey: null,
  help: "",
  type: "text",
  options: [],
  min: null,
  max: null,
  required: false,
  visibility: "everyone",
  editable: "member",
  placements: ["profile"],
  position: 1,
  ...over,
});

const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};

const perms = (userId: number | null, caps: string[] = []) =>
  ({ viewer: { userId, groupIds: [] }, can: (c: string) => caps.includes(c) }) as unknown as Permissions;

describe("profile field input", () => {
  it("reads text within the field's limits, and empty as clearing it", () => {
    const f = field({ min: 2, max: 5 });
    expect(readFieldInput(f, form({ "custom.f1": "  ab " }))).toEqual({ value: "ab" });
    expect(readFieldInput(f, form({ "custom.f1": "a" }))).toEqual({ problem: "short" });
    expect(readFieldInput(f, form({ "custom.f1": "abcdef" }))).toEqual({ problem: "long" });
    expect(readFieldInput(f, form({}))).toEqual({ value: null });
  });

  it("reads links, numbers and choices", () => {
    expect(readFieldInput(field({ type: "link" }), form({ "custom.f1": "javascript:alert(1)" }))).toEqual({
      problem: "invalid",
    });
    expect(readFieldInput(field({ type: "link" }), form({ "custom.f1": "https://example.org" }))).toEqual({
      value: "https://example.org",
    });
    const n = field({ type: "number", min: 1, max: 10 });
    expect(readFieldInput(n, form({ "custom.f1": "7" }))).toEqual({ value: 7 });
    expect(readFieldInput(n, form({ "custom.f1": "0" }))).toEqual({ problem: "small" });
    expect(readFieldInput(n, form({ "custom.f1": "1.5" }))).toEqual({ problem: "invalid" });
    const s = field({ type: "select", options: ["a", "b"] });
    expect(readFieldInput(s, form({ "custom.f1": "b" }))).toEqual({ value: "b" });
    expect(readFieldInput(s, form({ "custom.f1": "c" }))).toEqual({ problem: "invalid" });
  });

  it("reads dates with an optional year, and what the member shows of them", () => {
    const d = field({ type: "date" });
    expect(
      readFieldInput(d, form({ "custom.f1.day": "12", "custom.f1.month": "3", "custom.f1.showDay": "on" })),
    ).toEqual({ value: { year: null, month: 3, day: 12, showDay: true, showYear: false } });
    expect(
      readFieldInput(
        d,
        form({
          "custom.f1.day": "29",
          "custom.f1.month": "2",
          "custom.f1.year": "2000",
          "custom.f1.showYear": "on",
        }),
      ),
    ).toEqual({ value: { year: 2000, month: 2, day: 29, showDay: false, showYear: true } });
    expect(
      readFieldInput(d, form({ "custom.f1.day": "29", "custom.f1.month": "2", "custom.f1.year": "2001" })),
    ).toEqual({ problem: "date" });
    expect(readFieldInput(d, form({ "custom.f1.day": "31", "custom.f1.month": "4" }))).toEqual({
      problem: "date",
    });
    expect(readFieldInput(d, form({ "custom.f1.year": "1990" }))).toEqual({ problem: "date" });
    expect(
      valueSchema(d).safeParse({ year: null, month: 2, day: 29, showDay: true, showYear: false }).success,
    ).toBe(true);
  });
});

describe("dates", () => {
  it("counts ages and birthdays by the calendar, 29 February included", () => {
    expect(ageOn({ year: 2000, month: 3, day: 12 }, { year: 2026, month: 3, day: 11 })).toBe(25);
    expect(ageOn({ year: 2000, month: 3, day: 12 }, { year: 2026, month: 3, day: 12 })).toBe(26);
    expect(fallsOn({ month: 2, day: 29 }, { year: 2026, month: 2, day: 28 })).toBe(true);
    expect(fallsOn({ month: 2, day: 29 }, { year: 2028, month: 2, day: 28 })).toBe(false);
    expect(fallsOn({ month: 2, day: 29 }, { year: 2028, month: 2, day: 29 })).toBe(true);
    // Late on 31 December in UTC is already New Year's Day in Tokyo.
    expect(calendarToday(Date.UTC(2026, 11, 31, 20), "Asia/Tokyo")).toEqual({ year: 2027, month: 1, day: 1 });
  });

  it("shows only what the member chose", () => {
    const d = { year: 1987, month: 3, day: 12, showDay: true, showYear: false };
    expect(shownDate(d)).toEqual({ year: null, month: 3, day: 12 });
    expect(shownDate({ ...d, showYear: true })).toEqual({ year: 1987, month: 3, day: 12 });
    expect(shownDate({ ...d, showDay: false, showYear: true })).toBeNull();
  });
});

describe("who may read and change a field", () => {
  const access = (p: Permissions) => ({ perms: p, entityId: 5, node: null, ownerId: 5 });
  it("follows the field's visibility; the member and admins always see it", () => {
    const def = (visibility: ProfileField["visibility"]) => toFieldDef(field({ visibility }));
    expect(allows(def("everyone").read, access(perms(null)))).toBe(true);
    expect(allows(def("members").read, access(perms(null)))).toBe(false);
    expect(allows(def("members").read, access(perms(9)))).toBe(true);
    expect(allows(def("staff").read, access(perms(9)))).toBe(false);
    expect(allows(def("staff").read, access(perms(9, ["admin.access"])))).toBe(true);
    expect(allows(def("self").read, access(perms(9, ["admin.access"])))).toBe(false);
    expect(allows(def("self").read, access(perms(9, ["admin.users"])))).toBe(true);
    expect(allows(def("self").read, access(perms(5)))).toBe(true);
  });

  it("lets the member change it unless only staff may", () => {
    expect(allows(toFieldDef(field({})).write, access(perms(5)))).toBe(true);
    expect(allows(toFieldDef(field({ editable: "staff" })).write, access(perms(5)))).toBe(false);
    expect(allows(toFieldDef(field({ editable: "staff" })).write, access(perms(9, ["admin.users"])))).toBe(
      true,
    );
    expect(allows(toFieldDef(field({})).write, access(perms(9)))).toBe(false);
  });
});

describe("sorting the member list by a field (#144)", () => {
  const listed = (over: Partial<ProfileField>) => field({ placements: ["profile", "memberlist"], ...over });

  it("sorts fields shown in the member list that have one comparable value", () => {
    expect(sortColumn(listed({ type: "text" }))).toBe("vText");
    expect(sortColumn(listed({ type: "link" }))).toBe("vText");
    expect(sortColumn(listed({ type: "select" }))).toBe("vText");
    expect(sortColumn(listed({ type: "number" }))).toBe("vInt");
    expect(sortColumn(listed({ type: "textarea" }))).toBeNull();
    // A date's order would tell the day or year a member hides.
    expect(sortColumn(listed({ type: "date" }))).toBeNull();
    expect(sortColumn(field({ type: "text" }))).toBeNull();
    // Declared on the entity-field definition, as PLATFORM-SERVICES §5 has it.
    expect(toFieldDef(listed({ type: "select" })).sortable).toBe(true);
    expect(toFieldDef(listed({ type: "date" })).sortable).toBe(false);
  });

  it("only by fields the viewer may read for every member", () => {
    expect(canSortBy(listed({ visibility: "everyone" }), perms(null))).toBe(true);
    expect(canSortBy(listed({ visibility: "members" }), perms(null))).toBe(false);
    expect(canSortBy(listed({ visibility: "members" }), perms(9))).toBe(true);
    expect(canSortBy(listed({ visibility: "staff" }), perms(9))).toBe(false);
    expect(canSortBy(listed({ visibility: "staff" }), perms(9, ["admin.access"]))).toBe(true);
    // Seeing one's own value isn't seeing everyone's.
    expect(canSortBy(listed({ visibility: "self" }), perms(9))).toBe(false);
    expect(canSortBy(listed({ visibility: "self" }), perms(9, ["admin.users"]))).toBe(true);
    expect(canSortBy(listed({ type: "date" }), perms(9, ["admin.users"]))).toBe(false);
  });

  it("indexes only keys of a strict grammar", () => {
    for (const key of ["custom.from", "custom.f12", "custom.ggNumber"])
      expect(SORTABLE_KEY.test(key)).toBe(true);
    for (const key of [
      "from",
      "custom.",
      "custom.1st",
      "custom.gg-number",
      "custom.a'b",
      "custom.a b",
      "custom.a\n",
      `custom.${"a".repeat(65)}`,
      `custom.new-${"0".repeat(8)}`,
    ])
      expect(SORTABLE_KEY.test(key)).toBe(false);
  });
});
