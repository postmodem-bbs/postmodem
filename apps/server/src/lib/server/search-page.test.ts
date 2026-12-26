// SPDX-License-Identifier: AGPL-3.0-or-later
// /search.php's load (#143): what each address answers, against a real board.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type SearchFilter, searchesPerMinute, type User, VISIT_GAP_MS } from "@postmodem/core";
import { isRedirect } from "@sveltejs/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "../../routes/account/export/+server.ts";
import { load } from "../../routes/search.php/+page.server.ts";
import { type AppContext, createContext } from "./bootstrap.ts";
import { rebuildSearch } from "./search.ts";
import type { SearchResults } from "./search-results.ts";

describe("/search.php", () => {
  const saved = { ...process.env };
  let ctx: AppContext;
  let ann: User;
  let open: { id: number };
  let secret: { id: number };
  beforeEach(async () => {
    process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-search-"));
    process.env.POSTMODEM_LOG_LEVEL = "error";
    ctx = await createContext({ migrate: true });
    const { repos } = ctx.db;
    ann = await repos.users.create({ username: "Ann", email: null, createdAt: 1000, lastSeenAt: 5000 });
    open = await repos.nodes.create({ parentId: null, kind: "forum", title: "Open" });
    secret = await repos.nodes.create({ parentId: null, kind: "forum", title: "Secret" });
    await repos.grants.create((await repos.roles.byKey("core:hidden"))!.id, { type: "everyone" }, secret.id);
    for (const [nodeId, title, at] of [
      [open.id, "Old", 2000],
      [open.id, "New", 6000],
      [secret.id, "Hidden", 7000],
    ] as const) {
      const t = await repos.topics.create({ nodeId, title, authorId: ann.id });
      const source = "amiga";
      await repos.posts.create({
        topicId: t.id,
        authorId: ann.id,
        source,
        format: "bbcode-phpbb2",
        createdAt: at,
      });
      await repos.topics.recount(t.id);
    }
    await rebuildSearch(repos);
  });
  afterEach(async () => {
    await ctx.db.close();
    process.env = { ...saved };
  });

  async function get(query: string, user: User | null = null) {
    const headers: Record<string, string> = {};
    const event = {
      url: new URL(`http://board/search.php?${query}`),
      locals: { ctx, user, perms: await ctx.permissions(user?.id ?? null), locale: "en" },
      getClientAddress: () => "192.0.2.1",
      setHeaders: (h: Record<string, string>) => void Object.assign(headers, h),
    };
    try {
      const data = await load(event as unknown as Parameters<typeof load>[0]);
      if (!data) throw new Error("no data");
      const results = data.results as SearchResults | null;
      return { data, headers, titles: results?.topics?.map((t) => t.title) };
    } catch (e) {
      if (isRedirect(e)) return { redirect: [e.status, e.location] };
      throw e;
    }
  }

  it("sends guests to sign in for the members' shortcuts, and back to them", async () => {
    for (const id of ["newposts", "egosearch"])
      for (const extra of [
        "",
        "&start=25",
        "&redirect=//evil.example",
        "&x=%0d%0aSet-Cookie:a",
        "&search_id=//evil",
      ])
        expect((await get(`search_id=${id}${extra}`)).redirect).toEqual([
          303,
          `/login.php?redirect=%2Fsearch.php%3Fsearch_id%3D${id}`,
        ]);
    expect((await get("search_id=unanswered")).titles).toEqual(["New", "Old"]);
  });

  it("answers the shortcuts whatever else is asked", async () => {
    expect(await get("search_id=newposts", ann)).toMatchObject({
      titles: ["New"],
      data: { shortcut: "newposts", since: 5000, results: { total: 1, more: null } },
      headers: { "x-robots-tag": "noindex" },
    });
    expect((await get("search_id=egosearch", ann)).titles).toEqual(["New", "Old"]);
    for (const id of ["newposts", "egosearch", "unanswered"]) {
      const plain = await get(`search_id=${id}`, ann);
      const loaded = await get(
        `search_id=${id}&search_keywords=zzz&search_author=nobody&search_forum=99&search_time=1&show_results=posts&sort_by=2&sort_dir=ASC`,
        ann,
      );
      expect(loaded.data?.results).toEqual(plain.data?.results);
      expect(plain.data?.problem).toBeNull();
    }
  });

  it("gives packages' filters to the search, and the address only when it is one", async () => {
    const asked: string[] = [];
    const filter = "test:filter" as unknown as SearchFilter;
    const filters = (params: URLSearchParams) => {
      asked.push(params.toString());
      return [filter];
    };
    vi.spyOn(ctx.packages, "searchContributions").mockReturnValue([["test", { version: 1, filters }]]);
    const query = vi.spyOn(ctx.externalSearch ?? ctx.db.repos.search, "query").mockResolvedValue([]);
    await get("search_keywords=amiga&solved=1");
    expect(asked).toEqual(["search_keywords=amiga&solved=1"]);
    expect(query.mock.lastCall?.[0].filters).toEqual([filter]);
    for (const id of ["egosearch", "newposts", "unanswered"]) {
      asked.length = 0;
      await get(`search_id=${id}&solved=1&start=5`, ann);
      expect(asked.filter(Boolean), id).toEqual([]);
    }
    // "Your posts" is a search of posts, so the filters themselves still apply to it.
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.lastCall?.[0]).toMatchObject({ authorId: ann.id, filters: [filter] });
  });

  it("shows the first page for a start that isn't a number", async () => {
    for (const start of ["1e999", "Infinity", "-Infinity", "NaN"])
      expect((await get(`search_keywords=amiga&start=${start}`)).data?.results).toMatchObject({
        start: 0,
        total: 2,
        posts: [expect.anything(), expect.anything()],
      });
  });

  it("answers old links", async () => {
    for (const user of [null, ann])
      expect((await get("search_id=lastvisit&start=15", user)).redirect).toEqual([
        301,
        "/search.php?search_id=newposts",
      ]);
    for (const id of ["1903474214", "nonsense", "%27%20or%201=1"])
      expect(await get(`search_id=${id}`)).toMatchObject({
        data: { problem: "expired", results: null },
        headers: { "x-robots-tag": "noindex" },
      });
    // With words or an author there is something to search for.
    expect((await get("search_id=1903474214&search_author=Ann")).data?.results?.total).toBe(2);
    expect((await get("search_id=1&search_keywords=amiga")).data?.results?.total).toBe(2);
    expect((await get("search_author=Ann&search_forum=-1&sid=0123")).data?.results?.total).toBe(2);
  });

  it("needs words or an author, and says which is wrong", async () => {
    expect((await get("")).data).toMatchObject({ problem: null, results: null });
    expect((await get("")).headers).toEqual({});
    expect((await get("search_author=Ann")).data?.results?.total).toBe(2);
    expect((await get("search_keywords=a")).data?.problem).toBe("terms");
    // Not all of Ann's posts, as if no words had been given.
    expect((await get("search_keywords=a&search_author=Ann")).data?.problem).toBe("terms");
    expect((await get("search_keywords=amiga&search_author=nobody")).data?.problem).toBe("author");
    expect(
      (await get("search_keywords=amiga&search_time=9e9&sort_by=1;drop&sort_dir=x&start=1e99")).data,
    ).toMatchObject({ problem: null, results: { total: 2, start: 0 } });
  });

  it("answers a hidden forum exactly as one that doesn't exist", async () => {
    for (const rest of [
      "search_keywords=amiga",
      "search_author=Ann",
      "search_keywords=amiga&show_results=topics",
    ]) {
      const body = async (forum: number) =>
        JSON.stringify(await get(`${rest}&search_forum=${forum}`)).replace(`"forum":${forum}`, '"forum":X');
      expect(await body(secret.id)).toBe(await body(987_654));
      expect(await body(secret.id)).not.toContain("Secret");
      expect((await get(`${rest}&search_forum=${open.id}`)).data?.results?.total).toBe(2);
    }
  });

  it("has the end of the last visit in the member's own export", async () => {
    await ctx.db.repos.users.seen(ann.id, 5000 + 86_400_000, VISIT_GAP_MS);
    const user = (await ctx.db.repos.users.get(ann.id))!;
    const event = { locals: { ctx, user, locale: "en" } } as unknown as Parameters<typeof GET>[0];
    const { account } = (await (await GET(event)).json()) as { account: Record<string, unknown> };
    expect(account).toMatchObject({
      lastSeen: new Date(5000 + 86_400_000).toISOString(),
      lastVisit: new Date(5000).toISOString(),
    });
  });

  it("counts every search and shortcut against the limit", async () => {
    await ctx.settings.set(searchesPerMinute, 1);
    for (const query of [
      "search_id=unanswered",
      "search_id=newposts",
      "search_id=egosearch",
      "search_author=Ann",
    ]) {
      await ctx.throttles.search.reset("192.0.2.1");
      expect((await get(query, ann)).data?.problem, query).toBeNull();
      await get(query, ann);
      expect((await get(query, ann)).data, query).toMatchObject({ problem: "throttled", results: null });
    }
    // A look at the empty form is free.
    expect((await get("", ann)).data?.problem).toBeNull();
  });
});
