// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  enabledExtensionsSetting,
  enabledPackagesSetting,
  followsProfile,
  type Logger,
} from "@postmodem/core";
import { modern } from "@postmodem/ui";
import { zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { type AppContext, createContext, readConfig } from "./bootstrap.ts";
import { bundledThemes } from "./bundled-themes/index.ts";
import { bundleDigest, MANIFEST_SCHEMA } from "./extension-files.ts";
import { createExtensions } from "./extension-registry.ts";
import { availableThemes, listExtensions, switchExtension, themeStylesheet } from "./extensions.ts";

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
    const { css } = themeStylesheet(summit);
    expect(css.startsWith("@layer core, theme;\n")).toBe(true);
    expect(css).toContain("@layer theme.summit{tr.pm-unread");
    expect(themeStylesheet(summit)).toBe(themeStylesheet(summit));
    // Cached until something it depends on changes.
    expect(availableThemes(ctx)).toBe(availableThemes(ctx));
  }));

it("lists a shipped bundle that fails its checks instead of refusing to start", () => {
  const warnings: unknown[] = [];
  const log = { warn: (...args: unknown[]) => warnings.push(args) } as unknown as Logger;
  const [summit] = bundledThemes.filter(({ manifest }) => manifest.id === "summit");
  const broken = { ...summit!, manifest: { ...summit!.manifest, engine: ">=99.0.0" } };
  const { shipped } = createExtensions({ dataDir: tmpdir(), log, shipped: [broken] });
  expect(shipped).toEqual([
    expect.objectContaining({ id: "summit", value: null, problem: { code: "engine", detail: ">=99.0.0" } }),
  ]);
  expect(warnings).toHaveLength(1);
});

it("lists an incompatible shipped bundle with its name and version", () =>
  withBoard(async (ctx) => {
    Object.assign(ctx, {
      extensions: createExtensions({ dataDir: tmpdir(), log: ctx.log, apiVersion: "2.0.0" }),
    });
    expect(listExtensions(ctx).find(({ key }) => key === "summit")).toMatchObject({
      name: "Summit",
      version: "1.0.0",
      on: false,
      problem: { code: "engine", detail: "^1.0.0" },
    });
  }));

it("doesn't check engine ranges against the board's own version", () =>
  withBoard(async (ctx) => {
    const shipped = listExtensions(ctx).filter(({ source }) => source === "bundled");
    expect(shipped.filter(({ problem }) => problem)).toEqual([]);
  }, "7.3.0"));

