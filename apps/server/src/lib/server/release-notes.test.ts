// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { inline, parseChangelog, RELEASES, releaseBbcode, runningSection } from "./release-notes.ts";

const SAMPLE = `# Changelog

Intro of the file.

## Unreleased

## 0.2.0 — 2026-12-01

### Added

- A \`postmodem demo\` command, and **Breaking**: something
  else on a wrapped line (#12).

### Fixed

- See [the guide](docs/guide/install.md).

## 0.1.0 — 2026-11-19

The first beta.

### Added

- Postmodem 0.1.0.
`;

describe("parseChangelog", () => {
  const releases = parseChangelog(SAMPLE);

  it("reads released versions newest first and skips an empty Unreleased", () => {
    expect(releases.map((r) => [r.version, r.date])).toEqual([
      ["0.2.0", "2026-12-01"],
      ["0.1.0", "2026-11-19"],
    ]);
  });

  it("joins wrapped lines and keeps groups in order", () => {
    const [added, fixed] = releases[0]!.groups;
    expect(added!.kind).toBe("Added");
    expect(fixed!.kind).toBe("Fixed");
    expect(added!.entries[0]!.map((p) => p.text).join("")).toBe(
      "A postmodem demo command, and Breaking: something else on a wrapped line (#12).",
    );
  });

  it("keeps a version's intro", () => {
    expect(releases[1]!.intro).toEqual([{ kind: "text", text: "The first beta." }]);
  });

  it("includes Unreleased once it has entries", () => {
    const withNext = parseChangelog(
      SAMPLE.replace("## Unreleased\n", "## Unreleased\n\n### Fixed\n\n- A fix.\n"),
    );
    expect(withNext[0]!.version).toBeNull();
  });
});

describe("runningSection", () => {
  const unreleased = { version: null, date: null, intro: [], groups: [] };
  const released = { version: "0.1.0", date: "2026-11-19", intro: [], groups: [] };
  it("marks a release the board runs exactly", () => {
    expect(runningSection("0.1.0", [unreleased, released])).toBe("v0.1.0");
    expect(runningSection("v0.1.0", [unreleased, released])).toBe("v0.1.0");
  });
  it("marks Not released yet for a build after a tag or a development build", () => {
    expect(runningSection("0.1.0+54.g2fc237e", [unreleased, released])).toBe("unreleased");
    expect(runningSection("0.0.0-dev", [unreleased, released])).toBe("unreleased");
    expect(runningSection("0.0.0-dev+g2fc237e", [unreleased, released])).toBe("unreleased");
  });
  it("marks nothing when no section fits", () => {
    expect(runningSection("0.1.0+54.g2fc237e", [released])).toBeNull();
    expect(runningSection("0.2.0", [unreleased, released])).toBeNull();
  });
});

describe("inline", () => {
  it("turns code, bold, links and pull request numbers into pieces", () => {
    expect(inline("`a` **b** [c](docs/x.md) (#7) and&#8 x")).toEqual([
      { kind: "code", text: "a" },
      { kind: "text", text: " " },
      { kind: "strong", text: "b" },
      { kind: "text", text: " " },
      { kind: "link", text: "c", href: "https://github.com/postmodem-bbs/postmodem/blob/main/docs/x.md" },
      { kind: "text", text: " (" },
      { kind: "link", text: "#7", href: "https://github.com/postmodem-bbs/postmodem/pull/7" },
      { kind: "text", text: ") and&#8 x" },
    ]);
  });
});

describe("releaseBbcode", () => {
  it("writes a release as a post", () => {
    expect(releaseBbcode(parseChangelog(SAMPLE)[1]!)).toBe(
      "The first beta.\n\n[b]Added[/b]\n[list]\n[*]Postmodem 0.1.0.\n[/list]",
    );
  });
});

describe("the bundled changelog", () => {
  it("has at least the first beta", () => {
    expect(RELEASES.some((r) => r.version === "0.1.0")).toBe(true);
  });
});
