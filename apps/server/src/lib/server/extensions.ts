// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  coreSettings,
  disabledThemes,
  enabledPackages,
  enabledPackagesSetting,
  type Id,
  Settings,
  THEME_IDS,
} from "@postmodem/core";
import { THEMES } from "@postmodem/ui";
import type { AppContext } from "./bootstrap.ts";

export function availableThemes(ctx: AppContext) {
  const disabled = ctx.settings.get(disabledThemes);
  return THEME_IDS.filter((id) => id === "classic" || !disabled.includes(id));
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
      on: availableThemes(ctx).includes(key),
      locked: key === "classic",
      privacyUnavailable: false,
      personalData: undefined,
    })),
  ];
}

export async function switchExtension(ctx: AppContext, key: string, on: boolean, actorId: Id | null) {
  const entry = listExtensions(ctx).find((candidate) => candidate.key === key);
  if (!entry || entry.locked) return false;
  await ctx.db.updateSettings(async (store, repos) => {
    const settings = new Settings(coreSettings(), store);
    await settings.init();
    if (entry.kind === "package") {
      const configured = settings.get(enabledPackagesSetting);
      const enabled = new Set(
        configured ?? enabledPackages(ctx.packages.installed, null, ctx.config.profile),
      );
      if (on) enabled.add(key);
      else enabled.delete(key);
      await settings.set(enabledPackagesSetting, [...enabled].sort());
    } else {
      const disabled = new Set(settings.get(disabledThemes));
      if (on) disabled.delete(key);
      else disabled.add(key);
      await settings.set(disabledThemes, [...disabled].sort());
    }
    await repos.audit.append({
      actorId,
      action: on ? "extension.enabled" : "extension.disabled",
      targetType: "extension",
      targetId: key,
      details: { kind: entry.kind },
    });
  });
  await ctx.settings.reload();
  return true;
}
