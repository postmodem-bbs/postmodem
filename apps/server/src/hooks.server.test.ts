// SPDX-License-Identifier: AGPL-3.0-or-later
// Which requests who's online counts (#142, ADR 0033): the hook itself, on a real board, with
// SvelteKit's answers stood in for.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Place, startSession } from "@postmodem/core";
import type { RequestEvent } from "@sveltejs/kit";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { handle } from "./hooks.server.ts";
import { type AppContext, createContext } from "./lib/server/bootstrap.ts";

const saved = { ...process.env };
let ctx: AppContext;
const logged: string[] = [];
const write = process.stdout.write;
beforeAll(async () => {
  process.stdout.write = ((chunk: string) => void logged.push(String(chunk))) as never;
  process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-hooks-"));
  process.env.POSTMODEM_LOG_LEVEL = "debug";
  ctx = await createContext({ migrate: true });
  globalThis.__postmodem = Promise.resolve(ctx);
});
afterAll(async () => {
  process.stdout.write = write;
  await ctx.db.close();
  globalThis.__postmodem = undefined;
  process.env = { ...saved };
});
beforeEach(() => ctx.db.kysely.deleteFrom("onlineGuests").execute());

interface Ask {
  path?: string;
  route?: string | null;
  method?: string;
  headers?: Record<string, string>;
  cookie?: string;
  ip?: string;
  data?: boolean;
  place?: Place;
  answer?: () => Response;
}
const html = (status = 200) => new Response("<p>", { status, headers: { "content-type": "text/html" } });
const json = (body: string) => () => new Response(body, { headers: { "content-type": "application/json" } });

async function ask(a: Ask = {}): Promise<Response> {
  const url = new URL(a.path ?? "/", "http://localhost:8080");
  const event = {
    url,
    request: new Request(url, { method: a.method ?? "GET", headers: a.headers ?? {} }),
    route: { id: a.route === undefined ? "/" : a.route },
    locals: {},
    params: {},
    isDataRequest: a.data ?? false,
    isSubRequest: false,
    getClientAddress: () => a.ip ?? "203.0.113.5",
    cookies: {
      get: (name: string) => (name === "pm_session" ? a.cookie : undefined),
      set() {},
      delete() {},
      getAll: () => [],
    },
  } as unknown as RequestEvent;
  return handle({
    event,
    resolve: async (e: RequestEvent) => {
      if (a.place) e.locals.place = a.place;
      return a.answer?.() ?? html();
    },
  } as never);
}
const guests = async () => {
  await ctx.online.flush();
  const now = Date.now();
  return (await ctx.db.repos.online.summary(now - 600_000, now)).guests;
};

it("counts a guest who was served a page, or its data", async () => {
  await ask();
  expect(await guests()).toBe(1);
  await ask({ ip: "203.0.113.6", data: true, answer: json('{"type":"data","nodes":[{"type":"skip"}]}') });
  expect(await guests()).toBe(2);
});

it("counts nobody for errors, redirects, posts, files, health checks, API answers and prefetches", async () => {
  const asks: Record<string, Ask> = {
    "made-up path": { path: "/wp-login.php", route: null, answer: () => html(404) },
    "404": { route: "/-/topic/[ref]", answer: () => html(404) },
    "403": { route: "/memberlist.php", answer: () => html(403) },
    redirect: { answer: () => new Response(null, { status: 301, headers: { location: "/" } }) },
    post: { method: "POST" },
    head: { method: "HEAD" },
    api: { route: "/unread", answer: json("{}") },
    healthz: { path: "/healthz" },
    readyz: { path: "/readyz" },
    prefetch: { headers: { "sec-purpose": "prefetch;prerender" } },
    "refused, as page data": {
      data: true,
      answer: json('{"type":"data","nodes":[{"type":"skip"},{"type":"error","error":{"status":403}}]}'),
    },
    "moved, as page data": {
      data: true,
      answer: json('{"type":"redirect","status":301,"location":"/"}'),
    },
  };
  for (const [what, a] of Object.entries(asks)) {
    await ask(a);
    expect(await guests(), what).toBe(0);
  }
});

