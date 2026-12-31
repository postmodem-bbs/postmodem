// SPDX-License-Identifier: AGPL-3.0-or-later
// Old profile columns as board-defined fields (#133, ADR 0027, ADR 0037), from made-up boards:
// who sees what, which values are refused, and that stopping or repeating makes no duplicates.
import { Fields, type Permissions, type ProfileField, toFieldDef } from "@postmodem/core";
import type { Database } from "@postmodem/db";
import { openTestDatabase, testEngines } from "@postmodem/db/testing";
import { afterEach, describe, expect, it } from "vitest";
import { anonymise, importPrzemo, summarise } from "./przemo.ts";
import type { LegacySource, Row } from "./source.ts";

const VANILLA = [
  "user_id",
  "username",
  "user_icq",
  "user_aim",
  "user_yim",
  "user_msnm",
  "user_occ",
  "user_interests",
];
const SWITCHES_ON = { cgg: "1", cjob: "1", cinter: "1", cicq: "1", cyahoo: "1", cmsn: "1", gender: "1" };

interface Board {
  users: Row[];
  config?: Record<string, string>;
  custom?: Row[];
  /** The columns of an empty profile_fields table; else they are its rows' keys. */
  customColumns?: string[];
  /** Fails when the import asks for members after this one, as a lost connection would. */
  failAfter?: number;
}

function source(b: Board): LegacySource {
  const columns = [...new Set([...VANILLA, ...b.users.flatMap((u) => Object.keys(u))])];
  return {
    prefix: "phpbb_",
    tables: async () => ["phpbb_users", "phpbb_config", ...(b.custom ? ["phpbb_profile_fields"] : [])],
    columns: async (table) =>
      table === "users"
        ? columns
        : table === "profile_fields"
          ? (b.customColumns ?? [...new Set((b.custom ?? []).flatMap((row) => Object.keys(row)))])
          : [],
    all: async (table) => {
      if (table === "config")
        return Object.entries(b.config ?? {}).map(([config_name, config_value]) => ({
          config_name,
          config_value,
        }));
      return table === "profile_fields" ? (b.custom ?? []) : [];
    },
    batch: async (table, _key, after, limit) => {
      if (table !== "users") return [];
      if (b.failAfter !== undefined && after >= b.failAfter) throw new Error("connection lost");
      return b.users.filter((u) => Number(u.user_id) > after).slice(0, limit);
    },
    query: async () => [],
    close: async () => {},
  };
}

const user = (user_id: number, row: Row = {}): Row => ({
  user_id,
  username: `member${user_id}`,
  user_active: 1,
  ...row,
});
const custom = (id: number, row: Row = {}): Row => ({
  id,
  desc_short: `Field ${id}`,
  desc_long: "",
  makelinks: 0,
  max_value: 45,
  min_value: 1,
  numerics: 0,
  jumpbox: "",
  requires: 0,
  view_post: 2,
  view_profile: 1,
  set_form: 0,
  no_forum: "",
  prefix: "",
  suffix: "",
  editable: 1,
  view_by: 0,
  ...row,
});

let db: Database;
afterEach(() => db?.close());

async function imported(board: Board, engine: Parameters<typeof openTestDatabase>[0] = "sqlite") {
  db = await openTestDatabase(engine);
  await db.migrate();
  return { report: await importPrzemo(db.repos, source(board)), ...(await state(board)) };
}

/** The fields made by the import, by name, and a reader for members' values. */
async function state(board: Board) {
  const all = (await db.repos.profileFields.all()).filter((f) => /^custom\.f\d+$/.test(f.key));
  const fields = new Fields(db.repos.fields, all.map(toFieldDef));
  const as = (viewer: "guest" | "admin" | "moderator" | number) =>
    ({
      viewer: { userId: typeof viewer === "number" ? viewer : viewer === "guest" ? null : 999, groupIds: [] },
      can: (cap: string) =>
        viewer === "admin" ? true : viewer === "moderator" ? cap === "moderate.edit" : false,
    }) as unknown as Permissions;
  /** What this viewer reads of a member, by field name. */
  const read = async (viewer: Parameters<typeof as>[0], id: number) => {
    const got = await fields.load("user", [{ id, node: null, ownerId: id }], as(viewer));
    return Object.fromEntries(
      Object.entries(got.get(id) ?? {}).map(([key, v]) => [all.find((f) => f.key === key)!.title, v]),
    );
  };
  const byTitle = Object.fromEntries(all.map((f) => [f.title, f])) as Record<string, ProfileField>;
  return { board, all, byTitle, fields, read };
}

