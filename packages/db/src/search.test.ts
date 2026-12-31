// SPDX-License-Identifier: AGPL-3.0-or-later
// The database's full-text index (M2 slice 6) on every engine.
import {
  deleteAccount,
  foldForSearch,
  type Repositories,
  SEARCH_RESULTS_MAX,
  type SearchHit,
  searchTerms,
} from "@postmodem/core";
import { sql } from "kysely";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "./database.ts";
import { openTestDatabase, testEngines } from "./testing.ts";

const ids = (hits: SearchHit[]) => hits.map((h) => h.postId);

describe("search terms", () => {
  it("fold Polish letters, drop punctuation and short words, and cap the count", () => {
    expect(foldForSearch("Zażółć GĘŚLĄ jaźń, Łódź!")).toBe("zazolc gesla jazn lodz");
    expect(searchTerms('a Łódź łódź "x" OR ) * 486')).toEqual(["lodz", "or", "486"]);
    expect(searchTerms("a b c d e f g h i j k l m n o p").length).toBe(0);
    expect(searchTerms("aa bb cc dd ee ff gg hh ii jj")).toHaveLength(8);
  });
});

describe.each(testEngines())("search on %s", (engine) => {
  let db: Database;
  let r: Repositories;
  beforeEach(async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    r = db.repos;
  });
  afterEach(async () => {
    await db.close();
  });

  it("queues one rebuild per search version across concurrent checks", async () => {
    expect(await r.search.scheduleRebuild("[]")).toBe(false);
    const scheduled = await Promise.all([r.search.scheduleRebuild("v1"), r.search.scheduleRebuild("v1")]);
    expect(scheduled.filter(Boolean)).toHaveLength(1);
    const job = await r.jobs.claim(["search.rebuild"], "worker", Date.now(), 120_000);
    expect(job?.payload).toEqual({ version: "v1" });
    expect(await r.search.scheduleRebuild("v2")).toBe(false);
    await r.search.finishRebuild("v1");
    await r.jobs.complete(job!.id, Date.now());
    expect(await r.search.scheduleRebuild("v1")).toBe(false);
    expect(await r.search.scheduleRebuild("v2")).toBe(true);
  });

  it("finds posts by every word, as prefixes, only in the given forums and public posts", async () => {
    const a = await r.nodes.create({ parentId: null, kind: "forum", title: "A" });
    const b = await r.nodes.create({ parentId: null, kind: "forum", title: "B" });
    const u = await r.users.create({ username: "u", email: null });
    const post = async (nodeId: number, title: string, body: string, at: number) => {
      const t = await r.topics.create({ nodeId, title, authorId: u.id });
      const p = await r.posts.create({
        topicId: t.id,
        authorId: u.id,
        source: body,
        format: "bbcode-phpbb2",
        createdAt: at,
      });
      await r.search.index([
        {
          postId: p.id,
          topicId: t.id,
          nodeId,
          authorId: u.id,
          createdAt: at,
          title: foldForSearch(title),
          body: foldForSearch(body),
        },
      ]);
      return p;
    };
    const p1 = await post(a.id, "Zasilacz AT", "Szukam zasilacza do 486 z Łodzi", 1000);
    const p2 = await post(a.id, "Karta graficzna", "Zasilacz też się przyda", 2000);
    const hidden = await post(b.id, "Zasilacz w ukrytym forum", "tajne", 3000);
    const q = async (text: string, nodeIds = [a.id], authorId?: number) =>
      ids(await r.search.query({ terms: searchTerms(text), nodeIds, authorId }));

    expect(await q("zasil")).toEqual([p2.id, p1.id]); // newest first, prefix match
    expect(await q("zasilacz 486")).toEqual([p1.id]); // every word
    // Diacritics don't matter either way: "łódź" and "lodz" both find "Łodzi".
    expect(await q("łódź")).toEqual([p1.id]);
    expect(await q("lodz")).toEqual([p1.id]);
    expect(await q("zasilacz", [a.id, b.id])).toEqual([hidden.id, p2.id, p1.id]);
    expect(await q("zasilacz", [])).toEqual([]);
    expect(await q("zasilacz", [a.id], 999)).toEqual([]);
    expect(await q("graficzna")).toEqual([p2.id]); // titles count

    expect(
      ids(
        await r.search.query({
          terms: ["zasil"],
          nodeIds: [a.id],
          filters: [{ field: "createdAt", op: "gte", value: 2000 }],
        }),
      ),
    ).toEqual([p2.id]);
    // A move to a private forum removes stale hits before the index has caught up.
    await r.topics.moveTo(p2.topicId, b.id);
    expect(await q("graficzna")).toEqual([]);
    await r.topics.moveTo(p2.topicId, a.id);

    // Deleted posts drop out; re-indexing replaces a document.
    await r.posts.setVisibility(p1.id, "core:deleted");
    expect(await q("486")).toEqual([]);
    await r.search.index([
      {
        postId: p2.id,
        topicId: p2.topicId,
        nodeId: a.id,
        authorId: u.id,
        createdAt: 2000,
        title: "nowy",
        body: "inny tekst",
      },
    ]);
    expect(await q("przyda")).toEqual([]);
    expect(await q("inny")).toEqual([p2.id]);
    // Nothing that looks like query syntax gets through.
    const bad = { terms: ['zas" OR "', "x)*"], nodeIds: [a.id] };
    expect(await r.search.query(bad)).toEqual([]);
    // … nor does a search by such words become one by its author alone.
    expect(await r.search.query({ ...bad, authorId: u.id })).toEqual([]);
    await r.search.clear();
    expect(await q("inny")).toEqual([]);
  });

  /** A topic with one indexed post; `reply` adds another. */
  async function topicWith(nodeId: number, title: string, body: string, at: number, authorId: number | null) {
    const t = await r.topics.create({ nodeId, title, authorId, createdAt: at });
    const p = await add(t.id, body, at, authorId, title);
    return { t, p };
  }
  async function add(topicId: number, body: string, at: number, authorId: number | null, title = "") {
    const p = await r.posts.create({
      topicId,
      authorId,
      authorName: authorId === null ? "Anonim" : "",
      source: body,
      format: "bbcode-phpbb2",
      createdAt: at,
    });
    const topic = await r.topics.recount(topicId);
    await r.search.index([
      {
        postId: p.id,
        topicId,
        nodeId: topic.nodeId,
        authorId,
        createdAt: at,
        title: foldForSearch(title),
        body: foldForSearch(body),
      },
    ]);
    return p;
  }
  const forum = (title: string) => r.nodes.create({ parentId: null, kind: "forum", title });

  it("finds posts with any of the words, once each, and from a moment on (#143)", async () => {
    const f = await forum("F");
    const u = await r.users.create({ username: "u", email: null });
    const { p: amiga } = await topicWith(f.id, "Amiga", "amiga amiga", 1000, u.id);
    const { p: both } = await topicWith(f.id, "Obie", "Atari i Amiga", 2000, u.id);
    const { p: atari } = await topicWith(f.id, "Atari", "atari", 3000, null);
    await topicWith(f.id, "Inne", "commodore", 4000, u.id);
    const q = async (q: object) =>
      ids(await r.search.query({ terms: ["amig", "atar"], nodeIds: [f.id], ...q }));
    expect(await q({})).toEqual([both.id]);
    expect(await q({ match: "all" })).toEqual([both.id]);
    expect(await q({ match: "any" })).toEqual([atari.id, both.id, amiga.id]);
    expect(await q({ match: "any", authorId: u.id })).toEqual([both.id, amiga.id]);
    // The moment itself counts.
    expect(await q({ match: "any", since: 2000 })).toEqual([atari.id, both.id]);
    expect(await q({ match: "any", since: 2001 })).toEqual([atari.id]);
    expect(await q({ match: "any", nodeIds: [] })).toEqual([]);
    expect(await r.search.query({ terms: ["atari"], nodeIds: [f.id], since: 3000 })).toEqual([
      { postId: atari.id, topicId: atari.topicId, nodeId: f.id, createdAt: 3000 },
    ]);
    for (const bad of [Number.NaN, 1.5, Number.POSITIVE_INFINITY, "0 or 1=1" as unknown as number]) {
      await expect(q({ since: bad })).rejects.toThrow("invalid search value");
      await expect(q({ authorId: bad })).rejects.toThrow("invalid search value");
      await expect(r.search.query({ terms: [], nodeIds: [f.id], authorId: bad })).rejects.toThrow();
    }
  });

  it("finds one author's posts without any words, never in other forums or hidden (#143)", async () => {
    const f = await forum("F");
    const hidden = await forum("Hidden");
    const u = await r.users.create({ username: "u", email: null });
    const other = await r.users.create({ username: "other", email: null });
    const { t, p: first } = await topicWith(f.id, "One", "a", 1000, u.id);
    const reply = await add(t.id, "b", 2000, u.id);
    await add(t.id, "c", 3000, other.id);
    const deleted = await add(t.id, "d", 4000, u.id);
    await r.posts.setVisibility(deleted.id, "core:deleted");
    const gone = await topicWith(f.id, "Gone", "e", 5000, u.id);
    await r.topics.setVisibility(gone.t.id, "core:deleted");
    const trashed = await topicWith(f.id, "Trashed", "e", 5000, u.id);
    await r.topics.setVisibility(trashed.t.id, "trash-bin:trashed");
    const moved = await topicWith(f.id, "Moved", "f", 6000, u.id);
    await r.topics.markMoved(moved.t.id, t.id);
    const secret = await topicWith(hidden.id, "Secret", "g", 7000, u.id);

    const by = async (authorId: number, more: object = {}) =>
      ids(await r.search.query({ terms: [], nodeIds: [f.id], authorId, ...more }));
    expect(await by(u.id)).toEqual([reply.id, first.id]);
    expect(await by(u.id, { since: 2000 })).toEqual([reply.id]);
    expect(await by(u.id, { nodeIds: [f.id, hidden.id] })).toEqual([secret.p.id, reply.id, first.id]);
    expect(await by(u.id, { nodeIds: [] })).toEqual([]);
    expect(await by(u.id, { filters: [{ field: "postId", op: "eq", value: first.id }] })).toEqual([first.id]);
    // Neither words nor an author: nothing, not everything.
    expect(await r.search.query({ terms: [], nodeIds: [f.id] })).toEqual([]);
    expect(await r.search.query({ terms: [], nodeIds: [f.id], authorId: null })).toEqual([]);

    expect((await r.posts.headings([first.id, reply.id])).map((h) => h.author)).toEqual(["u", "u"]);
    // A deleted member's posts are nobody's.
    await deleteAccount(r, (await r.users.get(u.id))!, { posts: "keep", deletedName: "Deleted user" });
    expect(await by(u.id)).toEqual([]);
    expect(await r.posts.headings([first.id])).toEqual([
      { id: first.id, subject: "", author: "Deleted user" },
    ]);
    expect(await r.posts.headings([])).toEqual([]);
  });

  it("stops one past the limit, with the newest posts (#143)", async () => {
    const f = await forum("F");
    const u = await r.users.create({ username: "u", email: null });
    const t = await r.topics.create({ nodeId: f.id, title: "Long", authorId: u.id });
    const rows = Array.from({ length: SEARCH_RESULTS_MAX + 5 }, (_, i) => ({
      id: i + 1,
      topicId: t.id,
      nodeId: f.id,
      authorId: u.id,
      source: "word",
      format: "bbcode-phpbb2" as const,
      createdAt: i + 1,
    }));
    for (let i = 0; i < rows.length; i += 200) await r.posts.insertMany(rows.slice(i, i + 200));
    await r.search.index(
      rows.map((p) => ({
        postId: p.id,
        topicId: t.id,
        nodeId: f.id,
        authorId: u.id,
        createdAt: p.createdAt,
        title: "",
        body: "word",
      })),
    );
    for (const terms of [["word"], []]) {
      const found = ids(await r.search.query({ terms, nodeIds: [f.id], authorId: u.id }));
      expect(found).toHaveLength(SEARCH_RESULTS_MAX + 1);
      expect(found[0]).toBe(SEARCH_RESULTS_MAX + 5);
      expect(found.at(-1)).toBe(5);
    }
  });

  it("lists topics without a public reply, and topics active since a moment (#143)", async () => {
    const f = await forum("F");
    const hidden = await forum("Hidden");
    const u = await r.users.create({ username: "u", email: null });
    const open = await topicWith(f.id, "Open", "a", 1000, u.id);
    const answered = await topicWith(f.id, "Answered", "b", 2000, u.id);
    await add(answered.t.id, "reply", 2500, u.id);
    const retracted = await topicWith(f.id, "Reply deleted", "c", 3000, u.id);
    const reply = await add(retracted.t.id, "reply", 9000, u.id);
    await r.posts.setVisibility(reply.id, "core:deleted");
    await r.topics.recount(retracted.t.id);
    const deleted = await topicWith(f.id, "Deleted", "d", 4000, u.id);
    await r.topics.setVisibility(deleted.t.id, "core:deleted");
    const trashed = await topicWith(f.id, "Trashed", "d", 4000, u.id);
    await r.topics.setVisibility(trashed.t.id, "trash-bin:trashed");
    const shadow = await topicWith(f.id, "Moved", "e", 5000, u.id);
    await r.topics.markMoved(shadow.t.id, open.t.id);
    await r.topics.create({ nodeId: f.id, title: "Empty", authorId: u.id });
    const secret = await topicWith(hidden.id, "Secret", "f", 6000, u.id);
    const same = await topicWith(f.id, "Same time", "g", 3000, u.id);

    const list = async (topics: Promise<{ id: number }[]>) => (await topics).map((t) => t.id);
    expect(await list(r.topics.unanswered([f.id], 10))).toEqual([same.t.id, retracted.t.id, open.t.id]);
    expect(await list(r.topics.unanswered([f.id], 2))).toEqual([same.t.id, retracted.t.id]);
    expect((await list(r.topics.unanswered([f.id, hidden.id], 10)))[0]).toBe(secret.t.id);
    expect(await r.topics.unanswered([], 10)).toEqual([]);

    expect(await list(r.topics.activeSince([f.id], 2500, 10))).toEqual([
      same.t.id,
      retracted.t.id,
      answered.t.id,
    ]);
    expect(await list(r.topics.activeSince([f.id], 3001, 10))).toEqual([]);
    expect(await list(r.topics.activeSince([f.id], 0, 1))).toEqual([same.t.id]);
    expect(await r.topics.activeSince([], 0, 10)).toEqual([]);
  });

  it.runIf(engine === "sqlite")("reads unanswered topics from their own index", async () => {
    const seen: string[] = [];
    const watched = await openTestDatabase("sqlite", { onQuery: (q) => void seen.push(q) });
    try {
      await watched.migrate();
      seen.length = 0;
      await watched.repos.topics.unanswered([1, 2], 10);
      const query = seen.find((q) => q.includes("reply_count = 0"))!;
      const plan = await sql<{ detail: string }>`explain query plan ${sql.raw(
        query.replaceAll("?", "1"),
      )}`.execute(watched.kysely);
      expect(plan.rows.map((row) => row.detail).join("\n")).toMatch(/topics_unanswered/);
      expect(plan.rows.map((row) => row.detail).join("\n")).not.toMatch(/TEMP B-TREE/);
    } finally {
      await watched.close();
    }
  });
});
