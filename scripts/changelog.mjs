#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// CHANGELOG.md, the one source of release notes (ADR 0025): checked in CI, and read when a
// release is cut and published.
//
//   node scripts/changelog.mjs check          the file follows the format below
//   node scripts/changelog.mjs next           the version the Unreleased section calls for
//   node scripts/changelog.mjs notes <x.y.z>  that version's notes, for the GitHub release
//
// Format (Keep a Changelog): `# Changelog`, then `## Unreleased`, then released versions,
// newest first, as `## X.Y.Z — YYYY-MM-DD` (a pre-release `X.Y.Z-rc.1` too). Inside each,
// `### Added`, `Changed`, `Deprecated`, `Removed`, `Fixed` or `Security`, each a list of
// `- ` lines; a line may wrap onto indented lines below it.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const KINDS = ["Added", "Changed", "Deprecated", "Removed", "Fixed", "Security"];
const MINOR = new Set(["Added", "Changed", "Deprecated", "Removed"]);
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const RELEASED = /^## (\S+) — (\d{4}-\d{2}-\d{2})$/;

/** The file as sections: `{ version, date, line, kinds: Map<kind, string[]>, body }`. */
export function parse(text) {
  const lines = text.split("\n");
  const problems = [];
  const sections = [];
  let section = null;
  let kind = null;
  if (lines[0] !== "# Changelog") problems.push("line 1: the file starts with `# Changelog`");
  lines.forEach((raw, i) => {
    const n = i + 1;
    const line = raw.trimEnd();
    if (line.startsWith("## ")) {
      kind = null;
      if (line === "## Unreleased") section = { version: null, date: null, line: n };
      else {
        const m = RELEASED.exec(line);
        if (!m || !VERSION.test(m[1])) {
          problems.push(`line ${n}: a version heading is \`## X.Y.Z — YYYY-MM-DD\` or \`## Unreleased\``);
          section = null;
          return;
        }
        section = { version: m[1], date: m[2], line: n };
      }
      section.kinds = new Map();
      section.body = [];
      sections.push(section);
      return;
    }
    if (!section) return;
    section.body.push(raw);
    if (line.startsWith("### ")) {
      kind = line.slice(4);
      if (!KINDS.includes(kind)) problems.push(`line ${n}: \`${line}\` is not one of ${KINDS.join(", ")}`);
      else if (section.kinds.has(kind)) problems.push(`line ${n}: \`${line}\` appears twice in one version`);
      section.kinds.set(kind, []);
    } else if (line.startsWith("- ")) {
      if (!kind) problems.push(`line ${n}: an entry sits under a \`### Added\`-style heading`);
      else section.kinds.get(kind)?.push(line.slice(2));
    } else if (/^\s+\S/.test(line) && kind && section.kinds.get(kind)?.length) {
      const entries = section.kinds.get(kind);
      entries[entries.length - 1] += ` ${line.trim()}`;
    } else if (line && !line.startsWith("<!--") && kind)
      problems.push(`line ${n}: entries are \`- \` list items`);
  });
  const unreleased = sections.filter((s) => s.version === null);
  if (unreleased.length !== 1 || sections[0]?.version !== null)
    problems.push("`## Unreleased` comes once, before every released version");
  const released = sections.filter((s) => s.version);
  for (let i = 1; i < released.length; i++)
    if (compare(released[i - 1].version, released[i].version) <= 0)
      problems.push(
        `line ${released[i].line}: versions go newest first (${released[i].version} after ${released[i - 1].version})`,
      );
  return { sections, problems };
}

/** Semver precedence: <0, 0 or >0, as for a sort. */
export function compare(a, b) {
  const [, ...pa] = VERSION.exec(a);
  const [, ...pb] = VERSION.exec(b);
  for (let i = 0; i < 3; i++) if (+pa[i] !== +pb[i]) return +pa[i] - +pb[i];
  if (!pa[3] || !pb[3]) return pa[3] ? -1 : pb[3] ? 1 : 0;
  return pa[3] < pb[3] ? -1 : pa[3] > pb[3] ? 1 : 0;
}

/**
 * The next version: a patch for only Fixed and Security, a minor for anything else, and a
 * major for a **Breaking** entry from 1.0 on (before 1.0, breaking changes are minor).
 */
export function next(sections) {
  const unreleased = sections.find((s) => s.version === null);
  const kinds = [...(unreleased?.kinds ?? [])].filter(([, entries]) => entries.length);
  if (!kinds.length) throw new Error("## Unreleased has no entries, so there is nothing to release");
  const last = sections.find((s) => s.version && !s.version.includes("-"))?.version ?? "0.0.0";
  const [major, minor, patch] = last.split(".").map(Number);
  const breaking = kinds.some(([, entries]) => entries.some((e) => e.includes("**Breaking**")));
  if (breaking && major >= 1) return `${major + 1}.0.0`;
  if (kinds.some(([kind]) => MINOR.has(kind)) || breaking) return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

/** A released version's notes, without its heading. */
export function notes(sections, version) {
  const section = sections.find((s) => s.version === version);
  if (!section) throw new Error(`CHANGELOG.md has no section for ${version}`);
  return `${section.body.join("\n").trim()}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [command, arg] = process.argv.slice(2);
  const file = fileURLToPath(new URL("../CHANGELOG.md", import.meta.url));
  const { sections, problems } = parse(readFileSync(file, "utf8"));
  try {
    if (command === "check") {
      if (problems.length) throw new Error(`CHANGELOG.md:\n  ${problems.join("\n  ")}`);
      console.log(`Changelog check passed: ${sections.length - 1} released versions.`);
    } else if (problems.length) throw new Error(`CHANGELOG.md:\n  ${problems.join("\n  ")}`);
    else if (command === "next") console.log(next(sections));
    else if (command === "notes" && arg) process.stdout.write(notes(sections, arg.replace(/^v/, "")));
    else throw new Error("usage: node scripts/changelog.mjs check|next|notes <version>");
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