const problems = (report: Awaited<ReturnType<typeof importPrzemo>>) =>
  (report.issues["unusable-field-value"]?.examples ?? []).map((e) => `${e.id} ${e.note}`);

describe.each(testEngines())("old profile fields (%s)", (engine) => {
  const board: Board = {
    config: { ...SWITCHES_ON, default_lang: "polish", require_aim: "1", require_gender: "1" },
    users: [
      user(3, { user_aim: "1234567", user_viewaim: 1, user_occ: "Tester", user_gender: 2 }),
      user(4, { user_aim: "7654321", user_viewaim: 0, user_icq: "123456" }),
      user(5, { user_aim: "", user_viewaim: 1, user_msnm: "a@example.org", user_gender: 0 }),
      user(6, { user_aim: "55555", user_viewaim: 1, user_field_1: "Amiga", user_allow_field_1: 1 }),
    ],
    custom: [custom(1, { desc_short: "Komputer", requires: 1 })],
  };

  it("imports a Przemo board, keeps each member's choice and requires nothing", async () => {
    const { report, byTitle, read, all } = await imported(board, engine);
    expect(Object.keys(byTitle)).toEqual([
      "Zawód",
      "Gadu-Gadu",
      "Gadu-Gadu (ukryte)",
      "ICQ",
      "MSN Messenger",
      "Płeć",
      "Komputer",
    ]);
    expect(all.filter((f) => f.required)).toEqual([]);
    expect(await read("guest", 3)).toEqual({ Zawód: "Tester", "Gadu-Gadu": "1234567", Płeć: "Kobieta" });
    expect(await read("guest", 4)).toEqual({});
    expect(await read(3, 4)).toEqual({});
    expect(await read("moderator", 4)).toEqual({ ICQ: "123456" });
    for (const viewer of [4, "admin"] as const)
      expect(await read(viewer, 4)).toEqual({ "Gadu-Gadu (ukryte)": "7654321", ICQ: "123456" });
    const line = (f: (typeof report.profileFields)[number]) => [
      f.source,
      f.visibility,
      f.values,
      f.requiredBefore,
    ];
    expect(report.profileFields.map(line)).toEqual([
      ["user_occ", "everyone", 1, false],
      ["user_aim", "everyone", 2, true],
      ["user_aim:hidden", "self", 1, false],
      ["user_icq", "staff", 1, false],
      ["user_msnm", "staff", 1, false],
      ["user_gender", "everyone", 1, true],
      ["user_field_1", "everyone", 1, true],
    ]);
    expect(report.notImported.columns.phpbb_users ?? []).not.toContain("user_viewaim");
    expect(report.notImported.tables).toEqual([]);
    expect(report.notImported.config).toEqual([]);
    expect(summarise(report)).toContain("Komputer (user_field_1): 1 values, seen by everyone; required");
    expect(JSON.stringify(anonymise(report))).not.toContain("Komputer");
  });

  it("makes no second field when it stops and resumes, or runs again", async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    const run = (b: Board) => importPrzemo(db.repos, source(b), { batchSize: 1 });
    await expect(run({ ...board, failAfter: 4 })).rejects.toThrow("connection lost");
    expect((await state(board)).all).toHaveLength(5);
    const resumed = await run(board);
    expect(resumed.resumed).toBe(true);
    const after = await state(board);
    expect(after.all).toHaveLength(7);
    expect(resumed.profileFields.map((f) => f.values)).toEqual([0, 1, 0, 0, 1, 0, 1]);
    expect((await after.read("guest", 6))["Gadu-Gadu"]).toBe("55555");
    const again = await run(board);
    expect(again.counts["profile-fields"]).toBeUndefined();
    expect((await state(board)).all).toEqual(after.all);
  });

  it("doesn't bring back a field deleted before resuming", async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    const run = (b: Board) => importPrzemo(db.repos, source(b), { batchSize: 1 });
    await expect(run({ ...board, failAfter: 4 })).rejects.toThrow();
    const gg = (await state(board)).byTitle["Gadu-Gadu"]!;
    await db.repos.profileFields.delete(gg.id);
    const report = await run(board);
    expect((await state(board)).byTitle["Gadu-Gadu"]).toBeUndefined();
    expect(problems(report)).toEqual(["6 user_aim: the field was deleted"]);
  });

  it("writes nothing on a dry run, and reports the fields it would make", async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    const report = await importPrzemo(db.repos, source(board), { dryRun: true });
    expect(report.profileFields).toHaveLength(7);
    expect((await state(board)).all).toEqual([]);
    expect(await db.repos.legacyIds.list("profile-field")).toEqual([]);
  });

  it("exports the values with the member's data and erases them with the account", async () => {
    const { fields, byTitle } = await imported(board, engine);
    expect(await fields.personal(4)).toEqual({
      [byTitle["Gadu-Gadu (ukryte)"]!.key]: "7654321",
      [byTitle.ICQ!.key]: "123456",
    });
    await fields.removeEntity("user", 4);
    expect(await fields.personal(4)).toEqual({});
  });
});

