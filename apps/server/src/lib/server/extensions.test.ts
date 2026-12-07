// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { enabledPackagesSetting } from "@postmodem/core";
import { expect, it } from "vitest";
import { createContext, readConfig } from "./bootstrap.ts";
import { availableThemes, switchExtension } from "./extensions.ts";

it("keeps theme switches independent of the profile and commits concurrent switches with their audit entries", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pm-extensions-"));
  const loaded = readConfig();
  loaded.config.dataDir = dir;
  loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
  loaded.config.profile = "essentials";
  const ctx = await createContext({ loaded, migrate: true });
  try {
    expect(ctx.settings.get(enabledPackagesSetting)).toBeNull();
    expect(ctx.packages.isEnabled("reports")).toBe(true);
    expect(await switchExtension(ctx, "classic", false, null)).toBe(false);
    await Promise.all([
      switchExtension(ctx, "modern", false, null),
      switchExtension(ctx, "terminal", false, null),
    ]);
    await ctx.settings.reload();
    expect(availableThemes(ctx)).toEqual(["classic"]);
    expect(ctx.settings.get(enabledPackagesSetting)).toBeNull();
    expect(await switchExtension(ctx, "reports", false, null)).toBe(true);
    expect(ctx.packages.isEnabled("reports")).toBe(false);
    expect(ctx.settings.get(enabledPackagesSetting)).not.toBeNull();
    expect((await ctx.db.repos.audit.recent(10)).map(({ action, targetId }) => [action, targetId])).toEqual(
      expect.arrayContaining([
        ["extension.disabled", "modern"],
        ["extension.disabled", "terminal"],
        ["extension.disabled", "reports"],
      ]),
    );
  } finally {
    await ctx.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
