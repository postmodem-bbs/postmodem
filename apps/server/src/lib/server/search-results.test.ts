// SPDX-License-Identifier: AGPL-3.0-or-later
// Search results (#143, ADR 0034) on every engine and with both providers: what is shown, in
// which order, and above all that nothing the reader can't read changes any of it.
import { randomUUID } from "node:crypto";
import {
  coreRegistry,
  createLogger,
  type Id,
  installCorePermissions,
  loadSnapshot,
  permissionsFor,
  type Repositories,
  SEARCH_RESULTS_MAX,
  searchTerms,
  type User,
  viewerFor,
} from "@postmodem/core";
import type { Database } from "@postmodem/db";
import { openTestDatabase, testEngines } from "@postmodem/db/testing";
import { excerpt } from "@postmodem/markup";
import { afterEach, describe, expect, it } from "vitest";
import { SEARCH_DAYS, SEARCH_SORTS, type SearchForm } from "../search.ts";
import { Meilisearch } from "./meilisearch.ts";
import { rebuildSearch } from "./search.ts";
import {
  type Lookup,
  loadResults,
  newSince,
  type SearchContext,
  searchableForums,
} from "./search-results.ts";

const MEILI = process.env.PM_TEST_MEILI_URL;
const MEILI_KEY = process.env.PM_TEST_MEILI_KEY;
const NOW = 1_800_000_000_000;
const DAY = 86_400_000;
const FORM: SearchForm = {
  keywords: "",
  author: "",
  forum: 0,
  match: "all",
  show: "posts",
  days: 0,
  sort: 0,
  order: "desc",
};

const setups = testEngines().flatMap((engine) => [
  { engine, provider: "database" },
  ...(MEILI ? [{ engine, provider: "meilisearch" }] : []),
]);