describe("which fields, and who sees them", () => {
  const everything = {
    user_occ: "Clerk",
    user_interests: "Chess",
    user_icq: "123",
    user_aim: "cool+guy",
    user_yim: "y",
    user_msnm: "m",
  };
  const visibilities = (byTitle: Record<string, ProfileField>) =>
    Object.fromEntries(Object.values(byTitle).map((f) => [f.title, f.visibility]));

  it("vanilla phpBB2: AIM, and closed messengers for the member and staff", async () => {
    const { byTitle, read, report } = await imported({ users: [user(3, everything)] });
    expect(visibilities(byTitle)).toEqual({
      Occupation: "everyone",
      Interests: "everyone",
      AIM: "staff",
      ICQ: "staff",
      "Yahoo Messenger": "staff",
      "MSN Messenger": "staff",
    });
    expect((await read(3, 3)).AIM).toBe("cool guy");
    expect(await read(4, 3)).toEqual({ Occupation: "Clerk", Interests: "Chess" });
    expect(report.notImported.columns.phpbb_users).toBeUndefined();
  });

  it.each([
    ["the cgg setting", { cgg: "1" }, {}],
    ["the user_viewaim column", {}, { user_viewaim: 1 }],
  ])("knows a Przemo board by %s", async (_name, config, row) => {
    const { byTitle } = await imported({ config, users: [user(3, { user_aim: "12345", ...row })] });
    expect(byTitle.AIM).toBeUndefined();
    // Without the column nobody's choice is known, so the number counts as hidden.
    expect(byTitle["Gadu-Gadu (hidden)"] ?? byTitle["Gadu-Gadu"]).toBeDefined();
    expect(byTitle["Gadu-Gadu"]?.visibility).toBe("user_viewaim" in row ? "self" : undefined);
  });

  it.each([
    ["off", "0"],
    ["missing", undefined],
    ["something else", "yes"],
  ])("a switch that is %s hides the field from everyone but the member and admins", async (_name, value) => {
    const config = { cgg: "1", ...(value ? { cjob: value, cinter: value, cicq: value, gender: value } : {}) };
    const users = [user(3, { ...everything, user_aim: "123", user_viewaim: 1, user_gender: 1 })];
    const { byTitle } = await imported({ config, users });
    const seen = visibilities(byTitle);
    expect(seen["Gadu-Gadu"]).toBe("everyone");
    delete seen["Gadu-Gadu"];
    expect(new Set(Object.values(seen))).toEqual(new Set(["self"]));
    expect(Object.keys(seen)).toHaveLength(6);
  });

  it.each(["login_require", "crestrict"])("keeps guests out if %s did", async (key) => {
    const { read } = await imported({
      config: { ...SWITCHES_ON, [key]: "1" },
      custom: [custom(1)],
      users: [
        user(3, {
          user_occ: "Clerk",
          user_aim: "123",
          user_viewaim: 1,
          user_field_1: "x",
          user_allow_field_1: 1,
        }),
      ],
    });
    expect(await read("guest", 3)).toEqual({});
    expect(await read(4, 3)).toEqual({ Occupation: "Clerk", "Gadu-Gadu": "123", "Field 1": "x" });
  });

  it("makes no field for columns without data, or with only unusable data", async () => {
    const empty = { user_occ: "", user_interests: null, user_icq: "0", user_gender: 0, user_yim: "  " };
    const { all, report } = await imported({
      config: SWITCHES_ON,
      custom: [custom(1), custom(2, { numerics: 1 })],
      users: [user(3, { ...empty, user_aim: "x", user_viewaim: 1, user_field_1: "", user_field_2: 0 })],
    });
    expect(all).toEqual([]);
    expect(report.profileFields).toEqual([]);
    expect(problems(report)).toEqual(["3 user_aim: not a number"]);
  });

  // 1.13.x: remove_gadu_gadu.sql and its sisters drop cgg, user_aim and user_viewaim, then the
  // ICQ, Yahoo and MSN columns and switches. The rest of Przemo's fields stay.
  const OLD_1_13 = { cjob: "1", cinter: "0", gender: "1", require_gender: "1" };

  it("imports gender and custom fields of a Przemo 1.13 board, which has no Gadu-Gadu", async () => {
    const { byTitle, read, report } = await imported({
      config: OLD_1_13,
      custom: [custom(1)],
      users: [
        user(3, {
          user_gender: 1,
          user_occ: "a",
          user_interests: "b",
          user_field_1: "x",
          user_allow_field_1: 1,
        }),
      ],
    });
    expect(Object.keys(byTitle)).toEqual(["Occupation", "Interests", "Gender", "Field 1"]);
    expect(await read("guest", 3)).toEqual({ Occupation: "a", Gender: "Male", "Field 1": "x" });
    expect(report.profileFields.find((f) => f.source === "user_gender")?.requiredBefore).toBe(true);
    expect(report.notImported.config).toEqual([]);
    expect(report.notImported.tables).toEqual([]);
    expect(report.notImported.byOrigin?.unknown).toEqual({ tables: [], columns: {} });
  });

  it("knows Przemo's custom fields by their table alone, and then a missing switch is off", async () => {
    const { byTitle } = await imported({
      custom: [custom(1)],
      users: [user(3, { user_occ: "a", user_icq: "123", user_field_1: "x", user_allow_field_1: 1 })],
    });
    expect(visibilities(byTitle)).toEqual({ Occupation: "self", ICQ: "self", "Field 1": "everyone" });
  });

  it("keeps an old number private when a Przemo board can't say whether its member showed it", async () => {
    const { byTitle } = await imported({ config: OLD_1_13, users: [user(3, { user_aim: "12345" })] });
    expect(visibilities(byTitle)).toEqual({ AIM: "self" });
  });

  it.each([
    ["Przemo's", ["id", "desc_short", "view_by"], []],
    ["another mod's", ["id", "name"], ["phpbb_profile_fields"]],
  ])("an empty profile_fields table that is %s", async (_name, customColumns, left) => {
    const { report } = await imported({ users: [user(3)], custom: [], customColumns });
    expect(report.notImported.tables).toEqual(left);
  });

  it("reads only a profile_fields table with Przemo's columns", async () => {
    const { all, report } = await imported({
      config: SWITCHES_ON,
      users: [user(3, { user_field_1: "x", user_allow_field_1: 1 })],
      custom: [{ id: 1, name: "favourite", view_profile: 1, editable: 1 }],
    });
    expect(all).toEqual([]);
    expect(report.notImported.tables).toEqual(["phpbb_profile_fields"]);
  });

  it("leaves another mod's gender column and profile_fields table alone", async () => {
    const { all, report } = await imported({
      users: [user(3, { user_gender: 1, favourite: "x" })],
      custom: [{ field_id: 1, field_name: "favourite" }],
    });
    expect(all).toEqual([]);
    expect(report.notImported.tables).toEqual(["phpbb_profile_fields"]);
    expect(report.notImported.columns.phpbb_users).toEqual(
      expect.arrayContaining(["user_gender", "favourite"]),
    );
  });
});

