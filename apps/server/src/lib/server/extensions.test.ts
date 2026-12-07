// SPDX-License-Identifier: AGPL-3.0-or-later
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { enabledExtensionsSetting, enabledPackagesSetting, followsProfile } from "@postmodem/core";
import { modern } from "@postmodem/ui";
import { zipSync } from "fflate";
import { expect, it } from "vitest";
import { type AppContext, createContext, readConfig } from "./bootstrap.ts";
import { availableThemes, listExtensions, reconcileMissingThemes, switchExtension } from "./extensions.ts";

const themeIds = (ctx: AppContext) => availableThemes(ctx).map(({ id }) => id);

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
    expect(themeIds(ctx)).toEqual(["classic", "modern", "terminal"]);
    expect(await switchExtension(ctx, "classic", false, null)).toBe("locked");
    expect(await switchExtension(ctx, "bogus", true, null)).toBe("unknown");
    await Promise.all([
      switchExtension(ctx, "modern", false, null),
      switchExtension(ctx, "terminal", false, null),
    ]);
    await ctx.settings.reload();
    expect(themeIds(ctx)).toEqual(["classic"]);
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
    expect(themeIds(ctx)).toEqual(["classic", "modern", "terminal"]);
    expect(await switchExtension(ctx, "modern", false, null)).toBe("ok");
    expect(ctx.settings.get(enabledPackagesSetting)).toBeNull();
    expect(ctx.settings.get(enabledExtensionsSetting)).toEqual([
      "package:reports",
      "theme:classic",
      "theme:terminal",
    ]);
    expect(ctx.packages.enabled()).toEqual(["reports"]);
  }));

it("validates signed themes, keeps a replacement enabled, and requires reactivation after removal", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pm-theme-bundle-"));
  const loaded = readConfig();
  loaded.config.dataDir = dir;
  loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
  loaded.config.version = "1.1.0";
  const ctx = await createContext({ loaded, migrate: true });
  const extensionDir = join(dir, "extensions");
  const file = join(extensionDir, "local-theme.pmext");
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const { id: _id, name: _name, ...themeTokens } = modern;
  const install = async ({
    name = "Local theme",
    engine = "^1.0.0",
    badContrast = false,
    tamper = false,
    directory = false,
  } = {}) => {
    const metadata = Buffer.from(
      JSON.stringify({
        format: 1,
        id: "local-theme",
        kind: "theme",
        tier: 1,
        name,
        engine,
        version: "1.0.0",
      }),
    );
    const data = Buffer.from(
      JSON.stringify(
        badContrast
          ? { ...themeTokens, light: { ...themeTokens.light, text: themeTokens.light.bg } }
          : themeTokens,
      ),
    );
    const hash = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest();
    const signature = sign(
      null,
      Buffer.concat([Buffer.from("postmodem-theme-v1\0"), hash(metadata), hash(data)]),
      privateKey,
    );
    const files = {
      "postmodem.extension.json": metadata,
      "tokens.json": tamper ? Buffer.concat([data, Buffer.from(" ")]) : data,
      "signature.json": Buffer.from(JSON.stringify({ key: "test", signature: signature.toString("base64") })),
    };
    if (directory) {
      const unpacked = join(extensionDir, "local-theme");
      await mkdir(unpacked, { recursive: true });
      for (const [name, contents] of Object.entries(files)) await writeFile(join(unpacked, name), contents);
    } else await writeFile(file, zipSync(files));
  };
  const entry = () => listExtensions(ctx).find(({ key }) => key === "local-theme");
  try {
    await mkdir(extensionDir);
    await mkdir(join(dir, "theme-keys"));
    await writeFile(join(dir, "theme-keys", "test.pem"), publicKey.export({ type: "spki", format: "pem" }));
    await install({ tamper: true });
    expect(entry()?.problem).toContain("signature verification failed");
    expect(await switchExtension(ctx, "local-theme", true, null)).toBe("unavailable");
    await install({ engine: ">=2.0.0" });
    expect(entry()?.problem).toContain("requires Postmodem");
    await install({ badContrast: true });
    expect(entry()?.problem).toContain("light text/bg");
    await install();
    expect(entry()).toMatchObject({ on: false, problem: null });
    expect(await switchExtension(ctx, "local-theme", true, null)).toBe("ok");
    await install({ name: "Replacement" });
    expect(entry()).toMatchObject({ on: true, name: "Replacement" });
    await rm(file);
    await reconcileMissingThemes(ctx);
    expect(entry()).toMatchObject({ missing: true, on: false });
    await install({ directory: true });
    expect(entry()).toMatchObject({ missing: false, on: false });
    expect(await switchExtension(ctx, "local-theme", true, null)).toBe("ok");
    await install();
    expect(entry()?.problem).toContain("duplicate");
  } finally {
    await ctx.db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
