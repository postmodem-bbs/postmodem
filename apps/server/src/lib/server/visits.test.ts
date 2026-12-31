// SPDX-License-Identifier: AGPL-3.0-or-later
// Visits through the real handle hook (#143, ADR 0034): what an open tab asks for by itself must
// not move what "new posts" counts from.
import { globSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { startSession, type User } from "@postmodem/core";
import type { RequestEvent } from "@sveltejs/kit";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { handle } from "../../hooks.server.ts";
import { load } from "../../routes/search.php/+page.server.ts";
import { type AppContext, createContext } from "./bootstrap.ts";
import type { SearchResults } from "./search-results.ts";
import { opensPage } from "./visits.ts";

const ROUTES = join(import.meta.dirname, "../../routes");
const at = (day: number, hour: number, minute = 0) => Date.UTC(2027, 0, day, hour, minute);

const saved = { ...process.env };
let ctx: AppContext;
let ola: User;
let token: string;
let forum: number;
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: at(1, 21) });
  process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-visits-"));
  process.env.POSTMODEM_LOG_LEVEL = "error";
  ctx = await createContext({ migrate: true });
  globalThis.__postmodem = Promise.resolve(ctx);
  ola = await ctx.db.repos.users.create({ username: "Ola", email: null, status: "active" });
  token = (await startSession(ctx.db.repos, ola.id, { userAgent: "", ip: "" })).token;
  forum = (await ctx.db.repos.nodes.create({ parentId: null, kind: "forum", title: "F" })).id;
});
afterEach(async () => {
  vi.useRealTimers();
  await ctx.db.close();
  globalThis.__postmodem = undefined;
  process.env = { ...saved };
});

/** A request of Ola's browser at a moment, through the hook. */
async function ask(
  now: number,
  route: string | null,
  path = route ?? "/",
  answer?: (e: RequestEvent) => unknown,
) {
  vi.setSystemTime(now);
  const url = new URL(path, "http://localhost:8080");
  const event = {
    url,
    request: new Request(url),
    route: { id: route },
    locals: {},
    params: {},
    getClientAddress: () => "192.0.2.1",
    setHeaders() {},
    cookies: {
      get: (name: string) => (name === "pm_session" ? token : undefined),
      set() {},
      delete() {},
      getAll: () => [],
    },
  } as unknown as RequestEvent;
  const resolve = async (e: RequestEvent) => {
    await answer?.(e);
    return new Response("");
  };
  await handle({ event, resolve } as never);
}
async function newPosts(now: number) {
  let titles: string[] | undefined;
  await ask(now, "/search.php", "/search.php?search_id=newposts", async (e) => {
    const data = await load(e as unknown as Parameters<typeof load>[0]);
    titles = (data?.results as SearchResults | null)?.topics?.map((t) => t.title);
  });
  return titles;
}
async function topic(title: string, createdAt: number) {
  const { repos } = ctx.db;
  const t = await repos.topics.create({ nodeId: forum, title, authorId: null, authorName: "Tom", createdAt });
  const source = "x";
  await repos.posts.create({
    topicId: t.id,
    authorId: null,
    authorName: "Tom",
    source,
    format: "bbcode-phpbb2",
    createdAt,
  });
  await repos.topics.recount(t.id);
}
const seen = async () => (await ctx.db.repos.users.get(ola.id))?.lastSeenAt;
const sessionSeen = async () => (await ctx.db.repos.sessions.listForUser(ola.id))[0]?.lastSeenAt;

it("lists a post written before an idle tab's request in the night", async () => {
  await topic("Read", at(1, 21, 30));
  await ask(at(1, 22), "/");
  await topic("Midnight", at(2, 0));
  for (const route of ["/x/header", "/x/stream"]) await ask(at(2, 3), route);
  // The tab keeps its session, and with it "online now", but Ola wasn't there.
  expect(await sessionSeen()).toBe(at(2, 3));
  expect(await seen()).toBe(at(1, 22));
  // A header update just before the page doesn't hide that a visit starts with it.
  await ask(at(2, 7, 58), "/x/header");
  expect(await newPosts(at(2, 8))).toEqual(["Midnight"]);
  expect(await seen()).toBe(at(2, 8));
  // The same list for the rest of this visit, and an empty one on the next.
  await ask(at(2, 8, 30), "/");
  expect(await newPosts(at(2, 8, 50))).toEqual(["Midnight"]);
  expect(await newPosts(at(2, 12))).toEqual([]);
});

it("counts only pages, whatever else a page loads", async () => {
  await ask(at(1, 22), "/");
  const others = ["/x/[pkg]/c/[name]", "/theme/[id].css", "/avatars/[...path]", "/mentions", null];
  for (const [i, route] of others.entries()) {
    await ask(at(2, i), route, "/");
    expect(await seen(), String(route)).toBe(at(1, 22));
  }
});

it("knows every route that isn't a page", () => {
  const routes = (pattern: string) =>
    new Set(globSync(`**/${pattern}`, { cwd: ROUTES }).map((f) => `/${dirname(f)}`.replace(/^\/\.$/, "/")));
  const pages = routes("+page{.svelte,.ts,.server.ts}");
  const request = new Request("http://localhost/");
  const counts = (id: string) =>
    opensPage({ route: { id }, request } as Pick<RequestEvent, "route" | "request">);
  expect(pages.size).toBeGreaterThan(20);
  expect([...pages].filter((id) => !counts(id))).toEqual([]);
  expect([...routes("+server.ts")].filter((id) => !pages.has(id) && counts(id))).toEqual([]);
});

it("believes a browser that says it only reads ahead", () => {
  const route = { id: "/" } as const;
  for (const header of ["sec-purpose", "purpose"]) {
    const request = new Request("http://localhost/", { headers: { [header]: "prefetch;prerender" } });
    expect(opensPage({ route, request }), header).toBe(false);
  }
});