describe("Przemo's custom fields", () => {
  const withFields = (fields: Row[], rows: Row[], config: Record<string, string> = SWITCHES_ON) => {
    const allowed = Object.fromEntries(fields.map((f) => [`user_allow_field_${f.id}`, 1]));
    return imported({ config, custom: fields, users: rows.map((r, i) => user(i + 3, { ...allowed, ...r })) });
  };

  it.each([
    [0, "everyone"],
    [1, "members"],
    [2, "staff"],
    [3, "self"],
    [4, "staff"],
    [5, "self"],
    [9, "self"],
  ])("view_by %i becomes %s", async (view_by, visibility) => {
    const { byTitle } = await withFields([custom(1, { view_by })], [{ user_field_1: "x" }]);
    expect(byTitle["Field 1"]?.visibility).toBe(visibility);
  });

  it("keeps a field's places, except by posts when some forums didn't show it", async () => {
    const x = Object.fromEntries([1, 2, 3, 4, 5].map((id) => [`user_field_${id}`, "x"]));
    const { all } = await withFields(
      [
        custom(1, { view_post: 1 }),
        custom(2, { view_post: 2, view_profile: 0 }),
        custom(3, { view_post: 3 }),
        custom(4, { view_post: 2, no_forum: "[3], [5]" }),
        custom(5, { view_post: 2, view_profile: 0, no_forum: "[3]" }),
      ],
      [x],
    );
    expect(all.map((f) => [f.placements, f.visibility])).toEqual([
      [["profile", "above"], "everyone"],
      [["author"], "everyone"],
      [["profile", "below"], "everyone"],
      [["profile"], "everyone"],
      [[], "self"],
    ]);
  });

  it("leaves out what its members never saw, and says so", async () => {
    const { all, report } = await withFields(
      [
        custom(1, { view_by: 2, editable: 0 }),
        custom(2, { view_by: 3, editable: 0 }),
        custom(3, { view_profile: 0, view_post: 0 }),
        custom(4, { editable: 0 }),
        custom(5, { desc_short: "adv_person", editable: 0 }),
      ],
      [
        {
          user_field_1: "note",
          user_field_2: "note",
          user_field_3: "x",
          user_field_4: "seen",
          user_field_5: 3,
        },
        { user_field_4: "switched off", user_allow_field_4: 0 },
      ],
    );
    expect(all.map((f) => [f.title, f.editable])).toEqual([["Field 4", "staff"]]);
    expect(report.issues["custom-field-left-out"]?.examples.map((e) => e.id)).toEqual([1, 2, 3]);
    expect(problems(report)).toEqual(["4 user_field_4: hidden from the member by an administrator"]);
    expect(report.notImported.byOrigin?.przemo.columns.phpbb_users).toContain("user_field_1");
    expect(report.notImported.byOrigin?.unknown.columns).toEqual({});
  });

  const leftOut = (report: Awaited<ReturnType<typeof importPrzemo>>) =>
    report.issues["custom-field-left-out"]?.examples.map((e) => `${e.id} ${e.note}`) ?? [];

  it("leaves out what members typed at registration but never saw again, and words it so", async () => {
    const x = Object.fromEntries([1, 2, 3, 4, 5].map((id) => [`user_field_${id}`, "x"]));
    const { all, report } = await withFields(
      [
        custom(1, { view_by: 2, editable: 0, requires: 1 }),
        custom(2, { view_by: 5, editable: 0, requires: 1, view_profile: 0, view_post: 0 }),
        custom(3, { view_by: 2, editable: 0 }),
        // The member list offered this one for sorting, so its members could see it.
        custom(4, { view_by: 1, editable: 0, requires: 1, view_profile: 0, view_post: 0 }),
        // Typed at registration and still in the member's form.
        custom(5, { view_by: 3, requires: 1 }),
      ],
      [x],
    );
    const typed = "members typed it at registration but never saw it again";
    expect(leftOut(report)).toEqual([`1 ${typed}`, `2 ${typed}`, "3 its members never saw it"]);
    expect(all.map((f) => [f.title, f.visibility, f.editable])).toEqual([
      ["Field 4", "self", "staff"],
      ["Field 5", "self", "member"],
    ]);
  });

  it.each([
    ["more choices than a list may have", Array.from({ length: 51 }, (_, i) => `c${i}`).join(","), "c50"],
    ["a choice that is too long", `${"x".repeat(101)},ok`, "ok"],
    ["a choice that isn't text", "a\x07b,ok", "ok"],
    ["a choice with a direction override", "a&#8238;b,ok", "ok"],
  ])("with %s, a text field still shows only the old choices", async (_name, jumpbox, good) => {
    const { all, read, report } = await withFields(
      [custom(1, { jumpbox })],
      [{ user_field_1: good }, { user_field_1: "taken off the list" }, { user_field_1: "a\x07b" }],
    );
    expect(all.map((f) => f.type)).toEqual(["text"]);
    expect(await read("guest", 3)).toEqual({ "Field 1": good });
    expect(await read("admin", 4)).toEqual({});
    expect(await read("admin", 5)).toEqual({});
    expect(problems(report)).toHaveLength(2);
    expect(report.issues["unusable-choices"]?.count).toBe(1);
  });

  it.each([",", " "])("a list with no choices at all (%j) showed nothing", async (jumpbox) => {
    const { all } = await withFields([custom(1, { jumpbox })], [{ user_field_1: "x" }]);
    expect(all).toEqual([]);
  });

  it("compares a value with the choices as stored, as Przemo did", async () => {
    // The form escaped what members picked, the admin panel didn't: Przemo never showed this one.
    const { read } = await withFields(
      [custom(1, { jumpbox: "R&B,rock" })],
      [{ user_field_1: "R&amp;B" }, { user_field_1: "rock" }],
    );
    expect(await read("admin", 3)).toEqual({});
    expect(await read("guest", 4)).toEqual({ "Field 1": "rock" });
  });

  it.each([2, 60])('"None" of %i pictures is empty, not unusable', async (length) => {
    const jumpbox = Array.from({ length }, (_, i) => `my_pic${i}.gif`).join(", ");
    const { read, report } = await withFields(
      [custom(1, { jumpbox })],
      [{ user_field_1: "no_image.gif" }, { user_field_1: "my_pic1.gif" }],
    );
    expect(await read("admin", 3)).toEqual({});
    expect(await read("guest", 4)).toEqual({ "Field 1": "my pic1" });
    expect(problems(report)).toEqual([]);
  });

  it.each([
    ["crossed", { min_value: 10, max_value: 5 }, "abcdefgh"],
    ["crossed, for a number", { min_value: 5, max_value: 2, numerics: 1 }, 123],
    ["crossed, for a list", { min_value: 10, max_value: 5, jumpbox: "one,two" }, "one"],
    ["a maximum of nothing", { max_value: 0 }, "abc"],
    ["a negative maximum", { max_value: -1 }, "abc"],
  ])("limits Przemo showed nothing under (%s) keep the field private", async (_name, limits, stored) => {
    const { all, read, report } = await withFields([custom(1, limits)], [{ user_field_1: stored }]);
    expect(all.map((f) => [f.visibility, f.min, f.max])).toEqual([["self", null, null]]);
    expect(await read("moderator", 3)).toEqual({});
    expect(await read(3, 3)).toEqual({ "Field 1": stored });
    expect(report.issues["unusable-limits"]?.examples.map((e) => e.id)).toEqual([1]);
  });

  it.each([
    ["a number under a minimum no number reaches", { numerics: 1, min_value: 11, max_value: 12 }, 1234],
    ["a number longer than its maximum with the sign", { numerics: 1, max_value: 2 }, -55],
    ["a short text under a minimum over ours", { min_value: 2500, max_value: 9000 }, "short"],
    ["a choice under the minimum", { jumpbox: "one,three", min_value: 4 }, "one"],
    ["a choice that isn't a number in a number field", { jumpbox: "one,2", numerics: 1 }, "one"],
    ["entities longer than the maximum", { max_value: 6 }, "a&amp;b&amp;"],
  ])("leaves out %s, which Przemo hid or cut", async (_name, row, stored) => {
    const { all, report } = await withFields([custom(1, row)], [{ user_field_1: stored }]);
    expect(all).toEqual([]);
    expect(problems(report)).toHaveLength(1);
  });

  it("uses no name or help with characters that aren't text", async () => {
    const { all } = await withFields(
      [
        custom(1, { desc_short: "a\x07b", desc_long: "c\x07d" }),
        custom(2, { desc_short: "a&#8238;b", desc_long: "c&#8238;d" }),
      ],
      [{ user_field_1: "x", user_field_2: "x" }],
    );
    expect(all.map((f) => [f.title, f.help])).toEqual([
      ["Field 1", ""],
      ["Field 2", ""],
    ]);
  });

  it.each(["one\x07\ntwo", "one\n&#8238;two", "one\n&#8203;two"])(
    "a longer text refuses control and direction characters: %j",
    async (stored) => {
      const { all, report } = await withFields([custom(1, { set_form: 1 })], [{ user_field_1: stored }]);
      expect(all).toEqual([]);
      expect(problems(report)).toEqual(["3 user_field_1: characters that aren't text"]);
    },
  );

  it("puts a value an administrator switched off for a member in a field of its own", async () => {
    const { read } = await withFields(
      [custom(1)],
      [{ user_field_1: "a" }, { user_field_1: "b", user_allow_field_1: 0 }],
    );
    expect(await read("guest", 3)).toEqual({ "Field 1": "a" });
    expect(await read("moderator", 4)).toEqual({});
    expect(await read(4, 4)).toEqual({ "Field 1 (hidden)": "b" });
  });

  it("keeps types, limits and choices", async () => {
    const { all, read, report } = await withFields(
      [
        custom(1, { numerics: 1, max_value: 4, min_value: 4 }),
        custom(2, { set_form: 1, max_value: 500, min_value: 3 }), // a tab is only white space
        custom(3, { jumpbox: "red, green,blue &amp; grey" }),
        custom(4, { jumpbox: "my_dog.gif,cat.gif" }),
        custom(5, { max_value: 9000, min_value: 9 }),
        custom(6, { jumpbox: Array.from({ length: 51 }, (_, i) => i + 1).join(",") }),
      ],
      [
        {
          user_field_1: 1998,
          user_field_2: "one\r\ntwo\tthree",
          user_field_3: "blue &amp; grey",
          user_field_4: "my_dog.gif",
          user_field_5: "long enough",
          user_field_6: "51",
        },
        { user_field_1: 98, user_field_2: "no", user_field_3: "black", user_field_4: "constructor" },
      ],
    );
    expect(all.map((f) => [f.type, f.min, f.max, f.options])).toEqual([
      ["number", 1000, 9999, []],
      ["textarea", 3, 500, []],
      ["select", null, null, ["red", "green", "blue & grey"]],
      ["select", null, null, ["my dog", "cat"]],
      ["textarea", 9, null, []],
      ["text", null, 45, []],
    ]);
    expect(Object.values(await read("guest", 3))).toEqual([
      1998,
      "one\ntwo three",
      "blue & grey",
      "my dog",
      "long enough",
      "51",
    ]);
    expect(await read("admin", 4)).toEqual({});
    expect(problems(report)).toHaveLength(4);
    expect(report.issues["unusable-choices"]?.examples.map((e) => e.id)).toEqual([6]);
  });

  it("reads names as plain text, within the panel's limits", async () => {
    const long = "ż".repeat(60);
    const { all } = await withFields(
      [
        custom(1, { desc_short: '<b onclick="x">Skype</b>-#', desc_long: "Your <i>name</i> &amp; more" }),
        custom(2, { desc_short: "<img src=x onerror=alert(1)>" }),
        custom(3, { desc_short: Buffer.from(long, "utf8"), desc_long: "x".repeat(255) }),
      ],
      [{ user_field_1: "a", user_field_2: "b", user_field_3: "c", user_allow_field_3: 0 }],
    );
    expect(all.map((f) => f.title)).toEqual(["Skype", "Field 2", `${"ż".repeat(40)}… (hidden)`]);
    expect(all[0]!.help).toBe("Your name & more");
    expect([...all[2]!.help]).toHaveLength(200);
    for (const f of all) expect([...f.title].length).toBeLessThanOrEqual(50);
  });

  it("ignores a field whose column is gone, or whose id isn't a number", async () => {
    const { all, report } = await withFields([custom(7), custom(0, { id: "1; DROP" })], [{}]);
    expect(all).toEqual([]);
    expect(report.issues["custom-field-left-out"]?.count).toBe(2);
  });
});

