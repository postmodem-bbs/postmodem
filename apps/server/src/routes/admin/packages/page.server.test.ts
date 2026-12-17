// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/packages with two board processes on one database and a data folder each (CONTAINERS
// §4.3): Enable approves the files the page listed, whichever process answers (ADR 0028).
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { enabledExtensionsSetting } from "@postmodem/core";
import { modern } from "@postmodem/ui";
import { zipSync } from "fflate";
import { expect, it } from "vitest";
import { type AppContext, createContext, readConfig } from "#lib/server/bootstrap.ts";
import { MANIFEST, MANIFEST_SCHEMA } from "#lib/server/extension-files.ts";
import { listExtensions } from "#lib/server/extensions.ts";
import { actions } from "./+page.server.ts";

const { id: _id, name: _name, ...tokens } = modern;
const bundle = (version: string) =>
  zipSync({
    [MANIFEST]: Buffer.from(
      JSON.stringify({
        $schema: MANIFEST_SCHEMA,
        id: "local-theme",
        kind: "theme",
        tier: 1,
        mode: "declarative",
        version,
        engine: "^1.0.0",
        name: { en: "Local theme" },
      }),
    ),
    "tokens.json": Buffer.from(JSON.stringify(tokens)),
  });

const action = actions.default!;
const post = (ctx: AppContext, fields: Record<string, string>) => {
  const body = new FormData();
  for (const [key, value] of Object.entries(fields)) body.set(key, value);
  return action({
    locals: { ctx, user: { id: 1 }, perms: { can: () => true }, prefs: { get: () => "board" } },
    url: new URL("http://board/admin/packages"),
    request: new Request("http://board/admin/packages", { method: "POST", body }),
  } as unknown as Parameters<typeof action>[0]); // only the fields the action reads
};

it("enables only the files the page listed", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pm-admin-packages-"));
  const replica = async (name: string, version: string) => {
    const loaded = readConfig();
    loaded.config.dataDir = join(dir, name);
    loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
    await mkdir(join(dir, name, "extensions"), { recursive: true });
    await writeFile(join(dir, name, "extensions", "local-theme.pmext"), bundle(version));
    return createContext({ loaded, migrate: true });
  };
  const listed = (ctx: AppContext) => listExtensions(ctx).find(({ key }) => key === "local-theme")!;
  const enabled = async (ctx: AppContext) => {
    await ctx.settings.reload();
    return (ctx.settings.get(enabledExtensionsSetting) ?? []).filter((id) => id.includes("local-theme"));
  };
  const a = await replica("a", "1.0.0");
  const b = await replica("b", "1.0.1");
  try {
    const enable = { id: "local-theme", switch: "enable" };
    const seen = listed(a).digest!;
    const refused = { status: 409, data: { error: "changed" } };

    // The page came from A, the form reaches B, which has other files.
    expect(await post(b, { ...enable, digest: seen })).toMatchObject(refused);
    // The files changed on A after the page loaded.
    await writeFile(join(dir, "a", "extensions", "local-theme.pmext"), bundle("1.0.2"));
    a.extensions.scan();
    expect(await post(a, { ...enable, digest: seen })).toMatchObject(refused);
    // A form without the digest approves nothing either.
    expect(await post(a, enable)).toMatchObject(refused);
    expect(await enabled(a)).toEqual([]);
    expect(await a.db.repos.audit.recent(10)).toEqual([]);

    // The page as it is now shows the new files, and enabling those works.
    const current = listed(a).digest!;
    expect(await post(a, { ...enable, digest: current })).toEqual({ saved: true });
    expect(await enabled(a)).toEqual([`theme:local-theme@${current}`]);

    // Disable works whatever files the page showed; built-in themes have no digest to post.
    expect(await post(a, { id: "local-theme", switch: "disable", digest: seen })).toEqual({ saved: true });
    expect(await enabled(a)).toEqual([]);
    expect(await post(a, { id: "modern", switch: "disable" })).toEqual({ saved: true });
    expect(await post(a, { id: "modern", switch: "enable" })).toEqual({ saved: true });
    expect(await post(a, { id: "bogus", switch: "enable" })).toMatchObject({
      status: 400,
      data: { error: "failed" },
    });
  } finally {
    await a.db.close();
    await b.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
