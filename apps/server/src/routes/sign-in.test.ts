// SPDX-License-Identifier: AGPL-3.0-or-later
// Each way of signing in stops the visitor counting as a guest before their session exists
// (#142, ADR 0033): the login, register, verify and reset actions on a real board.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hashPassword, issueEmailToken, verifyEmailOnRegistration } from "@postmodem/core";
import type { RequestEvent } from "@sveltejs/kit";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { type AppContext, createContext } from "#lib/server/bootstrap.ts";
import { encodeAnswer, issueChallenge, NO_JS_WAIT_MS } from "#lib/server/captcha.ts";
import { actions as login } from "./login.php/+page.server.ts";
import { actions as register } from "./register/+page.server.ts";
import { actions as reset } from "./reset/+page.server.ts";
import { actions as verify } from "./verify/+page.server.ts";

const PASSWORD = "a long enough passphrase";
const IP = "203.0.113.5";
const saved = { ...process.env };
let ctx: AppContext;
beforeAll(async () => {
  process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-sign-in-"));
  process.env.POSTMODEM_LOG_LEVEL = "error";
  ctx = await createContext({ migrate: true });
  await ctx.settings.set(verifyEmailOnRegistration, false);
});
afterAll(async () => {
  await ctx.db.close();
  process.env = { ...saved };
});

const guests = async () => {
  const now = Date.now();
  return (await ctx.db.repos.online.summary(now - 600_000, now)).guests;
};
const user = async (username: string, status: "active" | "pending" = "active") => {
  const u = await ctx.db.repos.users.create({ username, email: `${username}@example.org`, status });
  const { scheme, hash } = await hashPassword(PASSWORD);
  await ctx.db.repos.credentials.set(u.id, scheme, hash);
  return u;
};

type Action = (event: never) => unknown;
const ways: Record<string, () => Promise<{ action: Action; form: Record<string, string> }>> = {
  login: async () => {
    await user("Ola");
    return { action: login.login as Action, form: { login: "Ola", password: PASSWORD } };
  },
  register: async () => {
    const challenge = issueChallenge(`${ctx.config.secretKey}:captcha`, Date.now() - NO_JS_WAIT_MS - 1);
    return {
      action: register.default as Action,
      form: {
        username: "Kasia",
        email: "kasia@example.org",
        password: PASSWORD,
        rules: "on",
        captcha: encodeAnswer(challenge, null),
      },
    };
  },
  verify: async () => {
    const u = await user("Tom", "pending");
    return {
      action: verify.default as Action,
      form: { token: await issueEmailToken(ctx.db.repos, u.id, "verify-email") },
    };
  },
  reset: async () => {
    const u = await user("Mika");
    return {
      action: reset.set as Action,
      form: {
        token: await issueEmailToken(ctx.db.repos, u.id, "reset-password"),
        password: "another long one",
      },
    };
  },
};

it.each(Object.keys(ways))("%s: the guest is gone when the session is made", async (way) => {
  const { action, form } = await ways[way]!();
  ctx.online.visited({ sessionId: null, ip: IP, place: undefined, now: Date.now() });
  await ctx.online.flush();
  expect(await guests()).toBe(1);
  await new Promise((r) => setTimeout(r, 2)); // the later event wins

  const { sessions, online } = ctx.db.repos;
  // A slow save: the action has to wait for it.
  const saveGuests = online.saveGuests.bind(online);
  const slow = vi.spyOn(online, "saveGuests").mockImplementation(async (rows) => {
    await new Promise((r) => setTimeout(r, 30));
    await saveGuests(rows);
  });
  const create = sessions.create.bind(sessions);
  let atSession: number | undefined;
  const spy = vi.spyOn(sessions, "create").mockImplementation(async (s) => {
    atSession = await guests();
    await create(s);
  });
  const url = new URL("http://board/");
  const event = {
    url,
    request: new Request(url, { method: "POST", body: new URLSearchParams(form) }),
    cookies: { get: () => undefined, set() {}, delete() {} },
    getClientAddress: () => IP,
    locals: { ctx, user: null, locale: "en", requestContext: {} },
  } as unknown as RequestEvent;
  try {
    // Signed in: every one of them ends in a redirect.
    await expect(Promise.resolve(action(event as never))).rejects.toMatchObject({ status: 303 });
  } finally {
    spy.mockRestore();
    slow.mockRestore();
  }
  expect(atSession).toBe(0);
});
