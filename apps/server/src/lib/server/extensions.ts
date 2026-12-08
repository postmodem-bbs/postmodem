// SPDX-License-Identifier: AGPL-3.0-or-later
// The board's extension list (ADR 0026): built-in packages and themes, shipped theme bundles and
// bundles on disk, as the admin panel and the CLI show them, and the switch that enables one.
// Everything here reads the registry in memory (extension-registry.ts), never the disk. Whether
// each extension is on is the board's one enabled list (`core.extensions.enabled`).
import { createHash } from "node:crypto";
import {
  coreSettings,
  defaultTheme,
  enabledExtensions,
  enabledExtensionsSetting,
  enabledPackagesSetting,
  extensionId,
  type Id,
  missingExtensionsSetting,
  Settings,
} from "@postmodem/core";
import { themeCss } from "@postmodem/ui";
import type { AppContext } from "./bootstrap.ts";
import type { Problem } from "./extension-files.ts";
import { builtInThemes } from "./extension-registry.ts";
import type { BundleTheme } from "./theme-bundles.ts";

type ThemeEntry = {
  id: string;
  theme: BundleTheme | null;
  version: string;
  problem: Problem | null;
  source: "built-in" | "bundled" | "disk";
  on: boolean;
  missing: boolean;
};

function installedThemes(ctx: AppContext): ThemeEntry[] {
  const enabled = enabledExtensions(ctx.settings, ctx.config.profile);
  const isOn = (id: string) => enabled.has(extensionId("theme", id));
  const builtIn = builtInThemes.map((theme) => ({
    id: theme.id,
    theme,
    version: ctx.config.version,
    problem: null,
    source: "built-in" as const,
    on: theme.id === "classic" || isOn(theme.id),
    missing: false,
  }));
  const shipped = ctx.extensions.shipped.map((theme) => ({
    id: theme.id,
    theme,
    version: theme.version,
    problem: null,
    source: "bundled" as const,
    on: isOn(theme.id),
    missing: false,
  }));
  const reserved = new Set([
    "board",
    ...builtIn.map(({ id }) => id),
    ...shipped.map(({ id }) => id),
    ...ctx.packages.installed.map(({ key }) => key),
  ]);
  const disk = ctx.extensions.disk();
  const external = (disk ?? [])
    .filter(({ id }) => !reserved.has(id))
    .map(({ id, value, manifest, problem }) => ({
      id,
      theme: value,
      version: manifest?.version ?? "",
      problem,
      source: "disk" as const,
      on: !!value && isOn(id),
      missing: false,
    }));
  const present = new Set([...reserved, ...external.map(({ id }) => id)]);
  const listed = [...enabled, ...ctx.settings.get(missingExtensionsSetting)].flatMap((id) =>
    id.startsWith("theme:") ? [id.slice("theme:".length)] : [],
  );
  const missing = (disk ? [...new Set(listed)] : [])
    .filter((id) => !present.has(id))
    .map((id) => ({
      id,
      theme: null,
      version: "",
      problem: null,
      source: "disk" as const,
      on: false,
      missing: true,
    }));
  return [...builtIn, ...shipped, ...external, ...missing];
}

/** Moves enabled themes whose files left the extensions folder to the missing list. */
export function reconcileMissingThemes(ctx: AppContext) {
  return ctx.extensions.reconcile(ctx.db, ctx.settings, ctx.config.profile);
}

export function availableThemes(ctx: AppContext) {
  return installedThemes(ctx).flatMap(({ theme, on }) => (theme && on ? [theme] : []));
}

export function resolveTheme(ctx: AppContext, preference: string) {
  const selected = preference === "board" ? ctx.settings.get(defaultTheme) : preference;
  return availableThemes(ctx).some(({ id }) => id === selected) ? selected : "classic";
}

const stylesheets = new WeakMap<BundleTheme, { css: string; etag: string }>();

/** A theme's stylesheet and its ETag, built once per loaded theme. */
export function themeStylesheet(theme: BundleTheme) {
  let sheet = stylesheets.get(theme);
  if (!sheet) {
    const css = theme.css ? `${themeCss(theme)}\n${theme.css}` : themeCss(theme);
    sheet = { css, etag: `"${createHash("sha256").update(css).digest("base64url").slice(0, 22)}"` };
    stylesheets.set(theme, sheet);
  }
  return sheet;
}

export function listExtensions(ctx: AppContext) {
  return [
    ...ctx.packages.installed.map((p) => ({
      key: p.key,
      name: p.name,
      description: p.description,
      tier: p.tier,
      version: p.version,
      kind: "package" as const,
      source: "built-in" as const,
      problem: null as Problem | null,
      missing: false,
      on: ctx.packages.isEnabled(p.key),
      locked: false,
      privacyUnavailable: !!p.personalData && ctx.packages.privacyUnavailable(p.key),
      personalData: p.personalData,
    })),
    ...installedThemes(ctx).map(({ id: key, theme, version, on, source, problem, missing }) => ({
      key,
      name: theme?.name ?? key,
      description: "",
      tier: 1,
      version,
      kind: "theme" as const,
      source,
      problem,
      missing,
      on,
      locked: key === "classic",
      privacyUnavailable: false,
      personalData: undefined,
    })),
  ];
}

export type SwitchResult = "ok" | "unknown" | "locked" | "unavailable";

/** Switches one extension and writes its audit entry in the same transaction. */
export async function switchExtension(
  ctx: AppContext,
  key: string,
  on: boolean,
  actorId: Id | null,
): Promise<SwitchResult> {
  const entry = listExtensions(ctx).find((candidate) => candidate.key === key);
  if (!entry) return "unknown";
  if (entry.locked) return "locked";
  if (entry.missing || (on && entry.problem)) return "unavailable";
  await ctx.db.updateSettings(async (store, repos) => {
    const settings = new Settings(coreSettings(), store);
    await settings.init();
    const enabled = enabledExtensions(settings, ctx.config.profile);
    const id = extensionId(entry.kind, key);
    if (on) enabled.add(id);
    else enabled.delete(id);
    await settings.set(enabledExtensionsSetting, [...enabled].sort());
    // The package list from before #186 now lives in the list above.
    if (settings.get(enabledPackagesSetting) !== null) await settings.set(enabledPackagesSetting, null);
    if (on)
      await settings.set(
        missingExtensionsSetting,
        settings.get(missingExtensionsSetting).filter((missing) => missing !== id),
      );
    await repos.audit.append({
      actorId,
      action: on ? "extension.enabled" : "extension.disabled",
      targetType: "extension",
      targetId: key,
      details: { kind: entry.kind },
    });
  });
  await ctx.settings.reload();
  return "ok";
}