describe.each(setups)("search results on $engine with $provider", ({ engine, provider }) => {
  let close: (() => Promise<void>) | undefined;
  afterEach(async () => {
    await close?.();
    close = undefined;
  });

  async function board() {
    const db: Database = await openTestDatabase(engine);
    await db.migrate();
    const r = db.repos;
    await installCorePermissions(r);
    const index = `test-${randomUUID()}`;
    const meili =
      provider === "meilisearch"
        ? new Meilisearch(
            { searchUrl: `${MEILI}/${index}`, searchKey: MEILI_KEY },
            db,
            createLogger({ level: "error" }),
          )
        : null;
    close = async () => {
      await db.close();
      if (meili)
        await fetch(`http://${new URL(MEILI!).host}/indexes/${index}`, {
          method: "DELETE",
          headers: MEILI_KEY ? { authorization: `Bearer ${MEILI_KEY}` } : {},
        });
    };
    const forum = (title: string, position: number, parentId: Id | null = null) =>
      r.nodes.create({ parentId, kind: "forum", title, position });
    const zebra = await forum("Zebra", 1);
    const laka = await forum("Łąka", 2);
    const sub = await forum("Podforum", 1, laka.id);
    const member = (username: string) =>
      r.users.create({ username, email: null, createdAt: NOW - 400 * DAY });
    const ann = await member("Ann");
    const lukasz = await member("łukasz");
    const zoe = await member("Zoe");
    const post = async (topicId: Id, author: User | null, source: string, at: number, subject = "") => {
      const p = await r.posts.create({
        topicId,
        authorId: author?.id ?? null,
        authorName: author ? "" : "Mirek",
        source,
        subject,
        format: "bbcode-phpbb2",
        createdAt: at,
      });
      await r.topics.recount(topicId);
      return p;
    };
    const topic = async (
      nodeId: Id,
      title: string,
      author: User | null,
      source: string,
      at: number,
      subject = "",
    ) => {
      const t = await r.topics.create({
        nodeId,
        title,
        authorId: author?.id ?? null,
        authorName: author ? "" : "Mirek",
        createdAt: at,
      });
      return { t, p: await post(t.id, author, source, at, subject) };
    };
    /** Brings the index up to date, as the job and the worker do. */
    const reindex = async () => {
      await rebuildSearch(r);
      await meili?.rebuild();
    };
    const context = async (user: User | null, over: Partial<SearchContext> = {}): Promise<SearchContext> => ({
      repos: r,
      provider: meili ?? r.search,
      forums: searchableForums(
        permissionsFor(coreRegistry(), await loadSnapshot(r), await viewerFor(r, user?.id ?? null)),
        await r.nodes.tree(),
      ),
      locale: "pl",
      censor: (text) => text,
      filters: [],
      excerpt: (p) => excerpt(p, 240),
      ...over,
    });
    const search = async (
      user: User | null,
      words: string,
      form: Partial<SearchForm> = {},
      more: { by?: User; start?: number } = {},
    ) =>
      loadResults(
        await context(user),
        {
          kind: "search",
          terms: searchTerms(words),
          authorId: more.by?.id ?? null,
          form: { ...FORM, ...form },
        },
        more.start,
        NOW,
      );
    return { db, r, zebra, laka, sub, ann, lukasz, zoe, forum, post, topic, reindex, context, search };
  }

  /** Five matching posts in four topics, in an order no two sorts share. */
  async function filled() {
    const b = await board();
    const lodka = await b.topic(b.laka.id, "Łódka", b.zoe, "amiga pierwsza", NOW - 40 * DAY, "Beta");
    const lampa = await b.topic(b.sub.id, "Lampa 10", b.lukasz, "amiga druga", NOW - 20 * DAY, "alfa");
    const maj = await b.topic(b.zebra.id, "Maj", b.ann, "atari trzecia", NOW - 10 * DAY, "Ćma");
    const lampa2 = await b.topic(b.zebra.id, "Lampa 2", null, "amiga i atari", NOW - 5 * DAY);
    const late = await b.post(lodka.t.id, b.ann, "amiga znowu", NOW - 1 * DAY, "Delta");
    await b.reindex();
    return { ...b, lodka, lampa, maj, lampa2, late };
  }

  it("finds all the words or any, once each, as posts or as topics", async () => {
    const b = await filled();
    const posts = async (words: string, form: Partial<SearchForm> = {}, more = {}) =>
      (await b.search(null, words, form, more)).posts?.map((p) => p.postId);
    expect(await posts("amiga")).toEqual([b.late.id, b.lampa2.p.id, b.lampa.p.id, b.lodka.p.id]);
    expect(await posts("amiga atari")).toEqual([b.lampa2.p.id]);
    expect(await posts("amiga atari", { match: "any" })).toEqual([
      b.late.id,
      b.lampa2.p.id,
      b.maj.p.id,
      b.lampa.p.id,
      b.lodka.p.id,
    ]);
    // Words and an author, an author alone, a forum with its sub-forum.
    expect(await posts("amiga", {}, { by: b.ann })).toEqual([b.late.id]);
    expect(await posts("", {}, { by: b.ann })).toEqual([b.late.id, b.maj.p.id]);
    expect(await posts("amiga", { forum: b.laka.id })).toEqual([b.late.id, b.lampa.p.id, b.lodka.p.id]);

    const topics = await b.search(null, "amiga atari", { match: "any", show: "topics" });
    expect(topics.posts).toBeNull();
    expect(topics).toMatchObject({ total: 4, more: null, start: 0, perPage: 25 });
    expect(topics.topics?.map((t) => t.id)).toEqual([b.lodka.t.id, b.lampa2.t.id, b.maj.t.id, b.lampa.t.id]);
    expect(topics.topics?.[0]).toMatchObject({
      title: "Łódka",
      author: "Zoe",
      replyCount: 1,
      forum: { id: b.laka.id, title: "Łąka" },
      lastPost: { postId: b.late.id, author: "Ann" },
    });
    expect(topics.topics?.[1]).toMatchObject({ author: "Mirek" });
  });

  it("keeps to the time range, for the post that matched", async () => {
    const b = await filled();
    for (const days of SEARCH_DAYS) {
      const expected = [
        [1, b.late],
        [5, b.lampa2.p],
        [20, b.lampa.p],
        [40, b.lodka.p],
      ] as const;
      expect(
        (await b.search(null, "amiga", { days })).posts?.map((p) => p.postId),
        `${days} days`,
      ).toEqual(expected.filter(([age]) => !days || age <= days).map(([, p]) => p.id));
    }
    // "Łódka" is active today, but the post with this word is 40 days old.
    expect((await b.search(null, "pierwsza", { show: "topics", days: 30 })).total).toBe(0);
    expect((await b.search(null, "pierwsza", { show: "topics", days: 90 })).total).toBe(1);
  });

  it("orders posts and topics each way, in the reader's alphabet", async () => {
    const b = await filled();
    const words = "amiga atari";
    const posts = {
      lodka: b.lodka.p.id,
      lampa: b.lampa.p.id,
      maj: b.maj.p.id,
      lampa2: b.lampa2.p.id,
      late: b.late.id,
    };
    // Ascending; the second of two equal ones is the older either way.
    const expected: Record<number, (keyof typeof posts)[]> = {
      0: ["lodka", "lampa", "maj", "lampa2", "late"],
      1: ["lampa", "lodka", "maj", "late", "lampa2"],
      2: ["lampa2", "lampa", "late", "lodka", "maj"],
      3: ["late", "maj", "lampa", "lampa2", "lodka"],
      4: ["lampa2", "maj", "late", "lodka", "lampa"],
    };
    const descending: Record<number, (keyof typeof posts)[]> = {
      0: ["late", "lampa2", "maj", "lampa", "lodka"],
      1: ["lampa2", "late", "maj", "lodka", "lampa"],
      2: ["maj", "late", "lodka", "lampa", "lampa2"],
      3: ["lodka", "lampa2", "lampa", "late", "maj"],
      4: ["lampa", "late", "lodka", "lampa2", "maj"],
    };
    const topics = { lodka: b.lodka.t.id, lampa: b.lampa.t.id, maj: b.maj.t.id, lampa2: b.lampa2.t.id };
    const topicOrder: Record<number, (keyof typeof topics)[]> = {
      0: ["lampa", "maj", "lampa2", "lodka"],
      1: ["lampa2", "lampa", "lodka", "maj"],
      2: ["lampa2", "lampa", "lodka", "maj"],
      3: ["maj", "lampa", "lampa2", "lodka"],
      4: ["lampa2", "maj", "lodka", "lampa"],
    };
    for (const sort of SEARCH_SORTS)
      for (const order of ["asc", "desc"] as const) {
        const found = await b.search(null, words, { match: "any", sort, order });
        expect(
          found.posts?.map((p) => p.postId),
          `posts by ${sort} ${order}`,
        ).toEqual((order === "asc" ? expected : descending)[sort]!.map((k) => posts[k]));
        // Only forums tie among these topics: the newer one stays first in both directions.
        const byTopic = topicOrder[sort]!.map((k) => topics[k]);
        const down = sort === 4 ? [byTopic[3], byTopic[2], byTopic[0], byTopic[1]] : byTopic.toReversed();
        expect(
          (await b.search(null, words, { match: "any", show: "topics", sort, order })).topics?.map(
            (t) => t.id,
          ),
          `topics by ${sort} ${order}`,
        ).toEqual(order === "asc" ? byTopic : down);
      }
  });

  it("shows and orders titles and subjects as censored", async () => {
    const b = await filled();
    const censor = (text: string) => text.replace("Maj", "Aaa").replace("Ćma", "Zzz");
    const ctx = await b.context(null, { censor });
    const run = (sort: 1 | 2, show: "posts" | "topics") =>
      loadResults(
        ctx,
        {
          kind: "search",
          terms: ["amiga", "atari"],
          authorId: null,
          form: { ...FORM, match: "any", sort, order: "asc", show },
        },
        0,
        NOW,
      );
    expect((await run(2, "posts")).posts?.[0]?.topic.title).toBe("Aaa");
    expect((await run(2, "topics")).topics?.[0]?.title).toBe("Aaa");
    expect((await run(1, "posts")).posts?.at(-1)?.subject).toBe("Zzz");
    // A subject that only repeats the title isn't shown twice.
    await b.topic(b.zebra.id, "Powtórka", b.ann, "spectrum", NOW, "Powtórka");
    await b.reindex();
    expect((await b.search(null, "spectrum")).posts?.[0]?.subject).toBe("");
  });

  it("orders posts without a subject of their own by their topic's title, as censored", async () => {
    const b = await board();
    const cat = await b.topic(b.zebra.id, "Cebula", b.ann, "amiga", NOW - 5 * DAY);
    const reply = await b.post(cat.t.id, b.zoe, "amiga", NOW - 4 * DAY, "  ");
    const own = await b.post(cat.t.id, b.zoe, "amiga", NOW - 3 * DAY, "Banan");
    const ant = await b.topic(b.laka.id, "Ananas", b.ann, "amiga", NOW - 2 * DAY);
    const bad = await b.topic(b.laka.id, "Brzydkie", b.ann, "amiga", NOW - DAY);
    await b.reindex();
    const ctx = await b.context(null, { censor: (text) => text.replace("Brzydkie", "Zzz") });
    const run = async (order: "asc" | "desc") =>
      (
        await loadResults(
          ctx,
          { kind: "search", terms: ["amiga"], authorId: null, form: { ...FORM, sort: 1, order } },
          0,
          NOW,
        )
      ).posts?.map((p) => p.postId);
    // Two of the same topic: the newer one first, either way.
    expect(await run("asc")).toEqual([ant.p.id, own.id, reply.id, cat.p.id, bad.p.id]);
    expect(await run("desc")).toEqual([bad.p.id, reply.id, cat.p.id, own.id, ant.p.id]);
  });

  it("never finds hidden text or quotes, with any word either", async () => {
    const b = await board();
    await b.topic(b.zebra.id, "T", b.ann, "jawne [hide]sekret[/hide] [quote]cytat[/quote]", NOW - DAY);
    await b.reindex();
    expect((await b.search(null, "sekret cytat", { match: "any" })).total).toBe(0);
    const found = await b.search(null, "sekret jawne", { match: "any" });
    expect(found.posts?.map((p) => p.excerpt)).toEqual(["jawne"]);
    // Nothing that looks like query syntax does anything.
    expect((await b.search(null, '" OR * ) & | :* NEAR(jawne)', { match: "any" })).total).toBe(1);
    expect((await b.search(null, '" OR * ) & | :* NEAR(x)', { match: "any" })).total).toBe(0);
  });

  it("isn't changed in any way by what the reader can't read", async () => {
    const b = await filled();
    const role = async (key: string) => (await b.r.roles.byKey(key))!.id;
    const everyone = { type: "everyone" } as const;
    const secret = await b.forum("Tajne", 0);
    await b.r.grants.create(await role("core:hidden"), everyone, secret.id);
    const closed = await b.forum("Zamknięte", 0);
    await b.r.grants.create(await role("core:no-read"), everyone, closed.id);
    // Readable by itself, but under a parent that isn't visible.
    const parent = await b.forum("Rodzic", 0);
    await b.r.grants.create(await role("core:hidden"), everyone, parent.id);
    const child = await b.forum("Dziecko", 0, parent.id);
    await b.r.grants.create(await role("core:reader"), everyone, child.id);

    const lookups: [string, Lookup][] = [
      ["newposts", { kind: "newposts", since: NOW - 30 * DAY }],
      ["unanswered", { kind: "unanswered" }],
      ["egosearch", { kind: "egosearch", userId: b.ann.id }],
    ];
    for (const show of ["posts", "topics"] as const)
      for (const sort of SEARCH_SORTS)
        for (const order of ["asc", "desc"] as const)
          for (const forum of [0, b.laka.id, secret.id, parent.id, 999_999])
            lookups.push(
              [
                `any, ${show}, ${sort}, ${order}, ${forum}`,
                {
                  kind: "search",
                  terms: ["amiga", "atari"],
                  authorId: null,
                  form: { ...FORM, match: "any", show, sort, order, forum },
                },
              ],
              [
                `author, ${show}, ${sort}, ${order}, ${forum}`,
                {
                  kind: "search",
                  terms: [],
                  authorId: b.ann.id,
                  form: { ...FORM, show, sort, order, forum },
                },
              ],
            );
    const everything = async () => {
      const ctx = await b.context(b.ann);
      return Object.fromEntries(
        await Promise.all(
          lookups.map(async ([name, l]) => [name, await loadResults(ctx, l, 0, NOW)] as const),
        ),
      );
    };
    const before = await everything();
    expect(before.newposts?.total).toBe(4);
    expect(before.unanswered?.total).toBe(3);
    expect(before.egosearch?.topics?.map((t) => t.id)).toEqual([b.lodka.t.id, b.maj.t.id]);
    // A forum that is hidden answers like one that doesn't exist.
    for (const id of [secret.id, parent.id])
      expect(before[`any, posts, 0, desc, ${id}`]).toEqual(before["any, posts, 0, desc, 999999"]);

    // Ann's own posts, as if from before she lost access, and more than a search covers.
    for (const node of [secret, closed, parent, child]) {
      const { t } = await b.topic(node.id, "AAA amiga", b.ann, "amiga atari", NOW);
      await b.topic(node.id, "AAA amiga", b.ann, "amiga atari", NOW);
      if (node === secret) {
        const rows = Array.from({ length: SEARCH_RESULTS_MAX + 1 }, (_, i) => ({
          id: 100_000 + i,
          topicId: t.id,
          nodeId: secret.id,
          authorId: b.ann.id,
          source: "amiga atari",
          format: "bbcode-phpbb2" as const,
          createdAt: NOW + i,
        }));
        for (let i = 0; i < rows.length; i += 200) await b.r.posts.insertMany(rows.slice(i, i + 200));
      }
    }
    // The same in a forum she reads: deleted posts and topics, trashed ones, a moved shadow.
    const gone = await b.topic(b.zebra.id, "AAA", b.ann, "amiga atari", NOW);
    await b.r.topics.setVisibility(gone.t.id, "core:deleted");
    const trashed = await b.topic(b.zebra.id, "AAA", b.ann, "amiga atari", NOW);
    await b.r.topics.setVisibility(trashed.t.id, "trash-bin:trashed");
    const shadow = await b.topic(b.zebra.id, "AAA", b.ann, "amiga atari", NOW);
    await b.r.topics.markMoved(shadow.t.id, b.maj.t.id);
    const removed = await b.post(b.maj.t.id, b.ann, "amiga atari", NOW);
    await b.r.posts.setVisibility(removed.id, "core:deleted");
    await b.r.topics.recount(b.maj.t.id);
    await b.reindex();
    expect(await everything()).toEqual(before);
  }, 120_000);

  it("covers the newest 1000 posts, says so, and pages within them", async () => {
    const b = await board();
    const { t } = await b.topic(b.zebra.id, "Długi", b.ann, "amiga", 1);
    const rows = Array.from({ length: SEARCH_RESULTS_MAX }, (_, i) => ({
      id: 1000 + i,
      topicId: t.id,
      nodeId: b.zebra.id,
      authorId: b.ann.id,
      source: "amiga",
      format: "bbcode-phpbb2" as const,
      createdAt: 1000 + i,
    }));
    for (let i = 0; i < rows.length; i += 200) await b.r.posts.insertMany(rows.slice(i, i + 200));
    await b.r.topics.recount(t.id);
    await b.reindex();
    const first = await b.search(null, "amiga");
    expect(first).toMatchObject({ total: SEARCH_RESULTS_MAX, more: "posts", start: 0 });
    expect(first.posts).toHaveLength(25);
    expect(first.posts?.[0]?.postId).toBe(1999);
    // Oldest first is the oldest of those 1000, not of the board.
    expect((await b.search(null, "amiga", { order: "asc" })).posts?.[0]?.postId).toBe(1000);
    // Past the end, and nonsense.
    const last = await b.search(null, "amiga", {}, { start: 5_000 });
    expect(last).toMatchObject({ start: 975 });
    expect(last.posts?.at(-1)?.postId).toBe(1000);
    expect((await b.search(null, "amiga", {}, { start: -50 })).start).toBe(0);
    expect((await b.search(null, "amiga", {}, { start: 30 })).start).toBe(25);
    expect(await b.search(null, "amiga", { show: "topics" })).toMatchObject({
      total: 1,
      more: "post-topics",
    });
    // One fewer: exactly 1000 is not "more".
    await b.r.posts.setVisibility(1000, "core:deleted");
    expect(await b.search(null, "amiga")).toMatchObject({ total: SEARCH_RESULTS_MAX, more: null });
  }, 60_000);

  it("lists new posts from the end of the last visit, one's own included", async () => {
    const b = await filled();
    const list = async (since: number) =>
      (await loadResults(await b.context(b.ann), { kind: "newposts", since }, 0, NOW)).topics?.map(
        (t) => t.id,
      );
    expect(await list(NOW - 5 * DAY)).toEqual([b.lodka.t.id, b.lampa2.t.id]);
    expect(await list(NOW - DAY)).toEqual([b.lodka.t.id]); // the moment itself, and Ann's own post
    expect(await list(NOW)).toEqual([]);
    const user = { createdAt: 1, lastSeenAt: 3, lastVisitAt: 2 };
    expect(newSince(user)).toBe(2);
    expect(newSince({ ...user, lastVisitAt: null })).toBe(3);
    // A new member: nothing from before they joined.
    expect(newSince({ ...user, lastVisitAt: null, lastSeenAt: null })).toBe(1);
  });
});

