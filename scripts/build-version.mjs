// SPDX-License-Identifier: AGPL-3.0-or-later
// The version a build reports when POSTMODEM_VERSION isn't set (#175): taken from git, so a
// local build or an untagged CI image says how far it is from the last release instead of a
// placeholder. Used by the server build (vite.config.ts, scripts/build-cli.mjs), by `pnpm cli`
// (scripts/raw-imports.mjs) and by CI for untagged images:
//   node scripts/build-version.mjs   prints the version
import { execFileSync } from "node:child_process";

/**
 * `git describe --tags --long --dirty` output as a version:
 * `v0.1.0-0-g2fc237e` → `0.1.0` (the release itself),
 * `v0.1.0-54-g2fc237e` → `0.1.0+54.g2fc237e` (54 commits after it),
 * with `.dirty` added for uncommitted changes. Anything else → null.
 * @param {string} describe
 * @returns {string | null}
 */
export function fromDescribe(describe) {
  const m = /^v(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)-(\d+)-(g[0-9a-f]+)(-dirty)?$/.exec(describe.trim());
  if (!m) return null;
  const [, tag = "", ahead = "", hash = "", dirty] = m;
  const build = [...(ahead === "0" ? [] : [ahead, hash]), ...(dirty ? ["dirty"] : [])];
  return build.length ? `${tag}+${build.join(".")}` : tag;
}

/** @param {string[]} args @param {string} cwd */
function git(args, cwd) {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

/**
 * The version and revision of the checkout at `cwd`, or null without git (the image build has
 * no .git, and CI passes both in). A checkout with no release tag yet: 0.0.0-dev plus its hash.
 * @returns {{ version: string; revision: string } | null}
 */
export function buildVersion(cwd = process.cwd()) {
  let revision;
  try {
    revision = git(["rev-parse", "HEAD"], cwd);
  } catch {
    return null;
  }
  let version = null;
  try {
    version = fromDescribe(git(["describe", "--tags", "--match", "v[0-9]*", "--long", "--dirty"], cwd));
  } catch {}
  return { version: version ?? `0.0.0-dev+g${revision.slice(0, 7)}`, revision };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const v = buildVersion();
  if (!v) process.exit(1);
  console.log(v.version);
}
