// SPDX-License-Identifier: AGPL-3.0-or-later
// Release notes on the board (ADR 0025, #175): the CHANGELOG.md bundled with this build, so a
// board shows the notes of the version it runs. The /release-notes page renders it, and the
// demo board posts one thread per version from it. scripts/changelog.mjs checks the file's
// format in CI; this reads only what that check lets through.
import source from "../../../../../CHANGELOG.md?raw";

const REPO = "https://github.com/postmodem-bbs/postmodem";

export const CHANGE_KINDS = ["Added", "Changed", "Deprecated", "Removed", "Fixed", "Security"] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

/** A piece of an entry: plain text, `code`, **bold**, or a link (a `(#123)` becomes one). */
export type Inline =
  | { kind: "text" | "code" | "strong"; text: string }
  | { kind: "link"; text: string; href: string };

export interface Release {
  /** `null` for the Unreleased section. */
  version: string | null;
  date: string | null;
  /** Prose between the heading and the first `###` group. */
  intro: Inline[];
  groups: { kind: ChangeKind; entries: Inline[][] }[];
}

/** The changelog as releases, newest first, Unreleased (when it has entries) included. */
export function parseChangelog(text: string): Release[] {
  type Raw = {
    version: string | null;
    date: string | null;
    intro: string[];
    groups: { kind: ChangeKind; entries: string[] }[];
  };
  const raws: Raw[] = [];
  let release: Raw | null = null;
  let entries: string[] | null = null;
  for (const rawLine of text.split("\n")) {
    const line = rawLine.trimEnd();
    if (line.startsWith("## ")) {
      const m = /^## (\S+) — (\d{4}-\d{2}-\d{2})$/.exec(line);
      release = m
        ? { version: m[1]!, date: m[2]!, intro: [], groups: [] }
        : line === "## Unreleased"
          ? { version: null, date: null, intro: [], groups: [] }
          : null;
      if (release) raws.push(release);
      entries = null;
    } else if (!release) continue;
    else if (line.startsWith("### ")) {
      const kind = line.slice(4) as ChangeKind;
      entries = CHANGE_KINDS.includes(kind) ? [] : null;
      if (entries) release.groups.push({ kind, entries });
    } else if (line.startsWith("- ") && entries) entries.push(line.slice(2));
    else if (/^\s+\S/.test(line) && entries?.length) entries[entries.length - 1] += ` ${line.trim()}`;
    else if (line && !entries && !release.groups.length && !line.startsWith("<!--")) release.intro.push(line);
  }
  return raws
    .map((r) => ({
      version: r.version,
      date: r.date,
      intro: inline(r.intro.join(" ")),
      groups: r.groups
        .filter((g) => g.entries.length)
        .map((g) => ({ kind: g.kind, entries: g.entries.map(inline) })),
    }))
    .filter((r) => r.version !== null || r.groups.length);
}

/**
 * The section the board runs, as its id on /release-notes: `v0.1.0` for that release, or
 * `unreleased` for a build after the last tag (`0.1.0+54.g2fc237e`, scripts/build-version.mjs)
 * or a development build, which carry the changes not released yet. `null` when no section fits.
 */
export function runningSection(version: string, releases: Release[]): string | null {
  const v = version.replace(/^v/, "");
  if (releases.some((r) => r.version === v)) return `v${v}`;
  const ahead = v.includes("+") || v.startsWith("0.0.0-dev");
  return ahead && releases.some((r) => r.version === null) ? "unreleased" : null;
}

const INLINE = /`([^`]+)`|\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)|(?<![\w&/])#(\d+)\b/g;

/** An entry's Markdown, as the few pieces a changelog uses. */
export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(INLINE)) {
    if (m.index > at) out.push({ kind: "text", text: text.slice(at, m.index) });
    if (m[1] !== undefined) out.push({ kind: "code", text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: "strong", text: m[2] });
    else if (m[3] !== undefined) out.push({ kind: "link", text: m[3], href: absolute(m[4]!) });
    else out.push({ kind: "link", text: `#${m[5]}`, href: `${REPO}/pull/${m[5]}` });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}

/** Links in the changelog are relative to the repository. */
function absolute(href: string): string {
  return /^[a-z]+:/i.test(href) ? href : `${REPO}/blob/main/${href.replace(/^\.\//, "")}`;
}

/** A release as a BBCode post, for the demo board's Release notes forum. */
export function releaseBbcode(release: Release): string {
  const text = (pieces: Inline[]) =>
    pieces
      .map((p) =>
        p.kind === "code"
          ? `[i]${p.text}[/i]`
          : p.kind === "strong"
            ? `[b]${p.text}[/b]`
            : p.kind === "link"
              ? `[url=${p.href}]${p.text}[/url]`
              : p.text,
      )
      .join("");
  const parts: string[] = [];
  if (release.intro.length) parts.push(text(release.intro));
  for (const g of release.groups)
    parts.push(`[b]${g.kind}[/b]\n[list]\n${g.entries.map((e) => `[*]${text(e)}`).join("\n")}\n[/list]`);
  return parts.join("\n\n");
}

/** The releases this build carries. */
export const RELEASES: Release[] = parseChangelog(source);
