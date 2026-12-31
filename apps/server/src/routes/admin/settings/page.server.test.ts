// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/settings with two board processes on one database, as the stack board runs them.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { minimumAge, signatureMaxLength } from "@postmodem/core";
import { expect, it } from "vitest";
import { type AppContext, createContext, readConfig } from "#lib/server/bootstrap.ts";
import { actions } from "./+page.server.ts";

/** The form as the page sends it, with every field at the value `ctx` holds, plus `changes`. */
function formFrom(ctx: AppContext, changes: Record<string, string>) {
  const form = new FormData();
  for (const [key, value] of ctx.settings.entries()) {
    if (value === true) form.set(key, "on");
    else if (Array.isArray(value)) form.set(key, value.join("\n"));
    else if (value !== false && value !== null && typeof value !== "object") form.set(key, String(value));
  }
  for (const [key, value] of Object.entries(changes)) form.set(key, value);
  return form;
}

const action = actions.default!;
const save = (ctx: AppContext, changes: Record<string, string>) =>
  action({
    locals: { ctx, user: { id: 1 }, perms: { can: () => true } },
    url: new URL("http://board/admin/settings"),
    request: new Request("http://board/admin/settings", { method: "POST", body: formFrom(ctx, changes) }),
  } as unknown as Parameters<typeof action>[0]); // only the fields the action reads

it("saves the minimum age as a number, and only an age the form offers (#192)", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pm-admin-age-"));
  const loaded = readConfig();
  loaded.config.dataDir = dir;
  loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
  const ctx = await createContext({ loaded, migrate: true });
  try {
    const key = minimumAge.key;
    expect(await save(ctx, { [key]: "16" })).toEqual({ saved: 1 });
    expect(ctx.settings.get(minimumAge)).toBe(16);
    expect(await save(ctx, { [key]: "16" })).toEqual({ saved: 0 });
    for (const bad of ["", "15", "21", "-13", "sixteen"])
      expect(await save(ctx, { [key]: bad })).toMatchObject({
        status: 400,
        data: { errors: { [key]: "invalid" } },
      });
    expect(ctx.settings.get(minimumAge)).toBe(16);
    expect(await save(ctx, { [key]: "0" })).toEqual({ saved: 1 });
    expect(ctx.settings.get(minimumAge)).toBe(0);
  } finally {
    await ctx.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});

it("writes a value that only another replica has seen change", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pm-admin-settings-"));
  const replica = async () => {
    const loaded = readConfig();
    loaded.config.dataDir = dir;
    loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
    return createContext({ loaded, migrate: true });
  };
  const a = await replica();
  const b = await replica();
  try {
    const key = signatureMaxLength.key;
    expect(await save(a, { [key]: "1234" })).toEqual({ saved: 1 });
    // B hasn't refreshed: its copy still says 1000, the database says 1234.
    expect(b.settings.get(signatureMaxLength)).toBe(1000);
    expect(await save(b, { [key]: "1000" })).toEqual({ saved: 1 });
    await a.settings.reload();
    expect(a.settings.get(signatureMaxLength)).toBe(1000);
    // Sending the stored value again changes nothing.
    expect(await save(a, { [key]: "1000" })).toEqual({ saved: 0 });
  } finally {
    await a.db.close();
    await b.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