describe("bundles from the data volume", () => {
  const { id: _id, name: _name, ...tokens } = modern;
  const manifest = {
    $schema: MANIFEST_SCHEMA,
    id: "local-theme",
    kind: "theme",
    tier: 1,
    mode: "declarative",
    version: "1.0.0",
    engine: "^1.0.0",
    name: { en: "Local theme", pl: "Motyw lokalny" },
  };
  const bundle = ({ meta = {}, data = tokens as unknown, css = "" } = {}) => ({
    "postmodem.extension.json": Buffer.from(JSON.stringify({ ...manifest, ...meta })),
    "tokens.json": Buffer.from(JSON.stringify(data)),
    ...(css ? { "theme.css": Buffer.from(css) } : {}),
  });
  const entry = (ctx: AppContext, key = "local-theme") =>
    listExtensions(ctx, "pl").find((candidate) => candidate.key === key && candidate.kind === "theme");
  const setup = async (ctx: AppContext, dir: string) => {
    const folder = join(dir, "extensions");
    const file = join(folder, "local-theme.pmext");
    await mkdir(folder, { recursive: true });
    const install = async (files: Record<string, Uint8Array>) => {
      await writeFile(file, zipSync(files));
      ctx.extensions.scan();
    };
    return { folder, file, install };
  };

  it("are read on a scan only and listed with the reason when a check fails", () =>
    withBoard(async (ctx, dir) => {
      const { file, install } = await setup(ctx, dir);
      // Requests never read the disk: a bundle appears with the next scan.
      await writeFile(file, zipSync(bundle()));
      expect(entry(ctx)).toBeUndefined();
      ctx.extensions.scan();
      expect(entry(ctx)).toMatchObject({ source: "disk", on: false, enabled: false, problem: null });
      expect(entry(ctx)?.name).toBe("Motyw lokalny");

      for (const [files, problem] of [
        [bundle({ meta: { engine: ">=2.0.0" } }), { code: "engine", detail: ">=2.0.0" }],
        [bundle({ meta: { kind: "package" } }), { code: "kind", detail: "package" }],
        [bundle({ meta: { mode: "inline" } }), { code: "manifest", detail: "mode" }],
        [bundle({ meta: { signature: "x" } }), { code: "manifest", detail: "signature" }],
        [
          { ...bundle(), "tokens.json": Buffer.from("{") },
          { code: "malformed", detail: "tokens.json" },
        ],
        [
          { ...bundle(), "extra.js": Buffer.from("") },
          { code: "unreadable", detail: "extra.js" },
        ],
        [
          bundle({
            data: {
              ...tokens,
              listing: { gap: "0", shadow: "url(//x.example/a)", background: "transparent" },
            },
          }),
          { code: "tokens", detail: "listing.shadow" },
        ],
        [
          bundle({ css: "body { background: url(https://example.com/x) }" }),
          { code: "css", detail: "url()" },
        ],
      ] as const) {
        await install(files);
        expect(entry(ctx)?.problem).toEqual(problem);
        // Once the manifest is read, the name and version stay, whatever else fails (ADR 0031).
        if (problem.code === "engine")
          expect(entry(ctx)).toMatchObject({ name: "Motyw lokalny", version: "1.0.0" });
        expect(await switchExtension(ctx, "local-theme", true, null)).toBe("unavailable");
      }
      await install(bundle({ data: { ...tokens, light: { ...tokens.light, text: tokens.light.bg } } }));
      expect(entry(ctx)?.problem?.code).toBe("contrast");

      // A directory and an archive with one ID.
      await mkdir(join(dir, "extensions", "local-theme"));
      ctx.extensions.scan();
      expect(entry(ctx)?.problem).toEqual({ code: "duplicate", detail: "" });

      // An ID another extension has is listed with the reason, beside the one that has it.
      await writeFile(join(dir, "extensions", "modern.pmext"), zipSync(bundle({ meta: { id: "modern" } })));
      ctx.extensions.scan();
      const moderns = listExtensions(ctx).filter(({ key, kind }) => key === "modern" && kind === "theme");
      expect(moderns.map(({ source, problem }) => [source, problem?.code ?? null])).toEqual([
        ["built-in", null],
        ["disk", "reserved"],
      ]);
    }));

  it("are enabled for the files the admin saw, on every replica, and never switched off by one replica's disk", () =>
    withBoard(async (ctx, dir) => {
      const { file, folder, install } = await setup(ctx, dir);
      const first = bundle({ css: ".site-header { letter-spacing: 0.1em; }" });
      await install(first);
      expect(await switchExtension(ctx, "local-theme", true, null)).toBe("ok");
      const digest = bundleDigest(first);
      expect(ctx.settings.get(enabledExtensionsSetting)).toContain(`theme:local-theme@${digest}`);
      expect((await ctx.db.repos.audit.recent(1))[0]).toMatchObject({
        action: "extension.enabled",
        details: { kind: "theme", digest },
      });
      const theme = availableThemes(ctx).find(({ id }) => id === "local-theme")!;
      expect(themeStylesheet(theme).css).toContain("@layer theme.local-theme{.site-header{letter-spacing:");

      // Changed files wait for an admin: still enabled, but not served until enabled again.
      await install(bundle({ meta: { version: "1.0.1" } }));
      expect(entry(ctx)).toMatchObject({ enabled: true, on: false, changed: true, problem: null });
      expect(availableThemes(ctx).some(({ id }) => id === "local-theme")).toBe(false);
      expect(await switchExtension(ctx, "local-theme", true, null)).toBe("ok");
      expect(entry(ctx)).toMatchObject({ on: true, changed: false, version: "1.0.1" });
      const list = ctx.settings.get(enabledExtensionsSetting);

      // Files gone from this replica change nothing for the board: it is shown as missing here,
      // and the same files coming back are on again.
      await rm(file);
      ctx.extensions.scan();
      expect(ctx.settings.get(enabledExtensionsSetting)).toBe(list);
      expect(entry(ctx)).toMatchObject({ enabled: true, on: false, missing: true });
      expect(await switchExtension(ctx, "local-theme", true, null)).toBe("unavailable");
      await rm(folder, { recursive: true });
      ctx.extensions.scan();
      expect(entry(ctx)).toMatchObject({ enabled: true, missing: true });
      await setup(ctx, dir);
      await install(bundle({ meta: { version: "1.0.1" } }));
      expect(entry(ctx)).toMatchObject({ on: true, missing: false });

      // A missing one can still be switched off.
      await rm(file);
      ctx.extensions.scan();
      expect(await switchExtension(ctx, "local-theme", false, null)).toBe("ok");
      expect(
        ctx.settings.get(enabledExtensionsSetting)!.some((id) => id.startsWith("theme:local-theme")),
      ).toBe(false);
      expect(entry(ctx)).toBeUndefined();
    }));

  it("show an enabled bundle that stops passing its checks as enabled, with a way to switch it off", () =>
    withBoard(async (ctx, dir) => {
      const { install } = await setup(ctx, dir);
      await install(bundle());
      expect(await switchExtension(ctx, "local-theme", true, null)).toBe("ok");
      // The same files, read by a board whose extension API the engine range no longer allows.
      Object.assign(ctx, {
        extensions: createExtensions({ dataDir: dir, log: ctx.log, apiVersion: "2.0.0" }),
      });
      expect(entry(ctx)).toMatchObject({
        enabled: true,
        on: false,
        changed: false,
        name: "Motyw lokalny",
        version: "1.0.0",
        problem: { code: "engine" },
      });
      expect(availableThemes(ctx).some(({ id }) => id === "local-theme")).toBe(false);
      expect(await switchExtension(ctx, "local-theme", true, null)).toBe("unavailable");
      expect(await switchExtension(ctx, "local-theme", false, null)).toBe("ok");
      expect(entry(ctx)).toMatchObject({ enabled: false, on: false });
    }));
});
