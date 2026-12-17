// SPDX-License-Identifier: AGPL-3.0-or-later
// The extensions this process knows about (ADR 0026): built-in themes, the theme bundles that
// ship with the image, and the last scan of <dataDir>/extensions. bootstrap.ts scans at startup
// and on every settings refresh; requests only read what is here (extensions.ts).
// Nothing here writes board state. Replicas on different hosts may each have their own /data,
// so what one replica finds on its disk is shown as that replica's view and never changes what
// is enabled for the whole board (ADR 0028).
import type { Logger } from "@postmodem/core";
import { THEMES } from "@postmodem/ui";
import { bundledThemes, type ShippedTheme } from "./bundled-themes/index.ts";
import {
  checkEngine,
  checkManifest,
  type DiskExtension,
  EXTENSION_API_VERSION,
  ExtensionProblem,
  extensionFolder,
  extensionsDir,
  type Manifest,
} from "./extension-files.ts";
import { type BundleTheme, parseTheme, themeLoader } from "./theme-bundles.ts";

export const builtInThemes: BundleTheme[] = Object.values(THEMES).map((theme) => ({
  ...theme,
  names: { en: theme.name },
  version: "",
  css: "",
}));

/** A shipped bundle that fails its checks is listed with the problem; the board still starts. */
function loadShipped(bundle: ShippedTheme, apiVersion: string, log: Logger): DiskExtension<BundleTheme> {
  const id = bundle.manifest.id;
  let manifest: Manifest | null = null;
  try {
    manifest = checkManifest(id, bundle.manifest);
    checkEngine(manifest, apiVersion);
    return {
      id,
      manifest,
      value: parseTheme(manifest, bundle.tokens, bundle.css ?? ""),
      problem: null,
      digest: null,
    };
  } catch (error) {
    const problem =
      error instanceof ExtensionProblem
        ? { code: error.code, detail: error.detail }
        : { code: "malformed" as const, detail: String(error) };
    log.warn("shipped theme bundle fails its checks", { id, ...problem });
    return { id, manifest, value: null, problem, digest: null };
  }
}

export function createExtensions(opts: {
  dataDir: string;
  log: Logger;
  /** The extension API this board offers; tests pass their own. */
  apiVersion?: string;
  /** The shipped bundles; tests pass their own. */
  shipped?: ShippedTheme[];
}) {
  const apiVersion = opts.apiVersion ?? EXTENSION_API_VERSION;
  const shipped = (opts.shipped ?? bundledThemes).map((bundle) => loadShipped(bundle, apiVersion, opts.log));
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
    shipped,
    /** The last scan of the folder; null until one has succeeded. A new array after each scan. */
    disk: () => disk,
    scan,
  };
}
export type Extensions = ReturnType<typeof createExtensions>;
