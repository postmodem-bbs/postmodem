// SPDX-License-Identifier: AGPL-3.0-or-later
// node --test scripts/dco.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { isSignedOff } from "./dco.mjs";

const DEPENDABOT = "49699333+dependabot[bot]@users.noreply.github.com";
const botMessage = "Bump x from 1 to 2\n\nSigned-off-by: dependabot[bot] <support@github.com>\n";

test("a person's commit needs a sign-off with the author's own e-mail", () => {
  assert.ok(isSignedOff("Fix\n\nSigned-off-by: Ann <ann@example.org>\n", "ann@example.org"));
  assert.ok(!isSignedOff("Fix\n\nSigned-off-by: Bob <bob@example.org>\n", "ann@example.org"));
  assert.ok(!isSignedOff("Fix\n", "ann@example.org"));
  assert.ok(!isSignedOff("Fix\n\n# Signed-off-by: Ann <ann@example.org>\n", "ann@example.org"));
});

test("a person's commit can't borrow the bot exemption", () => {
  assert.ok(!isSignedOff(botMessage, "ann@example.org"));
  assert.ok(!isSignedOff(botMessage, "ann@example.org", "dependabot[bot]"));
});

test("a Dependabot commit needs a sign-off, under any address", () => {
  assert.ok(isSignedOff(botMessage, DEPENDABOT));
  assert.ok(isSignedOff(botMessage, DEPENDABOT, "dependabot[bot]"));
  assert.ok(!isSignedOff("Bump x from 1 to 2\n", DEPENDABOT, "dependabot[bot]"));
});

test("in CI a bot-authored commit passes only in the bot's own pull request", () => {
  assert.ok(!isSignedOff(botMessage, DEPENDABOT, "someone"));
});

test("only listed bots are exempt", () => {
  assert.ok(!isSignedOff(botMessage, "41898282+github-actions[bot]@users.noreply.github.com"));
  assert.ok(!isSignedOff(botMessage, "constructor"));
});
