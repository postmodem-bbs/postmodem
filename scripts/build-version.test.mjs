// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test scripts/build-version.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildVersion, fromDescribe } from "./build-version.mjs";

test("a release tag is the version itself", () => {
  assert.equal(fromDescribe("v0.1.0-0-g2fc237e\n"), "0.1.0");
  assert.equal(fromDescribe("v1.0.0-rc.1-0-gabc1234"), "1.0.0-rc.1");
});

test("commits after a tag are build metadata, so the version still names the release", () => {
  assert.equal(fromDescribe("v0.1.0-54-g2fc237e"), "0.1.0+54.g2fc237e");
  assert.equal(fromDescribe("v0.1.0-54-g2fc237e-dirty"), "0.1.0+54.g2fc237e.dirty");
  assert.equal(fromDescribe("v0.1.0-0-g2fc237e-dirty"), "0.1.0+dirty");
});

test("anything that isn't a release tag gives no version", () => {
  assert.equal(fromDescribe("2fc237e"), null);
  assert.equal(fromDescribe("nightly-3-g2fc237e"), null);
});

test("this checkout has a version and a full revision", () => {
  const v = buildVersion();
  assert.ok(v);
  assert.match(v.revision, /^[0-9a-f]{40}$/);
  assert.match(v.version, /^\d+\.\d+\.\d+/);
});
