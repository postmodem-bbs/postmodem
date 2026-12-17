// SPDX-License-Identifier: AGPL-3.0-or-later
// The board's extension list (ADR 0026): built-in packages and themes, shipped theme bundles and
// bundles on disk, as the admin panel and the CLI show them, and the switch that enables one.
// Everything here reads the registry in memory (extension-registry.ts), never the disk. Whether
// each extension is on is the board's one enabled list (`core.extensions.enabled`); a bundle
// from the data volume is enabled with the digest of its files (ADR 0028), so files that change
// or disappear on one replica switch nothing off for the board: they make the bundle unusable
// on that replica until the files match again or an admin decides.
import { createHash } from "node:crypto";
import {
  coreSettings,
  defaultTheme,
  type ExtensionKind,
  enabledExtensions,
  enabledExtensionsSetting,
  enabledPackagesSetting,
  extensionId,
  type Id,
  Settings,
} from "@postmodem/core";
import { themeCss } from "@postmodem/ui";
import type { AppContext } from "./bootstrap.ts";
import type { Problem } from "./extension-files.ts";
import { builtInThemes } from "./extension-registry.ts";
import { type BundleTheme, themeName } from "./theme-bundles.ts";
import { LAYER_ORDER } from "./theme-css.ts";

type Source = "built-in" | "bundled" | "disk";

type ThemeEntry = {
  id: string;
  theme: BundleTheme | null;
  /** From the manifest, so an incompatible theme keeps its name; null when it couldn't be read. */
  names: Record<string, string> | null;
  version: string;
  problem: Problem | null;
  source: Source;
  /** The digest an admin enables, for a bundle from the data volume. */
  digest: string | null;
  /** In the board's enabled list, whether or not it can be used here. */
  enabled: boolean;
  /** Enabled and usable: readers get it. */
  on: boolean;
  /** Enabled, but this replica has no files for it. */
  missing: boolean;
  /** Enabled for other files than the ones this replica has. */
  changed: boolean;
};

/** The enabled list's entries for one extension: `kind:key`, or `kind:key@digest`. */
const entriesFor = (enabled: Set<string>, kind: ExtensionKind, key: string) =>
  [...enabled].filter((id) => id === extensionId(kind, key) || id.startsWith(`${extensionId(kind, key)}@`));

function installedThemes(ctx: AppContext): ThemeEntry[] {
  const enabled = enabledExtensions(ctx.settings, ctx.config.profile);
  const inList = (id: string) => enabled.has(extensionId("theme", id));
  const builtIn = builtInThemes.map((theme): ThemeEntry => {
    const on = theme.id === "classic" || inList(theme.id);
    return {
      id: theme.id,
      theme,
      names: theme.names,
      version: ctx.config.version,
      problem: null,
      source: "built-in",
      digest: null,
      enabled: on,
      on,
      missing: false,
      changed: false,
    };
  });
  const shipped = ctx.extensions.shipped.map(
    ({ id, value, manifest, problem }): ThemeEntry => ({
      id,
      theme: value,
      names: manifest?.name ?? null,
      version: manifest?.version ?? "",
      problem,
      source: "bundled",
      digest: null,
      enabled: inList(id),
      on: !!value && inList(id),
      missing: false,
      changed: false,
    }),
  );
  const reserved = new Set([
    "board",
    ...builtIn.map(({ id }) => id),
    ...shipped.map(({ id }) => id),
    ...ctx.packages.installed.map(({ key }) => key),
  ]);
  const external = (ctx.extensions.disk() ?? []).map(
    ({ id, value, manifest, problem, digest }): ThemeEntry => {
      // A bundle whose ID something else has is listed, so the admin sees why it isn't offered.
      if (reserved.has(id))
        return {
          id,
          theme: null,
          names: manifest?.name ?? null,
          version: manifest?.version ?? "",
          problem: { code: "reserved", detail: id },
          source: "disk",
          digest,
          enabled: false,
          on: false,
          missing: false,
          changed: false,
        };
      const entries = entriesFor(enabled, "theme", id);
      const approved = !!digest && entries.includes(extensionId("theme", id, digest));
      return {
        id,
        theme: value,
        names: manifest?.name ?? null,
        version: manifest?.version ?? "",
        problem,
        source: "disk",
        digest,
        enabled: entries.length > 0,
        on: !!value && approved,
        missing: false,
        changed: entries.length > 0 && !approved,
      };
    },
  );
  // Enabled ids with no extension behind them on this replica: shown, so they can be disabled.
  const present = new Set([...reserved, ...external.map(({ id }) => id)]);
  const missing = [
    ...new Set(
      [...enabled].flatMap((entry) => {
        const match = /^theme:([a-z][a-z0-9-]*)(@|$)/.exec(entry);
        return match && !present.has(match[1]!) ? [match[1]!] : [];
      }),
    ),
  ].map(
    (id): ThemeEntry => ({
      id,
      theme: null,
      names: null,
      version: "",
      problem: null,
      source: "disk",
      digest: null,
      enabled: true,
      on: false,
      missing: true,
      changed: false,
    }),
  );
  return [...builtIn, ...shipped, ...external, ...missing];
}

