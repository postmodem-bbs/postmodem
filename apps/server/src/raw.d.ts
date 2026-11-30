// SPDX-License-Identifier: AGPL-3.0-or-later
// `?raw` imports of Markdown (CHANGELOG.md, lib/server/release-notes.ts) as their text.
declare module "*.md?raw" {
  const source: string;
  export default source;
}
