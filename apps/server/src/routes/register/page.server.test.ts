// SPDX-License-Identifier: AGPL-3.0-or-later
// /register and the minimum age (#192, ADR 0027): the server decides, whatever the form sends.
import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  authenticate,
  type MinimumAge,
  minimumAge,
  registrationInviteOnly,
  verifyEmailOnRegistration,
} from "@postmodem/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AppContext, createContext, readConfig } from "#lib/server/bootstrap.ts";
import { type Challenge, encodeAnswer } from "#lib/server/captcha.ts";
import { GET as exportAccount } from "../account/export/+server.ts";
import { actions, load } from "./+page.server.ts";

const PASSWORD = "a long enough passphrase";
const INVITE = "an-invite-code";
const action = actions.default!;
let ctx: AppContext;
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "pm-register-"));
  const loaded = readConfig();
  loaded.config.dataDir = dir;
  loaded.config.databaseUrl = `sqlite://${join(dir, "board.db")}`;
  loaded.config.logLevel = "error";
  ctx = await createContext({ loaded, migrate: true });
  await ctx.settings.set(verifyEmailOnRegistration, false);
});
afterEach(async () => {
  await ctx.db.close();
  await rm(dir, { recursive: true, force: true });
});

/** Only the fields the page's code reads. */
const event = (extra: object) =>
  ({
    locals: { ctx, user: null, locale: "en" },
    url: new URL(`http://board/register?invite=${INVITE}`),
    cookies: { set: () => {} },
    getClientAddress: () => "192.0.2.1",
    ...extra,
  }) as unknown as Parameters<typeof action>[0] & Parameters<typeof load>[0];

const page = async () => (await load(event({}))) as { minimumAge: MinimumAge; challenge: Challenge };

function solve(c: Challenge) {
  for (let n = 0; n <= c.max; n++)
    if (createHash("sha256").update(`${c.salt}${n}`).digest("hex") === c.challenge) return encodeAnswer(c, n);
  throw new Error("no answer");
}

/** Sends the form with the age box as `age` (null: not ticked). A redirect means it registered. */
async function send(username: string, age: string | null) {
  const form = new FormData();
  form.set("captcha", solve((await page()).challenge));
  form.set("username", username);
  form.set("email", `${username}@example.org`);
  form.set("password", PASSWORD);
  form.set("rules", "on");
  if (age !== null) form.set("minimumAge", age);
  const request = new Request("http://board/register", { method: "POST", body: form });
  try {
    return await action(event({ request }));
  } catch (e) {
    return e as { status: number; location: string };
  }
}

const refused = (username: string, minimumAge: string) => ({
  status: 400,
  data: { errors: { minimumAge }, values: { username, email: `${username}@example.org` } },
});
const member = (username: string) => ctx.db.repos.users.byUsername(username);

describe("the minimum age at registration", () => {
  it("off: isn't asked, and nothing is kept even if a form sends one", async () => {
    expect((await page()).minimumAge).toBe(0);
    expect(await send("ann", "16")).toMatchObject({ status: 303 });
    expect(await member("ann")).toMatchObject({ confirmedAge: null, ageConfirmedAt: null });
  });

  it("on: refuses a missing or forged confirmation, and keeps what was typed", async () => {
    await ctx.settings.set(minimumAge, 16);
    expect((await page()).minimumAge).toBe(16);
    expect(await send("ann", null)).toMatchObject(refused("ann", "required"));
    for (const forged of ["", "on", "0", "13", "18", "99", "016", "16.0", "1e1", "-16", " 16", "NaN"])
      expect(await send("ann", forged), forged).toMatchObject(refused("ann", "changed"));
    expect(await member("ann")).toBeUndefined();
  });

  it("refuses the age a page showed before the setting changed", async () => {
    await ctx.settings.set(minimumAge, 13);
    const shown = String((await page()).minimumAge);
    await ctx.settings.set(minimumAge, 18);
    expect(await send("ann", shown)).toMatchObject(refused("ann", "changed"));
    expect(await member("ann")).toBeUndefined();
    // Lowered is a change too: the account would otherwise keep an age nobody was asked for.
    await ctx.settings.set(minimumAge, 13);
    expect(await send("ann", "18")).toMatchObject(refused("ann", "changed"));
  });

  it("keeps the age and when, exports both, and a raise later leaves the member alone", async () => {
    await ctx.settings.set(minimumAge, 13);
    const before = Date.now();
    expect(await send("ann", "13")).toMatchObject({ status: 303, location: "/?notice=welcome" });
    const ann = (await member("ann"))!;
    expect(ann.confirmedAge).toBe(13);
    expect(ann.ageConfirmedAt).toBeGreaterThanOrEqual(before);

    await ctx.settings.set(minimumAge, 18);
    const signedIn = await authenticate(ctx.db.repos, "ann", PASSWORD);
    expect(signedIn).toMatchObject({ ok: true, user: { confirmedAge: 13 } });

    const exported = async (user: unknown) => {
      const res = await exportAccount({ locals: { ctx, user, locale: "en" } } as unknown as Parameters<
        typeof exportAccount
      >[0]);
      return ((await res.json()) as { account: Record<string, unknown> }).account.minimumAgeConfirmed;
    };
    expect(await exported(ann)).toEqual({ age: 13, at: new Date(ann.ageConfirmedAt!).toISOString() });
    const cli = await ctx.db.repos.users.create({ username: "cli", email: null });
    expect(await exported(cli)).toBeNull();
  });

  it("applies with e-mail confirmation on", async () => {
    await ctx.settings.set(verifyEmailOnRegistration, true);
    await ctx.settings.set(minimumAge, 16);
    expect(await send("ann", null)).toMatchObject(refused("ann", "required"));
    expect(await send("ann", "16")).toMatchObject({ status: 303, location: "/verify?sent=1" });
    expect(await member("ann")).toMatchObject({ status: "pending", confirmedAge: 16 });
  });

  it("applies with an invite, and a refusal doesn't use the invite up", async () => {
    await ctx.settings.set(registrationInviteOnly, true);
    await ctx.settings.set(minimumAge, 16);
    const codeHash = createHash("sha256").update(INVITE).digest("hex");
    await ctx.db.repos.invites.create({ codeHash, note: "", usesLeft: 1, expiresAt: null, createdBy: null });
    expect(await send("ann", null)).toMatchObject(refused("ann", "required"));
    expect(await send("ann", "18")).toMatchObject(refused("ann", "changed"));
    expect(await ctx.db.repos.invites.usable(codeHash, Date.now())).toBeDefined();
    expect(await send("ann", "16")).toMatchObject({ status: 303 });
    expect(await ctx.db.repos.invites.usable(codeHash, Date.now())).toBeUndefined();
  });
});
