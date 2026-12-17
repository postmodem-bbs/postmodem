// SPDX-License-Identifier: AGPL-3.0-or-later
// The board's own profile fields (#150) on every engine: the ready-made "From" and "Website",
// which take over the old columns' values, and fields admins add, change and delete.
import type { NewProfileField, Repositories } from "@postmodem/core";
import { type Kysely, sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "./database.ts";
import { migrations } from "./migrations.ts";
import { openTestDatabase, testEngines } from "./testing.ts";

describe.each(testEngines())("profile fields on %s", (engine) => {
  let db: Database;
  let r: Repositories;
  beforeEach(async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    r = db.repos;
  });
  afterEach(() => db.close());

  it("starts with From and Website, and adds, changes and deletes fields", async () => {
    const ready = await r.profileFields.all();
    expect(ready.map((f) => [f.key, f.type, f.titleKey, f.placements])).toEqual([
      ["custom.from", "text", "profile-field-from", ["profile", "author", "memberlist"]],
      ["custom.website", "link", "profile-field-website", ["profile"]],
    ]);

    const gg = await r.profileFields.create({
      title: "Gadu-Gadu",
      titleKey: null,
      help: "",
      type: "number",
      options: [],
      min: 1,
      max: null,
      required: false,
      visibility: "members",
      editable: "member",
      placements: ["profile"],
    });
    expect(gg.key).toBe(`custom.f${gg.id}`);
    expect(gg.position).toBe(3);
    const updated = await r.profileFields.update(gg.id, { title: "GG", placements: [], position: 0 });
    expect(updated).toMatchObject({ title: "GG", placements: [], position: 0, min: 1 });
    expect((await r.profileFields.all())[0]!.key).toBe(gg.key);

    const tom = await r.users.create({ username: "Tom", email: null });
    await r.fields.save("user", tom.id, gg.key, 1234);
    await r.fields.removeField("user", gg.key);
    await r.profileFields.delete(gg.id);
    expect(await r.profileFields.get(gg.id)).toBeUndefined();
    expect(await r.fields.load("user", [tom.id], [gg.key])).toEqual(new Map());
  });

  it("moves the old location and website columns into the ready-made fields", async () => {
    // Undo the migration's own work, add members with the old columns filled in, and run it again.
    const raw = db.kysely.withoutPlugins() as unknown as Kysely<unknown>;
    await sql`drop table profile_fields`.execute(raw);
    const kasia = await r.users.create({ username: "Kasia", email: null });
    const tom = await r.users.create({ username: "Tom", email: null });
    const ola = await r.users.create({ username: "Ola", email: null });
    await sql`update users set location = ${"Gdańsk"}, website = ${"https://example.org"} where id = ${kasia.id}`.execute(
      raw,
    );
    await sql`update users set website = ${"example.com/tom"} where id = ${tom.id}`.execute(raw);
    await sql`update users set website = ${"not a link"} where id = ${ola.id}`.execute(raw);
    await migrations(db.dialect)["0021_profile_fields"]!.up(raw);

    const values = await r.fields.load("user", [kasia.id, tom.id, ola.id], ["custom.from", "custom.website"]);
    expect(values.get(kasia.id)).toEqual({
      "custom.from": "Gdańsk",
      "custom.website": "https://example.org",
    });
    // phpBB2 put http:// in front of a website without one; what isn't a link is left out.
    expect(values.get(tom.id)).toEqual({ "custom.website": "http://example.com/tom" });
    expect(values.has(ola.id)).toBe(false);
    const { rows } = await sql<{
      n: number;
    }>`select count(*) as n from users where location <> '' or website <> ''`.execute(raw);
    expect(Number(rows[0]!.n)).toBe(0);
  });

  const field = (over: Partial<NewProfileField> = {}): NewProfileField => ({
    title: "Club",
    titleKey: null,
    help: "",
    type: "text",
    options: [],
    min: null,
    max: null,
    required: false,
    visibility: "everyone",
    editable: "member",
    placements: ["profile", "memberlist"],
    ...over,
  });

  /** The sort indexes there are, by name, with the column each covers. */
  async function sortIndexes(): Promise<string[]> {
    const raw = db.kysely.withoutPlugins() as unknown as Kysely<unknown>;
    const { rows } =
      db.dialect === "sqlite"
        ? await sql<{ name: string; def: string }>`select name, sql as def from sqlite_master
            where type = 'index' and name like 'field_values_user_sort_%'`.execute(raw)
        : // Only this test's schema: other test files run in parallel on the same server, each in
          // its own schema (testing.ts), and their indexes would show up here too.
          await sql<{ name: string; def: string }>`select indexname as name, indexdef as def from pg_indexes
            where schemaname = current_schema() and indexname like 'field_values_user_sort_%'`.execute(raw);
    return rows.map((r) => `${r.name}:${/v_int/.test(r.def) ? "v_int" : "v_text"}`).sort();
  }

  it("keeps a partial index for every field the member list can sort by (#144)", async () => {
    const from = (await r.profileFields.all()).find((f) => f.key === "custom.from")!;
    // "From" is in the member list from the start; "Website" isn't.
    expect(await sortIndexes()).toEqual([`field_values_user_sort_${from.id}:v_text`]);

    const age = await r.profileFields.create(field({ type: "number" }));
    const bio = await r.profileFields.create(field({ type: "textarea" }));
    const born = await r.profileFields.create(field({ type: "date" }));
    expect(await sortIndexes()).toEqual(
      [`field_values_user_sort_${from.id}:v_text`, `field_values_user_sort_${age.id}:v_int`].sort(),
    );

    await r.profileFields.update(from.id, { placements: ["profile"] });
    await r.profileFields.update(age.id, { type: "select", options: ["a"] });
    await r.profileFields.update(bio.id, { position: 9 });
    expect(await sortIndexes()).toEqual([`field_values_user_sort_${age.id}:v_text`]);

    await r.profileFields.delete(age.id);
    await r.profileFields.delete(born.id);
    expect(await sortIndexes()).toEqual([]);
  });

  it("the migration indexes fields that are already sortable", async () => {
    const age = await r.profileFields.create(field({ type: "number" }));
    const raw = db.kysely.withoutPlugins() as unknown as Kysely<unknown>;
    const from = (await r.profileFields.all()).find((f) => f.key === "custom.from")!;
    for (const id of [from.id, age.id])
      await sql`drop index ${sql.id(`field_values_user_sort_${id}`)}`.execute(raw);
    await migrations(db.dialect)["0022_profile_field_sort_indexes"]!.up(raw);
    expect(await sortIndexes()).toEqual(
      [`field_values_user_sort_${from.id}:v_text`, `field_values_user_sort_${age.id}:v_int`].sort(),
    );
  });

  it("lists members by a field, those without a value last either way", async () => {
    const age = await r.profileFields.create(field({ type: "number" }));
    const members: [string, string | null, number | null][] = [
      ["Kasia", "Kraków", 30],
      ["Tom", "Gdańsk", null],
      ["Ola", null, 7],
      ["Zed", "Warszawa", 100],
      ["Ania", "Gdańsk", 30],
    ];
    for (const [username, from, years] of members) {
      const u = await r.users.create({ username, email: null });
      if (from) await r.fields.save("user", u.id, "custom.from", from);
      if (years !== null) await r.fields.save("user", u.id, age.key, years);
    }
    const names = async (field: string, column: "vText" | "vInt", order: "asc" | "desc") =>
      (await r.users.list({ sort: { field, column }, order, page: { page: 1, perPage: 50 } })).items.map(
        (u) => u.username,
      );

    expect(await names("custom.from", "vText", "asc")).toEqual(["Ania", "Tom", "Kasia", "Zed", "Ola"]);
    expect(await names("custom.from", "vText", "desc")).toEqual(["Zed", "Kasia", "Ania", "Tom", "Ola"]);
    // Numbers in numeric order (7 before 30 before 100), not as text.
    expect(await names(age.key, "vInt", "asc")).toEqual(["Ola", "Ania", "Kasia", "Zed", "Tom"]);
    const page2 = await r.users.list({
      sort: { field: age.key, column: "vInt" },
      order: "desc",
      page: { page: 2, perPage: 2 },
    });
    expect(page2.items.map((u) => u.username)).toEqual(["Kasia", "Ola"]);
    expect(page2.total).toBe(5);
  });

  it("refuses a key outside the sortable grammar rather than quoting it", async () => {
    await expect(
      r.users.list({
        sort: { field: "custom.x' or 1=1 --", column: "vText" },
        order: "asc",
        page: { page: 1, perPage: 5 },
      }),
    ).rejects.toThrow(/not a sortable field key/);
  });
});
