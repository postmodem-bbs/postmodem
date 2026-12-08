// SPDX-License-Identifier: AGPL-3.0-or-later
// The extensions this process knows about (ADR 0026): built-in themes, the theme bundles that
// ship with the image, and the last scan of <dataDir>/extensions. bootstrap.ts scans at startup
// and on every settings refresh; requests only read what is here (extensions.ts).
import { join } from "node:path";
import {
  coreSettings,
  enabledExtensions,
  enabledExtensionsSetting,
  extensionId,
  type Logger,
  missingExtensionsSetting,
  type ProfileName,
  Settings,
} from "@postmodem/core";
import type { Database } from "@postmodem/db";
import { THEMES } from "@postmodem/ui";
import { bundledThemes } from "./bundled-themes/index.ts";
import { checkManifest, type DiskExtension, extensionFolder } from "./extension-files.ts";
import { type BundleTheme, parseTheme, themeLoader } from "./theme-bundles.ts";

export const builtInThemes: BundleTheme[] = Object.values(THEMES).map((theme) => ({
  ...theme,
  version: "",
  css: "",
}));

export function createExtensions(opts: { dataDir: string; version: string; log: Logger }) {
  const shipped = bundledThemes.map(({ manifest, tokens, css }) =>
    parseTheme(checkManifest(manifest.id, manifest, opts.version), manifest, tokens, css ?? ""),
  );
  const folder = extensionFolder(join(opts.dataDir, "extensions"), opts.version, { theme: themeLoader });
  let disk: DiskExtension<BundleTheme>[] | null = null;

  /** Re-reads the folder. False when it can't be read; the last scan stays. */
  const scan = () => {
    const next = folder.scan();
    if (next === null && disk !== null) opts.log.warn("extensions folder unavailable; keeping the last scan");
    disk = next ?? disk;
    return next !== null;
  };
  scan();

  return {
    shipped,
    /** The last scan of the folder; null until one has succeeded. */
    disk: () => disk,
    scan,
    /**
     * Moves enabled themes whose files left the folder to the missing list, so putting them
     * back needs an admin again (ADR 0026). Runs after a scan, never on a request.
     */
    async reconcile(db: Database, settings: Settings, profile: ProfileName) {
      const found = disk;
      if (!found) return;
      const present = new Set(
        [...builtInThemes, ...shipped, ...found].map(({ id }) => extensionId("theme", id)),
      );
      const absent = (ids: Set<string>) =>
        [...ids].filter((id) => id.startsWith("theme:") && !present.has(id));
      if (!absent(enabledExtensions(settings, profile)).length) return;
      await db.updateSettings(async (store) => {
        const current = new Settings(coreSettings(), store);
        await current.init();
        const enabled = enabledExtensions(current, profile);
        const missing = new Set(absent(enabled));
        if (!missing.size) return;
        await current.set(
          enabledExtensionsSetting,
          [...enabled].filter((id) => !missing.has(id)),
        );
        await current.set(missingExtensionsSetting, [
          ...new Set([...current.get(missingExtensionsSetting), ...missing]),
        ]);
      });
      await settings.reload();
    },
  };
}
export type Extensions = ReturnType<typeof createExtensions>;
