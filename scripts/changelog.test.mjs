// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test scripts/changelog.test.mjs (CI runs it with the changelog check).
import assert from "node:assert/strict";
import { test } from "node:test";
import { compare, next, notes, parse } from "./changelog.mjs";

const file = (unreleased, released = "## 0.1.0 — 2026-11-19\n\n### Added\n\n- The board (#1)\n") =>
  `# Changelog\n\n## Unreleased\n\n${unreleased}\n${released}`;

test("a well-formed file has no problems", () => {
  const { problems, sections } = parse(file("### Fixed\n\n- A bug (#2)\n  that wraps\n"));
  assert.deepEqual(problems, []);
  assert.deepEqual(sections[0].kinds.get("Fixed"), ["A bug (#2) that wraps"]);
});

test("only Fixed and Security make a patch", () => {
  assert.equal(next(parse(file("### Fixed\n\n- A (#2)\n\n### Security\n\n- B (#3)\n")).sections), "0.1.1");
});

test("anything else makes a minor, and breaking changes too before 1.0", () => {
  assert.equal(next(parse(file("### Added\n\n- A (#2)\n")).sections), "0.2.0");
  assert.equal(next(parse(file("### Fixed\n\n- **Breaking** A (#2)\n")).sections), "0.2.0");
});

test("from 1.0, a breaking change makes a major", () => {
  const released = "## 1.2.3 — 2026-12-01\n\n### Fixed\n\n- X (#9)\n";
  assert.equal(next(parse(file("### Changed\n\n- **Breaking** A (#2)\n", released)).sections), "2.0.0");
});

test("the next version counts from the last stable release, not a pre-release", () => {
  const released =
    "## 0.2.0-rc.1 — 2026-12-01\n\n### Added\n\n- X (#9)\n\n## 0.1.0 — 2026-11-19\n\n### Added\n\n- Y (#1)\n";
  assert.equal(next(parse(file("### Added\n\n- A (#2)\n", released)).sections), "0.2.0");
});

test("an empty Unreleased section has nothing to release", () => {
  assert.throws(() => next(parse(file("")).sections), /nothing to release/);
});

test("problems: unknown kinds, bad headings, versions out of order", () => {
  const bad = file("### Improved\n\n- A\n", "## 0.1.0 — 2026-11-19\n\n## 0.2.0 — 2026-11-20\n\n## v0.3\n");
  const { problems } = parse(bad);
  assert.ok(problems.some((p) => p.includes("`### Improved`")));
  assert.ok(problems.some((p) => p.includes("newest first")));
  assert.ok(problems.some((p) => p.includes("version heading")));
});

test("notes are the version's section without its heading", () => {
  assert.equal(notes(parse(file("")).sections, "0.1.0"), "### Added\n\n- The board (#1)\n");
});

test("semver order puts a pre-release before its release", () => {
  assert.ok(compare("1.0.0-rc.1", "1.0.0") < 0);
  assert.ok(compare("0.10.0", "0.9.9") > 0);
});