it("asks the database the same number of questions however many results a page has", async () => {
  const count = async (topics: number) => {
    let queries = 0;
    const db = await openTestDatabase("sqlite", { onQuery: () => void queries++ });
    try {
      await db.migrate();
      const r: Repositories = db.repos;
      const forum = await r.nodes.create({ parentId: null, kind: "forum", title: "F" });
      for (let i = 0; i < topics; i++) {
        const u = await r.users.create({ username: `u${i}`, email: null });
        const t = await r.topics.create({ nodeId: forum.id, title: `T${i}`, authorId: u.id });
        await r.posts.create({ topicId: t.id, authorId: u.id, source: "word", format: "bbcode-phpbb2" });
        await r.topics.recount(t.id);
      }
      await rebuildSearch(r);
      const ctx: SearchContext = {
        repos: r,
        provider: r.search,
        forums: [forum],
        locale: "en",
        censor: (text) => text,
        filters: [],
        excerpt: (p) => p.source,
      };
      const out: number[] = [];
      for (const show of ["posts", "topics"] as const)
        for (const sort of SEARCH_SORTS) {
          queries = 0;
          const form = { ...FORM, show, sort };
          await loadResults(ctx, { kind: "search", terms: ["word"], authorId: null, form }, 0);
          out.push(queries);
        }
      return out;
    } finally {
      await db.close();
    }
  };
  expect(await count(20)).toEqual(await count(2));
});
