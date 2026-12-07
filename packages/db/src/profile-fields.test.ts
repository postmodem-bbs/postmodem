// SPDX-License-Identifier: AGPL-3.0-or-later
// The board's own profile fields (#150) on every engine: the ready-made "From" and "Website",
// which take over the old columns' values, and fields admins add, change and delete.
import type { Repositories } from "@postmodem/core";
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
});
