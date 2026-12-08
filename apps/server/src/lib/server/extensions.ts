// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  coreSettings,
  enabledExtensions,
  enabledExtensionsSetting,
  enabledPackagesSetting,
  extensionId,
  type Id,
  Settings,
  THEME_IDS,
} from "@postmodem/core";
import { THEMES } from "@postmodem/ui";
import type { AppContext } from "./bootstrap.ts";

export function availableThemes(ctx: AppContext) {
  const enabled = enabledExtensions(ctx.settings, ctx.config.profile);
  return THEME_IDS.filter((id) => id === "classic" || enabled.has(extensionId("theme", id)));
}

export function listExtensions(ctx: AppContext) {
  const themes = availableThemes(ctx);
  return [
    ...ctx.packages.installed.map((p) => ({
      key: p.key,
      name: p.name,
      description: p.description,
      tier: p.tier,
      version: p.version,
      kind: "package" as const,
      on: ctx.packages.isEnabled(p.key),
      locked: false,
      privacyUnavailable: !!p.personalData && ctx.packages.privacyUnavailable(p.key),
      personalData: p.personalData,
    })),
    ...THEME_IDS.map((key) => ({
      key,
      name: THEMES[key]!.name,
      description: "",
      tier: 1,
      version: ctx.config.version,
      kind: "theme" as const,
      on: themes.includes(key),
      locked: key === "classic",
      privacyUnavailable: false,
      personalData: undefined,
    })),
  ];
}

export type SwitchResult = "ok" | "unknown" | "locked";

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
