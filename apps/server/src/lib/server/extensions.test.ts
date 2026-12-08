// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  enabledExtensionsSetting,
  enabledPackagesSetting,
  followsProfile,
  missingExtensionsSetting,
} from "@postmodem/core";
import { modern } from "@postmodem/ui";
import { zipSync } from "fflate";
import { expect, it } from "vitest";
import { type AppContext, createContext, readConfig } from "./bootstrap.ts";
import { bundledThemes } from "./bundled-themes/index.ts";
import {
  availableThemes,
  listExtensions,
  reconcileMissingThemes,
  switchExtension,
  themeStylesheet,
} from "./extensions.ts";
import { checkThemeCss } from "./theme-bundles.ts";

const themeIds = (ctx: AppContext) => availableThemes(ctx).map(({ id }) => id);

async function withBoard(fn: (ctx: AppContext, dir: string) => Promise<void>, version?: string) {
  const dir = await mkdtemp(join(tmpdir(), "pm-extensions-"));
  const loaded = readConfig();
  loaded.config.dataDir = dir;
  loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
  loaded.config.profile = "essentials";
  if (version) loaded.config.version = version;
  const ctx = await createContext({ loaded, migrate: true });
  try {
    await fn(ctx, dir);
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

it("ships every bundled theme off, valid, and in the same list once enabled", () =>
  withBoard(async (ctx) => {
    const shipped = listExtensions(ctx).filter(({ source }) => source === "bundled");
    expect(shipped.map(({ key }) => key).sort()).toEqual(
      bundledThemes.map(({ manifest }) => manifest.id).sort(),
    );
    expect(shipped.every(({ on, problem }) => !on && !problem)).toBe(true);
    expect(await switchExtension(ctx, "summit", true, null)).toBe("ok");
    expect(ctx.settings.get(enabledExtensionsSetting)).toContain("theme:summit");
    const summit = availableThemes(ctx).find(({ id }) => id === "summit")!;
    expect(themeStylesheet(summit).css).toContain("tr.pm-unread");
    expect(themeStylesheet(summit)).toBe(themeStylesheet(summit));
  }));

it("loads bundles from disk only on a scan, checks them, and asks for a fresh enable after removal", () =>
  withBoard(async (ctx, dir) => {
    const folder = join(dir, "extensions");
    const file = join(folder, "local-theme.pmext");
    const { id: _id, name: _name, ...tokens } = modern;
    const manifest = {
      format: 1,
      id: "local-theme",
      kind: "theme",
      tier: 1,
      name: "Local theme",
      engine: "^1.0.0",
      version: "1.0.0",
    };
    const bundle = ({ meta = {}, data = tokens as unknown, css = "" } = {}) => ({
      "postmodem.extension.json": Buffer.from(JSON.stringify({ ...manifest, ...meta })),
      "tokens.json": Buffer.from(JSON.stringify(data)),
      ...(css ? { "theme.css": Buffer.from(css) } : {}),
    });
    const install = async (files: Record<string, Uint8Array>) => {
      await writeFile(file, zipSync(files));
      ctx.extensions.scan();
    };
    const entry = () => listExtensions(ctx).find(({ key }) => key === "local-theme");
    await mkdir(folder);

    // Requests never read the disk: a bundle appears with the next scan.
    await writeFile(file, zipSync(bundle()));
    expect(entry()).toBeUndefined();
    ctx.extensions.scan();
    expect(entry()).toMatchObject({ source: "disk", on: false, problem: null });

    await install(bundle({ meta: { engine: ">=2.0.0" } }));
    expect(entry()?.problem).toEqual({ code: "engine", detail: ">=2.0.0" });
    expect(await switchExtension(ctx, "local-theme", true, null)).toBe("unavailable");
    await install(bundle({ meta: { kind: "package" } }));
    expect(entry()?.problem).toEqual({ code: "kind", detail: "package" });
    await install(bundle({ meta: { signature: "x" } }));
    expect(entry()?.problem?.code).toBe("manifest");
    await install({ ...bundle(), "tokens.json": Buffer.from("{") });
    expect(entry()?.problem).toEqual({ code: "malformed", detail: "tokens.json" });
    await install({ ...bundle(), "extra.js": Buffer.from("") });
    expect(entry()?.problem).toEqual({ code: "unreadable", detail: "extra.js" });
    await install(bundle({ data: { ...tokens, light: { ...tokens.light, text: tokens.light.bg } } }));
    expect(entry()?.problem?.code).toBe("contrast");
    await install(bundle({ css: "body { background: url(https://example.com/x) }" }));
    expect(entry()?.problem).toEqual({ code: "css", detail: "url(" });

    await install(bundle({ css: ".site-header { letter-spacing: 0.1em; }" }));
    expect(entry()).toMatchObject({ on: false, problem: null });
    expect(await switchExtension(ctx, "local-theme", true, null)).toBe("ok");
    const theme = availableThemes(ctx).find(({ id }) => id === "local-theme")!;
    expect(themeStylesheet(theme).css).toContain("letter-spacing: 0.1em");

    // Replacing the files keeps the theme on.
    await install(bundle({ meta: { name: "Replacement" } }));
    expect(entry()).toMatchObject({ on: true, name: "Replacement" });

    // Removing them makes it missing; putting them back needs an admin again.
    await rm(file);
    ctx.extensions.scan();
    await reconcileMissingThemes(ctx);
    expect(entry()).toMatchObject({ missing: true, on: false });
    expect(ctx.settings.get(missingExtensionsSetting)).toEqual(["theme:local-theme"]);
    expect(await switchExtension(ctx, "local-theme", true, null)).toBe("unavailable");
    const unpacked = join(folder, "local-theme");
    await mkdir(unpacked);
    for (const [name, contents] of Object.entries(bundle())) await writeFile(join(unpacked, name), contents);
    ctx.extensions.scan();
    expect(entry()).toMatchObject({ missing: false, on: false, problem: null });
    expect(await switchExtension(ctx, "local-theme", true, null)).toBe("ok");
    expect(ctx.settings.get(missingExtensionsSetting)).toEqual([]);

    // A directory and an archive with one ID.
    await install(bundle());
    expect(entry()?.problem).toEqual({ code: "duplicate", detail: "" });
  }, "1.1.0"));

it("keeps bundle CSS from loading anything from elsewhere", () => {
  expect(checkThemeCss("a { color: red; } /* url( in a comment */")).toBeTruthy();
  for (const css of [
    "@import 'x.css';",
    "a { background: URL(x) }",
    "a { background: image-set('x' 1x) }",
    "a { width: expression(1) }",
    "a { background: u\\72l(x) }",
    "a { content: '</style>' }",
    `a { color: red; }${" ".repeat(64 * 1024)}`,
  ])
    expect(() => checkThemeCss(css)).toThrow();
});
