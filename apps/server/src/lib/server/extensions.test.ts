// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { enabledExtensionsSetting, enabledPackagesSetting, followsProfile } from "@postmodem/core";
import { expect, it } from "vitest";
import { type AppContext, createContext, readConfig } from "./bootstrap.ts";
import { availableThemes, switchExtension } from "./extensions.ts";

async function withBoard(fn: (ctx: AppContext) => Promise<void>) {
  const dir = await mkdtemp(join(tmpdir(), "pm-extensions-"));
  const loaded = readConfig();
  loaded.config.dataDir = dir;
  loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
  loaded.config.profile = "essentials";
  const ctx = await createContext({ loaded, migrate: true });
  try {
    await fn(ctx);
  } finally {
    await ctx.db.close();
    await rm(dir, { recursive: true, force: true });
  }
}

it("keeps every kind in one list and commits concurrent switches with their audit entries", () =>
  withBoard(async (ctx) => {
    expect(followsProfile(ctx.settings)).toBe(true);
    expect(ctx.packages.isEnabled("reports")).toBe(true);
    expect(availableThemes(ctx)).toEqual(["classic", "modern", "terminal"]);
    expect(await switchExtension(ctx, "classic", false, null)).toBe("locked");
    expect(await switchExtension(ctx, "bogus", true, null)).toBe("unknown");
    await Promise.all([
      switchExtension(ctx, "modern", false, null),
      switchExtension(ctx, "terminal", false, null),
    ]);
    await ctx.settings.reload();
    expect(availableThemes(ctx)).toEqual(["classic"]);
    // The first switch writes the whole list; the profile's packages stay on.
    expect(followsProfile(ctx.settings)).toBe(false);
    expect(ctx.packages.isEnabled("reports")).toBe(true);
    expect(await switchExtension(ctx, "reports", false, null)).toBe("ok");
    expect(ctx.packages.isEnabled("reports")).toBe(false);
    const list = ctx.settings.get(enabledExtensionsSetting)!;
    expect(list).not.toContain("package:reports");
    expect(list).not.toContain("theme:modern");
    expect((await ctx.db.repos.audit.recent(10)).map(({ action, targetId }) => [action, targetId])).toEqual(
      expect.arrayContaining([
        ["extension.disabled", "modern"],
        ["extension.disabled", "terminal"],
        ["extension.disabled", "reports"],
      ]),
    );
  }));

it("moves a package list set before #186 into the extension list on the first switch", () =>
  withBoard(async (ctx) => {
    await ctx.settings.set(enabledPackagesSetting, ["reports"]);
    expect(followsProfile(ctx.settings)).toBe(false);
    expect(ctx.packages.enabled()).toEqual(["reports"]);
    expect(availableThemes(ctx)).toEqual(["classic", "modern", "terminal"]);
    expect(await switchExtension(ctx, "modern", false, null)).toBe("ok");
    expect(ctx.settings.get(enabledPackagesSetting)).toBeNull();
    expect(ctx.settings.get(enabledExtensionsSetting)).toEqual([
      "package:reports",
      "theme:classic",
      "theme:terminal",
    ]);
    expect(ctx.packages.enabled()).toEqual(["reports"]);
  }));
