// SPDX-License-Identifier: AGPL-3.0-or-later
// /unsubscribe (#146, ADR 0036): what the link can do, and what it can't.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boardMail, massMailAudience, type User } from "@postmodem/core";
import { afterEach, beforeEach, expect, it } from "vitest";
import { type AppContext, createContext } from "#lib/server/bootstrap.ts";
import { eraseMember } from "#lib/server/members.ts";
import { unsubscribeLink } from "#lib/server/unsubscribe.ts";
import { actions, load } from "./+page.server.ts";

const saved = { ...process.env };
let ctx: AppContext;
let ann: User;
let headers: Record<string, string>;
const event = (link: string) =>
  ({
    url: new URL(link),
    locals: { ctx, user: null },
    setHeaders: (h: object) => Object.assign(headers, h),
  }) as never;
const stored = () => ctx.db.kysely.selectFrom("userPreferences").select(["userId", "key", "value"]).execute();

beforeEach(async () => {
  process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-unsubscribe-"));
  process.env.POSTMODEM_LOG_LEVEL = "error";
  ctx = await createContext({ migrate: true });
  ann = await ctx.db.repos.users.create({ username: "ann", email: "ann@example.org" });
  headers = {};
});
afterEach(async () => {
  await ctx.db.close();
  process.env = { ...saved };
});

it("opening the link changes nothing and names nobody; the post opts out", async () => {
  const link = unsubscribeLink(ctx.config, ann.id);
  expect(await load(event(link))).toEqual({ valid: true });
  expect(headers).toMatchObject({ "cache-control": "no-store" });
  expect(await stored()).toEqual([]);
  expect((await massMailAudience(ctx.db.repos, null)).recipients).toBe(1);

  expect(await actions.default!(event(link))).toEqual({ done: true });
  expect(await actions.default!(event(link))).toEqual({ done: true });
  expect(await stored()).toEqual([{ userId: ann.id, key: "core.boardMail", value: "false" }]);
  expect((await ctx.platform.preferences.forReader(ann.id, undefined)).get(boardMail)).toBe(false);
  expect((await massMailAudience(ctx.db.repos, null)).recipients).toBe(0);

  // Switched on again on /account, the member counts again.
  await ctx.platform.preferences.set(ann.id, boardMail.key, true);
  expect((await massMailAudience(ctx.db.repos, null)).recipients).toBe(1);
});

it("a made-up or changed link does nothing", async () => {
  const other = unsubscribeLink(ctx.config, 999).replace("token=999", `token=${ann.id}`);
  for (const link of ["http://b/unsubscribe", `http://b/unsubscribe?token=${ann.id}`, other]) {
    expect(await load(event(link))).toEqual({ valid: false });
    expect(await actions.default!(event(link))).toMatchObject({ status: 400 });
  }
  expect(await stored()).toEqual([]);
});

it("an erased account answers the same and gets nothing written back", async () => {
  const link = unsubscribeLink(ctx.config, ann.id);
  await eraseMember(ctx, ann, ann.id);
  expect(await actions.default!(event(link))).toEqual({ done: true });
  expect(await stored()).toEqual([]);
});
