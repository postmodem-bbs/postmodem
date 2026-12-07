// SPDX-License-Identifier: AGPL-3.0-or-later
import { join } from "node:path";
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
import { THEMES } from "@postmodem/ui";
import type { AppContext } from "./bootstrap.ts";
import { bundledThemes } from "./bundled-themes/index.ts";
import { parseThemeBundle, readThemeDirectories } from "./theme-bundles.ts";

const shippedThemes = bundledThemes.map(({ manifest, tokens }) =>
  parseThemeBundle(manifest.id, manifest, tokens, "0.0.0-dev"),
);

function installedThemes(ctx: AppContext) {
  const enabled = enabledExtensions(ctx.settings, ctx.config.profile);
  const isOn = (id: string) => enabled.has(extensionId("theme", id));
  const builtIn = Object.values(THEMES).map((theme) => ({
    id: theme.id,
    theme: { ...theme, extraCss: "" },
    version: ctx.config.version,
    problem: null,
    source: "built-in" as const,
    on: theme.id === "classic" || isOn(theme.id),
  }));
  const shipped = shippedThemes.map((theme) => ({
    id: theme.id,
    theme,
    version: theme.version,
    problem: null,
    source: "bundled" as const,
    on: isOn(theme.id),
  }));
  const reserved = new Set([
    "board",
    ...builtIn.map(({ id }) => id),
    ...shipped.map(({ id }) => id),
    ...ctx.packages.installed.map(({ key }) => key),
  ]);
  const disk = diskThemes(ctx);
  const external = (disk ?? [])
    .filter(({ id }) => !reserved.has(id))
    .map((entry) => ({
      ...entry,
      version: entry.theme?.version ?? "",
      source: "disk" as const,
      on: !!entry.theme && isOn(entry.id),
    }));
  const present = new Set([...reserved, ...external.map(({ id }) => id)]);
  const enabledThemeIds = [...enabled].flatMap((id) => (id.startsWith("theme:") ? [id.slice(6)] : []));
  const missingIds = ctx.settings.get(missingExtensionsSetting).map((id) => id.slice(id.indexOf(":") + 1));
  const missing = (disk ? [...new Set([...enabledThemeIds, ...missingIds])] : [])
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

function diskThemes(ctx: AppContext) {
  try {
    return readThemeDirectories(
      join(ctx.config.dataDir, "extensions"),
      ctx.config.version,
      join(ctx.config.dataDir, "theme-keys"),
    );
  } catch (error) {
    ctx.log.warn("theme directory unavailable", { error: (error as Error).message });
    return null;
  }
}

/** Moves enabled theme bundles that left the extensions folder to the missing list. */
export async function reconcileMissingThemes(ctx: AppContext) {
  const absent = (ids: Set<string>) => {
    const disk = diskThemes(ctx);
    if (!disk) return [];
    const present = new Set(
      [...Object.keys(THEMES), ...shippedThemes.map(({ id }) => id), ...disk.map(({ id }) => id)].map((id) =>
        extensionId("theme", id),
      ),
    );
    return [...ids].filter((id) => id.startsWith("theme:") && !present.has(id));
  };
  if (!absent(enabledExtensions(ctx.settings, ctx.config.profile)).length) return;
  await ctx.db.updateSettings(async (store) => {
    const settings = new Settings(coreSettings(), store);
    await settings.init();
    const current = enabledExtensions(settings, ctx.config.profile);
    const missing = new Set(absent(current));
    if (!missing.size) return;
    await settings.set(
      enabledExtensionsSetting,
      [...current].filter((id) => !missing.has(id)),
    );
    await settings.set(missingExtensionsSetting, [
      ...new Set([...settings.get(missingExtensionsSetting), ...missing]),
    ]);
  });
  await ctx.settings.reload();
}

export function availableThemes(ctx: AppContext) {
  return installedThemes(ctx).flatMap(({ theme, on }) => (theme && on ? [theme] : []));
}

export function resolveTheme(ctx: AppContext, preference: string) {
  const selected = preference === "board" ? ctx.settings.get(defaultTheme) : preference;
  return availableThemes(ctx).some(({ id }) => id === selected) ? selected : "classic";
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
      problem: null,
      missing: false,
      on: ctx.packages.isEnabled(p.key),
      locked: false,
      privacyUnavailable: !!p.personalData && ctx.packages.privacyUnavailable(p.key),
      personalData: p.personalData,
    })),
    ...installedThemes(ctx).map((entry) => {
      const { id: key, theme, version, on, source, problem } = entry;
      return {
        key,
        name: theme?.name ?? key,
        source,
        problem,
        description: "",
        tier: 1,
        version,
        kind: "theme" as const,
        on,
        locked: key === "classic",
        privacyUnavailable: false,
        personalData: undefined,
        missing: "missing" in entry,
      };
    }),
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
