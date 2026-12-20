// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type CensorWord, censorWords, coreSettings, Settings } from "@postmodem/core";
import { expect, it } from "vitest";
import { createContext, readConfig } from "./bootstrap.ts";
import { changeCensor } from "./censor.ts";

const add = (word: string) => (words: readonly CensorWord[]) => ({
  words: [...words, { word, replacement: "x" }],
  audit: { action: "censor.created", word },
});

it("changes the list as stored, with an audit entry, and uses it at once", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pm-censor-"));
  const loaded = readConfig();
  loaded.config.dataDir = dir;
  loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
  const ctx = await createContext({ loaded, migrate: true });
  try {
    const locals = { ctx, user: null } as unknown as App.Locals;
    expect(ctx.censor.version()).toBe("");
    expect(ctx.censor.text("one two")).toBe("one two");

    // Another replica adds a word; this process hasn't re-read settings yet.
    const other = new Settings(coreSettings(), ctx.db.settingsStore());
    await other.init();
    await other.set(censorWords, [{ word: "one", replacement: "x" }]);

    expect(await changeCensor(locals, add("two"))).toBeNull();
    expect(ctx.censor.text("one two")).toBe("x x");
    const [entry] = await ctx.db.repos.audit.recent(1);
    expect(entry).toMatchObject({ action: "censor.created", targetType: "censor", targetId: "two" });

    // The same words after a refresh are the same version: cached posts stay valid.
    const version = ctx.censor.version();
    expect(version).not.toBe("");
    await ctx.settings.reload();
    expect(ctx.censor.version()).toBe(version);

    expect(await changeCensor(locals, () => ({ error: "missing", status: 404 }))).toMatchObject({
      error: "missing",
    });
    expect(await changeCensor(locals, () => ({ unchanged: true }))).toBeNull();
    expect(await ctx.db.repos.audit.recent(5)).toHaveLength(1);
  } finally {
    await ctx.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
