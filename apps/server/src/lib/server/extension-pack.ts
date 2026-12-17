// SPDX-License-Identifier: AGPL-3.0-or-later
// `postmodem ext pack` (CONTAINERS.md §5.4): a bundle directory becomes `<id>.pmext`, the ZIP
// the loader in extension-files.ts reads. The directory goes through the same checks a board
// runs, and so does the archive written from it, so a file that fails on a board is never
// produced. The archive is reproducible: entries in name order with a fixed date, so the same
// files give the same bytes on every run (the digest an admin enables is over the files
// either way, ADR 0028).
import { basename } from "node:path";
import { zipSync } from "fflate";
import {
  allowedFiles,
  checkBundle,
  EXTENSION_API_VERSION,
  ExtensionProblem,
  type KindLoader,
  MAX_ARCHIVE,
  type Manifest,
  type Problem,
  readArchive,
  readDirectory,
} from "./extension-files.ts";
import { themeLoader } from "./theme-bundles.ts";

/** Every kind that can be loaded from disk today (ADR 0028: themes first). */
const loaders: Partial<Record<Manifest["kind"], KindLoader<unknown>>> = { theme: themeLoader };

/** 1980-01-01, the earliest date a ZIP entry can carry. */
const ZIP_EPOCH = new Date(1980, 0, 1);

export type Packed = { id: string; version: string; digest: string; bytes: Uint8Array };

export function packExtension(
  dir: string,
  apiVersion = EXTENSION_API_VERSION,
): { packed: Packed; problem: null } | { packed: null; problem: Problem } {
  const id = basename(dir.replace(/\/+$/, ""));
  const allowed = allowedFiles(loaders);
  let files: Record<string, Uint8Array>;
  try {
    files = readDirectory(dir, allowed);
  } catch (error) {
    if (!(error instanceof ExtensionProblem)) {
      const code = (error as NodeJS.ErrnoException).code ?? "";
      return { packed: null, problem: { code: "unreadable", detail: code } };
    }
    return { packed: null, problem: { code: error.code, detail: error.detail } };
  }
  const checked = checkBundle(id, files, apiVersion, loaders);
  if (checked.problem || !checked.manifest || !checked.digest) {
    return { packed: null, problem: checked.problem ?? { code: "unreadable", detail: "" } };
  }
  const entries = Object.fromEntries(
    Object.keys(files)
      .sort()
      .map((name): [string, [Uint8Array, { mtime: Date }]] => [name, [files[name]!, { mtime: ZIP_EPOCH }]]),
  );
  const bytes = zipSync(entries, { level: 9 });
  // What a board reads back must be what was checked here.
  const again =
    bytes.length <= MAX_ARCHIVE ? checkBundle(id, readArchive(bytes, allowed), apiVersion, loaders) : null;
  if (!again || again.problem || again.digest !== checked.digest)
    return { packed: null, problem: again?.problem ?? { code: "unreadable", detail: `${id}.pmext` } };
  return { packed: { id, version: checked.manifest.version, digest: checked.digest, bytes }, problem: null };
}
