// SPDX-License-Identifier: AGPL-3.0-or-later
// `?raw` imports of Markdown (CHANGELOG.md, lib/server/release-notes.ts) as their text.
declare module "*.md?raw" {
  const source: string;
  export default source;
}

/**
 * The version and revision taken from git when the code was built (scripts/build-version.mjs),
 * or null without git. Vite and the CLI bundle replace it; `pnpm cli` sets it on globalThis.
 */
declare const __POSTMODEM_BUILD__: { version: string; revision: string } | null;
