// SPDX-License-Identifier: AGPL-3.0-or-later
// The extensions this process knows about (ADR 0026): built-in themes and the last scan of
// <dataDir>/extensions. Every other theme is a download (ADR 0031). bootstrap.ts scans at startup
// and on every settings refresh; requests only read what is here (extensions.ts).
// Nothing here writes board state. Replicas on different hosts may each have their own /data,
// so what one replica finds on its disk is shown as that replica's view and never changes what
// is enabled for the whole board (ADR 0028).
import type { Logger } from "@postmodem/core";
import { THEMES } from "@postmodem/ui";
import {
  type DiskExtension,
  EXTENSION_API_VERSION,
  extensionFolder,
  extensionsDir,
} from "./extension-files.ts";
import { type BundleTheme, themeLoader } from "./theme-bundles.ts";

export const builtInThemes: BundleTheme[] = Object.values(THEMES).map((theme) => ({
  ...theme,
  names: { en: theme.name },
  version: "",
  css: "",
}));

export function createExtensions(opts: {
  dataDir: string;
  log: Logger;
  /** The extension API this board offers; tests pass their own. */
  apiVersion?: string;
}) {
  const apiVersion = opts.apiVersion ?? EXTENSION_API_VERSION;
  const folder = extensionFolder(extensionsDir(opts.dataDir), apiVersion, { theme: themeLoader });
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
    /** The last scan of the folder; null until one has succeeded. A new array after each scan. */
    disk: () => disk,
    scan,
  };
}
export type Extensions = ReturnType<typeof createExtensions>;