const available = new WeakMap<AppContext, { key: unknown[]; themes: BundleTheme[] }>();

/**
 * The themes readers can use here. Cached until the next scan or settings reload, which give
 * new values for everything it depends on.
 */
export function availableThemes(ctx: AppContext): BundleTheme[] {
  const key = [
    ctx.extensions.disk(),
    ctx.settings.get(enabledExtensionsSetting),
    ctx.settings.get(enabledPackagesSetting),
  ];
  const cached = available.get(ctx);
  if (cached?.key.every((value, i) => value === key[i])) return cached.themes;
  const themes = installedThemes(ctx).flatMap(({ theme, on }) => (theme && on ? [theme] : []));
  available.set(ctx, { key, themes });
  return themes;
}

export function resolveTheme(ctx: AppContext, preference: string) {
  const selected = preference === "board" ? ctx.settings.get(defaultTheme) : preference;
  return availableThemes(ctx).some(({ id }) => id === selected) ? selected : "classic";
}

const stylesheets = new WeakMap<BundleTheme, { css: string; etag: string }>();

/**
 * A theme's stylesheet and its ETag, built once per loaded theme: the layer order, the custom
 * properties from the tokens, and the bundle's processed CSS in its own layer.
 */
export function themeStylesheet(theme: BundleTheme) {
  let sheet = stylesheets.get(theme);
  if (!sheet) {
    const css = `${LAYER_ORDER}\n${themeCss(theme)}${theme.css ? `${theme.css}\n` : ""}`;
    sheet = { css, etag: `"${createHash("sha256").update(css).digest("base64url").slice(0, 22)}"` };
    stylesheets.set(theme, sheet);
  }
  return sheet;
}

export function listExtensions(ctx: AppContext, locale = "en") {
  return [
    ...ctx.packages.installed.map((p) => {
      const on = ctx.packages.isEnabled(p.key);
      return {
        key: p.key,
        name: p.name,
        description: p.description,
        tier: p.tier,
        version: p.version,
        kind: "package" as const,
        source: "built-in" as Source,
        problem: null as Problem | null,
        digest: null as string | null,
        enabled: on,
        on,
        missing: false,
        changed: false,
        locked: false,
        privacyUnavailable: !!p.personalData && ctx.packages.privacyUnavailable(p.key),
        personalData: p.personalData,
      };
    }),
    ...installedThemes(ctx).map(({ id: key, theme: _theme, names, ...entry }) => ({
      key,
      ...entry,
      name: names ? themeName({ name: names.en ?? key, names }, locale) : key,
      description: "",
      tier: 1,
      kind: "theme" as const,
      locked: key === "classic",
      privacyUnavailable: false,
      personalData: undefined,
    })),
  ];
}

export type SwitchResult = "ok" | "unknown" | "locked" | "unavailable" | "changed";

/**
 * Switches one extension and writes its audit entry in the same transaction. Enabling a bundle
 * from the data volume enables the files this replica has; disabling removes every entry for it,
 * whatever files it was enabled for.
 *
 * `seen` is the digest the admin was shown (null for none). If this replica's files are others,
 * because they changed since or another replica listed them, nothing is enabled: an admin
 * approves only files they saw (ADR 0028). The CLI leaves it out and takes the current files.
 */
export async function switchExtension(
  ctx: AppContext,
  key: string,
  on: boolean,
  actorId: Id | null,
  seen?: string | null,
): Promise<SwitchResult> {
  const entry = listExtensions(ctx).find((candidate) => candidate.key === key);
  if (!entry) return "unknown";
  if (entry.locked) return "locked";
  if (on && (entry.missing || entry.problem)) return "unavailable";
  if (on && seen !== undefined && seen !== entry.digest) return "changed";
  await ctx.db.updateSettings(async (store, repos) => {
    const settings = new Settings(coreSettings(), store);
    await settings.init();
    const enabled = enabledExtensions(settings, ctx.config.profile);
    for (const id of entriesFor(enabled, entry.kind, key)) enabled.delete(id);
    if (on) enabled.add(extensionId(entry.kind, key, entry.digest ?? undefined));
    await settings.set(enabledExtensionsSetting, [...enabled].sort());
    // The package list from before #186 now lives in the list above.
    if (settings.get(enabledPackagesSetting) !== null) await settings.set(enabledPackagesSetting, null);
    await repos.audit.append({
      actorId,
      action: on ? "extension.enabled" : "extension.disabled",
      targetType: "extension",
      targetId: key,
      details: { kind: entry.kind, ...(on && entry.digest ? { digest: entry.digest } : {}) },
    });
  });
  await ctx.settings.reload();
  return "ok";
}