describe("hostile and broken values", () => {
  const bytes = (...b: number[]) => Buffer.from(b);
  it.each<[string, unknown, string | null]>([
    ["HTML stays text", "&lt;script&gt;x&lt;/script&gt;", "<script>x</script>"],
    ["unescaped HTML stays text", "<b>x</b>", "<b>x</b>"],
    ["entities are undone once", "a &amp;lt; b", "a &lt; b"],
    ["latin2", bytes(0xb1, 0xb6), "ąś"],
    ["Windows-1250", bytes(0x9c, 0xb9), "śą"],
    ["UTF-8", Buffer.from("żółw", "utf8"), "żółw"],
    ["white space becomes one space", "a\r\n\tb", "a b"],
    ["emoji with joiners", Buffer.from("&#128104;&#8205;&#128187;"), "👨‍💻"],
    ["a control character", "a\x07b", null],
    ["NUL", "a\x00b", null],
    ["a control character as an entity", "a&#7;b", null],
    ["a direction override", "a&#8238;b", null],
    ["a zero-width space", "a&#8203;b", null],
    ["an impossible entity", "a&#xD800;b", null],
    ["private use", "a&#57344;b", null],
    ["too long", "x".repeat(256), null],
    ["the longest there is", "x".repeat(255), "x".repeat(255)],
  ])("%s", async (_name, stored, shown) => {
    const { read, report } = await imported({ users: [user(3, { user_interests: stored })] });
    expect((await read(3, 3)).Interests).toBe(shown ?? undefined);
    expect(problems(report)).toHaveLength(shown === null ? 1 : 0);
    // The report names the member and the column, never what was in it.
    if (shown === null) expect(problems(report)[0]).toMatch(/^3 user_interests: [ -~]+$/);
  });

  it("refuses bytes a forced charset can't decode", async () => {
    db = await openTestDatabase("sqlite");
    await db.migrate();
    const board = { users: [user(3, { user_occ: bytes(0x61, 0xff) })] };
    const report = await importPrzemo(db.repos, source(board), { charset: "utf8" });
    expect(problems(report)).toEqual(["3 user_occ: characters that aren't text"]);
  });

  it.each(["12 34", "gg:123", "-5", "1".repeat(16), "１２３"])(
    "a messenger number isn't %s",
    async (stored) => {
      const { all } = await imported({
        config: SWITCHES_ON,
        users: [user(3, { user_aim: stored, user_viewaim: 1, user_icq: stored })],
      });
      expect(all).toEqual([]);
    },
  );

  // Each of these is a number to JavaScript, but the old board stored digits.
  it.each(["0x7CE", "1e3", "1998.5", "1998 ", " "])("a number is digits only: %j", async (stored) => {
    const { all } = await imported({
      config: SWITCHES_ON,
      custom: [custom(1, { numerics: 1 })],
      users: [user(3, { user_field_1: stored, user_allow_field_1: 1 })],
    });
    expect(all).toHaveLength(stored === "1998 " ? 1 : 0);
  });

  it("refuses a gender that isn't one of the choices", async () => {
    const { all, report } = await imported({ config: SWITCHES_ON, users: [user(3, { user_gender: 3 })] });
    expect(all).toEqual([]);
    expect(problems(report)).toEqual(["3 user_gender: not one of the field's choices"]);
  });
});
