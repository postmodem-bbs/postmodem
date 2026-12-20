// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/packages/<key> with two board processes on one database (#126).
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { editWindowMinutes, protectAdminPosts } from "@postmodem/modules";
import { afterAll, beforeAll, expect, it } from "vitest";
import { type AppContext, createContext, readConfig } from "#lib/server/bootstrap.ts";
import { switchExtension } from "#lib/server/extensions.ts";
import { actions, load } from "./+page.server.ts";

let dir: string;
let a: AppContext;
let b: AppContext;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "pm-package-settings-"));
  const replica = (name: string) => {
    const loaded = readConfig();
    loaded.config.dataDir = join(dir, name);
    loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
    loaded.config.profile = "essentials";
    return createContext({ loaded, migrate: true });
  };
  a = await replica("a");
  b = await replica("b");
});
afterAll(async () => {
  await a.db.close();
  await b.db.close();
  await rm(dir, { recursive: true, force: true });
});

const WINDOW = editWindowMinutes.key;
const PROTECT = protectAdminPosts.key;
const action = actions.default!;
// Only the fields the page reads.
const event = (ctx: AppContext, key: string, fields: Record<string, string>, held: string[]) => {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.set(name, value);
  const url = new URL(`http://board/admin/packages/${key}`);
  return {
    locals: { ctx, user: { id: 1 }, perms: { can: (c: string) => held.includes(c) } },
    url,
    params: { key },
    request: new Request(url, { method: "POST", body }),
  };
};
const ADMIN = ["admin.access", "admin.packages"];
const post = async (ctx: AppContext, key: string, fields: Record<string, string>, held = ADMIN) =>
  action(event(ctx, key, fields, held) as unknown as Parameters<typeof action>[0]);
const open = async (ctx: AppContext, key: string, held = ADMIN) =>
  (await load(event(ctx, key, {}, held) as unknown as Parameters<typeof load>[0])) as {
    fields: { key: string; value: unknown }[];
  };
const audit = async () => (await a.db.repos.audit.recent(20)).filter((e) => e.action === "settings.changed");

it("saves valid values with an audit entry, and another process shows them at once", async () => {
  expect(await post(a, "edit-policy", { [WINDOW]: "30", [PROTECT]: "on" })).toEqual({ saved: 1 });
  expect((await open(b, "edit-policy")).fields).toMatchObject([
    { key: WINDOW, type: "number", min: 0, max: 525_600, value: 30 },
    { key: PROTECT, type: "boolean", value: true },
  ]);
  expect(await audit()).toMatchObject([
    { actorId: 1, targetType: "package", targetId: "edit-policy", details: { keys: [WINDOW] } },
  ]);
  // Nothing changed: no entry.
  expect(await post(b, "edit-policy", { [WINDOW]: "30", [PROTECT]: "on" })).toEqual({ saved: 0 });
  expect(await audit()).toHaveLength(1);
});

it("refuses bad values and returns what was typed", async () => {
  for (const bad of ["", "-1", "1.5", "525601", "ten"])
    expect(await post(a, "edit-policy", { [WINDOW]: bad, [PROTECT]: "on" })).toMatchObject({
      status: 400,
      data: { errors: [WINDOW], typed: { [WINDOW]: bad } },
    });
  expect(a.settings.get(editWindowMinutes)).toBe(30);
});

it("changes only the package's own settings", async () => {
  expect(
    await post(a, "edit-policy", {
      [WINDOW]: "30",
      [PROTECT]: "on",
      "core.board.name": "x",
      "unread.days": "1",
    }),
  ).toEqual({ saved: 0 });
});

it("needs admin.access and admin.packages", async () => {
  for (const held of [["admin.access", "admin.config"], ["admin.packages"], []]) {
    await expect(open(a, "edit-policy", held)).rejects.toMatchObject({ status: 403 });
    await expect(post(a, "edit-policy", { [WINDOW]: "1" }, held)).rejects.toMatchObject({ status: 403 });
  }
});

it("has no page for a package that is off, unknown or without settings, and keeps the values", async () => {
  expect(await switchExtension(a, "edit-policy", false, 1)).toBe("ok");
  // Process b still has the old list in memory, and refuses too.
  for (const ctx of [a, b]) {
    await expect(open(ctx, "edit-policy")).rejects.toMatchObject({ status: 404 });
    await expect(post(ctx, "edit-policy", { [WINDOW]: "5" })).rejects.toMatchObject({ status: 404 });
  }
  for (const key of ["bogus", "quick-reply", "modern"])
    await expect(open(a, key)).rejects.toMatchObject({ status: 404 });
  expect(await switchExtension(a, "edit-policy", true, 1)).toBe("ok");
  expect((await open(b, "edit-policy")).fields[0]).toMatchObject({ value: 30 });
});