it("a member's text can't pass a page off as refused", async () => {
  const body = JSON.stringify({ type: "data", nodes: [{ type: "data", data: ['{"type":"error"'] }] });
  await ask({ data: true, answer: json(body) });
  expect(await guests()).toBe(1);
});

it("doesn't count a banned address", async () => {
  const ban = await ctx.db.repos.bans.create({
    kind: "ip",
    value: "203.0.113.66",
    reason: "",
    createdBy: null,
    expiresAt: null,
  });
  ctx.invalidateBans();
  expect((await ask({ ip: "203.0.113.66" })).status).toBe(403);
  expect(await guests()).toBe(0);
  await ctx.db.repos.bans.remove(ban.id);
  ctx.invalidateBans();
});

it("a made-up session cookie is one guest and makes no session", async () => {
  for (const c of ["A", "B"]) await ask({ cookie: c.repeat(43) });
  expect(await guests()).toBe(1);
  expect(await ctx.db.kysely.selectFrom("sessions").select("id").execute()).toEqual([]);
});

it("records a member's page once served, and isn't moved by a refused one, a post or a prefetch", async () => {
  const user = await ctx.db.repos.users.create({ username: "Ola", email: null, status: "active" });
  const { token } = await startSession(ctx.db.repos, user.id, { userAgent: "", ip: "" });
  const where = async () => {
    await ctx.online.flush();
    const now = Date.now();
    return (await ctx.db.repos.online.places([user.id], now - 600_000, now)).get(user.id);
  };
  const read: Ask = { cookie: token, route: "/-/topic/[ref]", place: { kind: "topic", id: 7 } };
  await ask(read);
  expect(await where()).toEqual({ kind: "topic", id: 7 });
  const elsewhere: Ask[] = [
    { route: "/search.php", answer: () => html(404) },
    { route: "/memberlist.php", answer: () => html(403) },
    { route: "/search.php", method: "POST" },
    { route: "/search.php", headers: { "sec-purpose": "prefetch" } },
    { route: "/-/topic/[ref]" }, // its load never let the member in
    { route: "/smilies", data: true, answer: json('{"type":"data","nodes":[]}') },
  ];
  for (const a of elsewhere) {
    await ask({ ...a, cookie: token });
    expect(await where(), JSON.stringify(a)).toEqual({ kind: "topic", id: 7 });
  }
  await sleep(2);
  await ask({ cookie: token, route: "/privmsg.php" });
  expect(await where()).toEqual({ kind: "other", id: null });
  expect(await guests()).toBe(0);
});

it("never logs a guest's address", () => {
  expect(logged.join("")).not.toMatch(/203\.0\.113/);
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

it("a banned address can still unsubscribe from the board's e-mails, signed out, and nothing else", async () => {
  const { repos } = ctx.db;
  const ban = await repos.bans.create({
    kind: "ip",
    value: "198.51.100.9",
    reason: "",
    createdBy: null,
    expiresAt: null,
  });
  ctx.invalidateBans();
  try {
    const u = await repos.users.create({ username: "banned-ip", email: null });
    const { token } = await startSession(repos, u.id, { userAgent: "", ip: "198.51.100.9" });
    const from = { ip: "198.51.100.9", cookie: token };
    let seen: unknown = "not asked";
    const look = { ...from, answer: () => html() };
    expect((await ask({ ...look, path: "/account", route: "/account" })).status).toBe(403);
    expect((await ask({ ...look, path: "/unsubscribe", route: "/" })).status).toBe(403);
    const url = new URL("http://localhost:8080/unsubscribe");
    const response = await handle({
      event: {
        url,
        request: new Request(url),
        route: { id: "/unsubscribe" },
        locals: {},
        params: {},
        isDataRequest: false,
        isSubRequest: false,
        getClientAddress: () => from.ip,
        cookies: {
          get: (n: string) => (n === "pm_session" ? token : undefined),
          set() {},
          delete() {},
          getAll: () => [],
        },
      },
      resolve: async (e: RequestEvent) => {
        seen = e.locals.user;
        return html();
      },
    } as never);
    expect(response.status).toBe(200);
    expect(seen).toBeNull();
  } finally {
    await repos.bans.remove(ban.id);
    ctx.invalidateBans();
  }
});
