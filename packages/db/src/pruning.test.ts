// SPDX-License-Identifier: AGPL-3.0-or-later
// Forum pruning (#145) on every engine: what goes and what stays, the counters, batches that
// survive being run twice, and the schedule. Races need a real Postgres (PM_TEST_PG_URL).
import {
  BATCH_POSTS,
  type ContentHooks,
  coreRegistry,
  deletePost,
  deleteTopic,
  freshCutoff,
  installCorePermissions,
  loadSnapshot,
  mergeTopics,
  moveTopic,
  type NewTopic,
  type Node,
  PREVIEW_MS,
  PRUNE_JOB,
  type PrunePayload,
  permissionsFor,
  previewPrune,
  pruneBatch,
  type Repositories,
  reply,
  requestPrune,
  savePruning,
  scheduleDuePruning,
  setTopicType,
  splitTopic,
  type User,
  viewerFor,
} from "@postmodem/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "./database.ts";
import { openTestDatabase, testEngines } from "./testing.ts";

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 1, 12);
const BEFORE = NOW - 30 * DAY;
const OLD = BEFORE - DAY;
const RULES = { floodSeconds: 0, maxLength: 1000 };
const ALL = { page: 1, perPage: 500 };

describe.each(testEngines())("forum pruning on %s", (engine) => {
  let db: Database;
  let r: Repositories;
  let forum: Node;
  let other: Node;
  let mod: User;
  let ann: User;
  let bob: User;
  const perms = async (u: User) =>
    permissionsFor(coreRegistry(), await loadSnapshot(r), await viewerFor(r, u.id));

  /** A topic with a post at each of these times, by these authors in turn (null: a guest). */
  async function topic(
    title: string,
    times: number[],
    opts: Partial<NewTopic> & { authors?: (User | null)[] } = {},
  ) {
    const { authors = [ann], ...rest } = opts;
    const t = await r.topics.create({
      nodeId: forum.id,
      title,
      authorId: authors[0]?.id ?? null,
      createdAt: times[0] ?? OLD,
      ...rest,
    });
    for (const [i, createdAt] of times.entries()) {
      const author = authors[i % authors.length] ?? null;
      const post = await r.posts.create({
        topicId: t.id,
        authorId: author?.id ?? null,
        source: `${title} ${i}`,
        format: "bbcode-phpbb2",
        createdAt,
      });
      await r.search.index([
        {
          postId: post.id,
          topicId: t.id,
          nodeId: t.nodeId,
          authorId: author?.id ?? null,
          createdAt,
          title: "",
          body: "needle",
        },
      ]);
      if (author) await r.users.adjustPostCount(author.id, 1);
    }
    await r.topics.recount(t.id);
    await r.nodes.recount(t.nodeId);
    await untouchedSince(t.id, times.at(-1) ?? t.createdAt);
    return t.id;
  }
  /** As if the topic was last changed then. Changes made in a test itself come after NOW. */
  const untouchedSince = (id: number, updatedAt = OLD) =>
    db.kysely.updateTable("topics").set({ updatedAt }).where("id", "=", id).execute();
  const payload = (over: Partial<PrunePayload> = {}): PrunePayload => ({
    nodeId: forum.id,
    days: 30,
    before: BEFORE,
    actorId: mod.id,
    scheduled: false,
    destination: null,
    ...over,
  });
  const preview = async (hooks?: ContentHooks) =>
    previewPrune(r, { nodeId: forum.id, days: 30, before: BEFORE, page: ALL }, hooks);
  const previewIds = async () => (await preview()).items.map((t) => t.id);
  const visibility = async (id: number) => (await r.topics.get(id))?.visibility;
  /** What the schedule would take now: old topics, changed lately or not. */
  const oldIds = async () =>
    (await r.topics.prunable({ nodeId: forum.id, before: BEFORE }, ALL)).items.map((t) => t.id);
  const pruned = async () => (await r.audit.recent(500)).filter((e) => e.action === "moderation.pruned");
  /** Queued jobs, taken off the queue. */
  async function jobs() {
    const out: PrunePayload[] = [];
    for (;;) {
      const job = await r.jobs.claim([PRUNE_JOB], "test", Date.now() + 1000 * DAY, 1);
      if (!job) return out;
      out.push(job.payload as PrunePayload);
      await r.jobs.complete(job.id, Date.now());
    }
  }
  async function runAll(first: PrunePayload, hooks?: ContentHooks) {
    let batches = 0;
    for (let next: PrunePayload[] = [first]; next.length; next = await jobs()) {
      expect(next).toHaveLength(1);
      await pruneBatch(r, next[0]!, hooks);
      // A topic that is still prunable after it went would keep the run going for ever.
      expect(++batches).toBeLessThan(10);
    }
    return batches;
  }

  beforeEach(async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    r = db.repos;
    await installCorePermissions(r);
    forum = await r.nodes.create({ parentId: null, kind: "forum", title: "A" });
    other = await r.nodes.create({ parentId: null, kind: "forum", title: "B" });
    mod = await r.users.create({ username: "mod", email: null });
    ann = await r.users.create({ username: "ann", email: null });
    bob = await r.users.create({ username: "bob", email: null });
    const role = (await r.roles.byKey("core:moderator"))!;
    await r.grants.create(role.id, { type: "user", id: mod.id }, null);
  });
  afterEach(async () => {
    await db.close();
  });

  it("takes old plain topics, locked ones too, and leaves everything else", async () => {
    const sub = await r.nodes.create({ parentId: forum.id, kind: "forum", title: "Sub" });
    const goes = [
      await topic("just too old", [BEFORE - 1]),
      await topic("locked", [OLD], { locked: true }),
      await topic("no posts", [], { createdAt: OLD }),
    ];
    const target = await topic("target elsewhere", [NOW], { nodeId: other.id });
    const stays = {
      "at the cut-off": await topic("at the cut-off", [BEFORE]),
      "recent reply": await topic("recent reply", [OLD, NOW - DAY]),
      "new without posts": await topic("new without posts", [], { createdAt: NOW }),
      sticky: await topic("sticky", [OLD], { type: "sticky" }),
      announcement: await topic("announcement", [OLD], { type: "announcement" }),
      "a package's type": await topic("a package's type", [OLD], { type: "some-package:pinned" }),
      shadow: await topic("shadow", [], { createdAt: OLD, movedToTopicId: target }),
      deleted: await topic("deleted", [OLD], { visibility: "core:deleted" }),
      trashed: await topic("trashed", [OLD], { visibility: "trash-bin:trashed" }),
      "in a sub-forum": await topic("in a sub-forum", [OLD], { nodeId: sub.id }),
      "in another forum": await topic("in another forum", [OLD], { nodeId: other.id }),
      "running poll": await topic("running poll", [OLD]),
      "ended poll": await topic("ended poll", [OLD]),
    };
    for (const [key, endsAt] of [
      ["running poll", null],
      ["ended poll", OLD + 1],
    ] as const)
      await r.polls.create({
        topicId: stays[key],
        question: "?",
        startsAt: OLD,
        endsAt,
        hideResults: false,
        options: [{ position: 1, text: "x", votes: 0 }],
      });
    const before = await r.topics.getMany(Object.values(stays));

    const seen = await preview();
    expect(seen.items.map((t) => t.id).sort((a, b) => a - b)).toEqual(goes);
    // The topic without posts counts no post.
    expect(seen).toMatchObject({ total: 3, posts: 2, destination: null });
    // Oldest activity first.
    expect(seen.items.at(-1)?.id).toBe(goes[0]);

    expect(await runAll(payload())).toBe(1);
    for (const id of goes) expect(await visibility(id)).toBe("core:deleted");
    expect(await r.topics.getMany(Object.values(stays))).toEqual(before);
  });

  it("takes exactly what the preview listed, in batches, each audited once", async () => {
    for (let i = 0; i < 120; i++) await topic(`t${i}`, [OLD - i]);
    const listed = await previewIds();
    expect(listed).toHaveLength(120);
    expect(listed[0]).toBeGreaterThan(listed[119]!); // the oldest was made last
    expect(await runAll(payload())).toBe(3);
    const entries = await pruned();
    expect(entries.map((e) => e.details.topics).sort()).toEqual([20, 50, 50]);
    expect(entries.every((e) => e.actorId === mod.id && e.targetId === String(forum.id))).toBe(true);
    const audited = entries.flatMap((e) => e.details.topicIds as number[]);
    expect(audited.toSorted((a, b) => a - b)).toEqual(listed.toSorted((a, b) => a - b));
    expect(await r.nodes.get(forum.id)).toMatchObject({ topicCount: 0, postCount: 0, lastPostId: null });
  });

  it("puts right the counters, the last post, the authors' post counts and the search index", async () => {
    await topic("old", [OLD, OLD + 1, OLD + 2, OLD + 3], { authors: [ann, bob, null, ann] });
    const second = await topic("old too", [OLD, OLD + 5], { authors: [bob, bob] });
    // A post a moderator deleted already left its author's count.
    const removed = (await r.posts.allInTopic(second))[1]!;
    await deletePost(r, await perms(mod), mod, removed.id);
    await untouchedSince(second);
    const kept = await topic("fresh", [NOW - 1], { authors: [ann] });
    const count = async (u: User) => (await r.users.get(u.id))?.postCount;
    expect([await count(ann), await count(bob)]).toEqual([3, 2]);

    await runAll(payload());
    expect([await count(ann), await count(bob)]).toEqual([1, 0]);
    const last = (await r.topics.get(kept))!.lastPostId;
    expect(await r.nodes.get(forum.id)).toMatchObject({ topicCount: 1, postCount: 1, lastPostId: last });
    const found = await r.search.query({ terms: ["needle"], nodeIds: [forum.id] });
    expect(found.map((hit) => hit.postId)).toEqual([last]);
    expect((await pruned())[0]).toMatchObject({
      actorId: mod.id,
      targetType: "node",
      details: {
        scheduled: false,
        days: 30,
        before: BEFORE,
        topics: 2,
        posts: 5,
        trashed: 0,
        deleted: 2,
        to: [],
      },
    });
    // Hidden, not erased.
    expect(await r.posts.allInTopic(second)).toHaveLength(2);
  });

  it("judges a topic by the previous post once a moderator deleted the last one", async () => {
    const id = await topic("t", [OLD, NOW - DAY]);
    expect(await previewIds()).toEqual([]);
    await deletePost(r, await perms(mod), mod, (await r.posts.allInTopic(id))[1]!.id);
    expect(await oldIds()).toEqual([id]);
    await untouchedSince(id);
    expect(await previewIds()).toEqual([id]);
  });

  describe("by hand, leaves a topic the list didn't have", () => {
    const cases: [
      string,
      () => Promise<{ id: number | (() => Promise<number>); change: () => Promise<unknown> }>,
    ][] = [
      [
        "moved in",
        async () => {
          const id = await topic("t", [OLD], { nodeId: other.id });
          return {
            id,
            change: async () =>
              moveTopic(r, await perms(mod), mod, id, forum.id, { shadow: false, reason: "" }),
          };
        },
      ],
      [
        "no longer sticky",
        async () => {
          const id = await topic("t", [OLD], { type: "sticky" });
          return { id, change: async () => setTopicType(r, await perms(mod), mod, id, "normal", "") };
        },
      ],
      [
        "restored",
        async () => {
          const id = await topic("t", [OLD], { visibility: "trash-bin:trashed" });
          return { id, change: () => r.topics.setVisibility(id, "core:public") };
        },
      ],
      [
        "whose new reply was deleted",
        async () => {
          const id = await topic("t", [OLD, NOW - DAY]);
          const last = (await r.posts.allInTopic(id))[1]!;
          return { id, change: async () => deletePost(r, await perms(mod), mod, last.id) };
        },
      ],
      [
        "split from another",
        async () => {
          const from = await topic("t", [OLD, OLD + 1, NOW - DAY]);
          const postIds = [(await r.posts.allInTopic(from))[1]!.id];
          return {
            id: async () => (await oldIds())[0]!,
            change: async () =>
              splitTopic(r, await perms(mod), mod, { topicId: from, postIds, title: "Split", reason: "" }),
          };
        },
      ],
      [
        "whose poll was removed",
        async () => {
          const id = await topic("t", [OLD]);
          const poll = await r.polls.create({
            topicId: id,
            question: "?",
            startsAt: OLD,
            endsAt: null,
            hideResults: false,
            options: [{ position: 1, text: "x", votes: 0 }],
          });
          return { id, change: () => r.polls.remove(poll.id) };
        },
      ],
    ];
    it.each(cases)("%s", async (_, prepare) => {
      const plain = await topic("plain", [OLD]);
      await topic("other", [NOW], { nodeId: other.id });
      const { id, change } = await prepare();
      expect(await previewIds()).toEqual([plain]);
      await untouchedSince(plain, NOW - 1);
      await change();
      const late = (await oldIds()).filter((t) => t !== plain);
      expect(late).toHaveLength(1); // old enough: only the list keeps it
      if (typeof id === "number") expect(late).toEqual([id]);
      expect(await previewIds()).toEqual([plain]);
      expect(await runAll(payload())).toBe(1);
      expect(await visibility(plain)).toBe("core:deleted");
      expect(await visibility(late[0]!)).toBe("core:public");
      expect((await pruned()).flatMap((e) => e.details.topicIds)).toEqual([plain]);
      // The schedule judges by age alone.
      await savePruning(r, { nodeId: forum.id, enabled: true, days: 30, everyDays: 7, actorId: mod.id }, NOW);
      expect(await pruneBatch(r, payload({ actorId: null, scheduled: true }))).toBe(1);
      expect(await visibility(late[0]!)).toBe("core:deleted");
    });
  });

  it("every page of a list agrees with the run, whatever changed since", async () => {
    const ids: number[] = [];
    for (let i = 0; i < 30; i++) ids.push(await topic(`t${i}`, [OLD + i]));
    const late = await topic("late", [OLD - 5], { nodeId: other.id });
    await moveTopic(r, await perms(mod), mod, late, forum.id, { shadow: false, reason: "" });
    const seen: number[] = [];
    for (const page of [1, 2, 3]) {
      const list = await previewPrune(
        r,
        { nodeId: forum.id, days: 30, before: BEFORE, page: { page, perPage: 12 } },
        undefined,
      );
      expect(list).toMatchObject({ total: 30, posts: 30 });
      seen.push(...list.items.map((t) => t.id));
    }
    expect(seen).toEqual(ids);
    await runAll(payload());
    expect((await pruned()).flatMap((e) => e.details.topicIds)).toEqual(ids);
  });

  it("neither lists nor takes a topic changed in the millisecond the list was made", async () => {
    const id = await topic("t", [OLD]);
    await untouchedSince(id, NOW);
    expect(await previewIds()).toEqual([]);
    expect(await pruneBatch(r, payload())).toBe(0);
    await untouchedSince(id, NOW - 1);
    expect(await previewIds()).toEqual([id]);
  });

  describe("by hand, stops when topics would go elsewhere than confirmed", () => {
    const toOther: ContentHooks = {
      beforeDelete: async () => ({ nodeId: other.id, visibility: "trash-bin:trashed" }),
    };
    const stops = async (over: Partial<PrunePayload>, hooks: ContentHooks | undefined, details: object) => {
      const read = async () => [
        (await preview()).items,
        await r.nodes.get(forum.id),
        await r.users.get(ann.id),
      ];
      const before = await read();
      const entries = (await pruned()).length;
      expect(await pruneBatch(r, payload(over), hooks)).toBe(0);
      expect(await read()).toEqual(before);
      expect(await jobs()).toEqual([]);
      expect(await pruned()).toHaveLength(entries);
      expect((await r.audit.recent(1))[0]).toMatchObject({
        actorId: mod.id,
        action: "moderation.prune-stopped",
        targetId: String(forum.id),
        details: { reason: "destination-changed", days: 30, before: BEFORE, ...details },
      });
    };

    it("told a forum, would now delete; told deleted, would now move; told nothing", async () => {
      await topic("one", [OLD]);
      await stops({ destination: other.id }, undefined, { confirmed: other.id, found: null });
      await stops({ destination: null }, toOther, { confirmed: null, found: other.id });
      await stops({ destination: undefined }, undefined, { found: null });
      expect(await pruneBatch(r, payload({ destination: other.id }), toOther)).toBe(1);
    });

    it("undoes a batch whose second topic differs, and keeps the batches before it", async () => {
      for (let i = 0; i < 52; i++) await topic(`t${i}`, [OLD]);
      let calls = 0;
      const hooks: ContentHooks = {
        beforeDelete: async () =>
          ++calls === 52 ? undefined : { nodeId: other.id, visibility: "trash-bin:trashed" },
      };
      expect(await pruneBatch(r, payload({ destination: other.id }), hooks)).toBe(50);
      expect(await jobs()).toHaveLength(1);
      await stops({ destination: other.id }, hooks, { confirmed: other.id, found: null });
      expect((await preview()).total).toBe(2);
    });

    it("a schedule promised nobody a destination, and goes on", async () => {
      await topic("one", [OLD]);
      await savePruning(r, { nodeId: forum.id, enabled: true, days: 30, everyDays: 7, actorId: mod.id }, NOW);
      expect(await pruneBatch(r, payload({ actorId: null, scheduled: true }), toOther)).toBe(1);
    });
  });

  it("locks the forum before the authors, as a reply does", async () => {
    const calls: string[] = [];
    const recorded = (repos: Repositories): Repositories => ({
      ...repos,
      nodes: {
        ...repos.nodes,
        recount: (id) => {
          calls.push(`forum ${id}`);
          return repos.nodes.recount(id);
        },
      },
      users: {
        ...repos.users,
        adjustPostCount: (id, by) => {
          calls.push(`author ${id}`);
          return repos.users.adjustPostCount(id, by);
        },
      },
      transaction: (fn) => repos.transaction((tx) => fn(recorded(tx))),
    });
    const order = [`forum ${forum.id}`, `author ${ann.id}`, `author ${bob.id}`];
    const one = await topic("one", [OLD, OLD], { authors: [bob, ann] });
    await topic("two", [OLD, OLD], { authors: [bob, ann] });
    expect((await deleteTopic(recorded(r), await perms(mod), mod, one, "")).ok).toBe(true);
    expect(calls).toEqual(order);
    calls.length = 0;
    expect(await pruneBatch(recorded(r), payload())).toBe(1);
    expect(calls).toEqual(order);
  });

  it("respects what happened between the preview and the run", async () => {
    const p = await perms(mod);
    const [replied, stuck, moved, deleted, merged, polled, plain] = [
      await topic("replied", [OLD]),
      await topic("stuck", [OLD]),
      await topic("moved", [OLD]),
      await topic("deleted", [OLD]),
      await topic("merged", [OLD]),
      await topic("polled", [OLD]),
      await topic("plain", [OLD]),
    ];
    const elsewhere = await topic("elsewhere", [OLD], { nodeId: other.id });
    expect(await previewIds()).toHaveLength(7);
    expect((await reply(r, p, mod, { topicId: replied, source: "bump" }, RULES)).ok).toBe(true);
    expect((await setTopicType(r, p, mod, stuck, "sticky", "")).ok).toBe(true);
    expect((await moveTopic(r, p, mod, moved, other.id, { shadow: true, reason: "", now: OLD })).ok).toBe(
      true,
    );
    expect((await deleteTopic(r, p, mod, deleted, "")).ok).toBe(true);
    expect((await mergeTopics(r, p, mod, merged, elsewhere, "")).ok).toBe(true);
    await r.polls.create({
      topicId: polled,
      question: "?",
      startsAt: NOW,
      endsAt: null,
      hideResults: false,
      options: [{ position: 1, text: "x", votes: 0 }],
    });
    await runAll(payload());
    expect((await pruned()).flatMap((e) => e.details.topicIds)).toEqual([plain]);
    for (const id of [replied, stuck, moved, merged, polled])
      expect(await visibility(id)).toBe("core:public");
  });

  it("doesn't take a topic that only grew old after the preview", async () => {
    const id = await topic("ages", [BEFORE + 1000]);
    // The job waited for two days; its cut-off didn't move.
    await runAll(payload());
    expect(await visibility(id)).toBe("core:public");
  });

  it("stops a batch at the post budget, but always takes at least one topic", async () => {
    // Counters only: the budget goes by the topic's own count.
    const ids = [];
    for (const replies of [BATCH_POSTS + 5, BATCH_POSTS - 1, 0, 0]) {
      const id = await topic(`r${replies}`, [OLD]);
      await db.kysely.updateTable("topics").set({ replyCount: replies }).where("id", "=", id).execute();
      ids.push(id);
    }
    await runAll(payload());
    const batches = (await pruned()).toReversed().map((e) => e.details.topicIds);
    expect(batches).toEqual([[ids[0]], [ids[1]], [ids[2], ids[3]]]);
  });

  it("a job run twice takes nothing extra, and a forum that is gone ends the run", async () => {
    for (let i = 0; i < 60; i++) await topic(`t${i}`, [OLD]);
    const kept = await topic("fresh", [NOW]);
    // The worker died after the batch committed: its lease runs out and the job runs again.
    expect(await pruneBatch(r, payload())).toBe(50);
    expect(await pruneBatch(r, payload())).toBe(10);
    for (const next of await jobs()) expect(await pruneBatch(r, next)).toBe(0);
    expect((await pruned()).flatMap((e) => e.details.topicIds)).toHaveLength(60);
    expect(await visibility(kept)).toBe("core:public");

    const gone = await r.nodes.create({ parentId: null, kind: "forum", title: "Gone" });
    await savePruning(r, { nodeId: gone.id, enabled: true, days: 1, everyDays: 1, actorId: mod.id }, NOW);
    expect(await r.nodes.removeEmpty(gone.id)).toBe(true);
    expect(await r.pruning.get(gone.id)).toBeUndefined();
    expect(await pruneBatch(r, payload({ nodeId: gone.id }))).toBe(0);
    const category = await r.nodes.create({ parentId: null, kind: "category", title: "C" });
    expect(await pruneBatch(r, payload({ nodeId: category.id }))).toBe(0);
    expect(await jobs()).toEqual([]);
  });

  it("changes nothing when a package's hook throws, not even the audit log", async () => {
    const ids = [await topic("one", [OLD]), await topic("two", [OLD])];
    const before = [await r.topics.getMany(ids), await r.nodes.get(forum.id), await r.nodes.get(other.id)];
    let calls = 0;
    const hooks: ContentHooks = {
      async beforeDelete() {
        if (++calls === 2) throw new Error("boom");
        return { nodeId: other.id, visibility: "trash-bin:trashed" };
      },
    };
    await expect(pruneBatch(r, payload({ destination: other.id }), hooks)).rejects.toThrow("boom");
    expect(calls).toBe(2);
    expect([await r.topics.getMany(ids), await r.nodes.get(forum.id), await r.nodes.get(other.id)]).toEqual(
      before,
    );
    expect((await r.users.get(ann.id))?.postCount).toBe(2);
    expect(await r.audit.recent(10)).toEqual([]);
    expect(await jobs()).toEqual([]);
  });

  it("the preview asks where topics go without writing anything", async () => {
    await topic("old", [OLD]);
    let asked = 0;
    const hooks: ContentHooks = {
      async beforeDelete({ actor }, tx) {
        asked++;
        expect(actor).toBeNull();
        await tx.audit.append({ actorId: null, action: "x", targetType: "", targetId: "", details: {} });
        return { nodeId: other.id, visibility: "trash-bin:trashed" };
      },
    };
    expect(await preview(hooks)).toMatchObject({ total: 1, destination: other.id });
    expect(await r.audit.recent(10)).toEqual([]);
    expect(asked).toBe(1);
    // Nothing to take: nothing to ask.
    await previewPrune(r, { nodeId: other.id, days: 30, before: BEFORE, page: ALL }, hooks);
    expect(asked).toBe(1);
  });

  it("asks for a run only with sane days and a fresh cut-off", async () => {
    const ask = (over: object) =>
      requestPrune(
        r,
        {
          nodeId: forum.id,
          days: 30,
          before: BEFORE,
          topics: 1,
          destination: null,
          actorId: mod.id,
          ...over,
        },
        NOW,
      );
    for (const days of [0, -1, 1.5, Number.NaN, 36_501]) expect(await ask({ days })).toBe("days");
    for (const before of [BEFORE + 1, NOW, Number.NaN, BEFORE - PREVIEW_MS - 1])
      expect(await ask({ before })).toBe("expired");
    const category = await r.nodes.create({ parentId: null, kind: "category", title: "C" });
    for (const nodeId of [category.id, 9999]) expect(await ask({ nodeId })).toBe("not-found");
    expect(await jobs()).toEqual([]);
    expect(await r.audit.recent(10)).toEqual([]);
    expect(freshCutoff(BEFORE - PREVIEW_MS, 30, NOW)).toBe(true);
    expect(await ask({})).toBeNull();
    expect(await jobs()).toEqual([payload()]);
    expect((await r.audit.recent(1))[0]).toMatchObject({
      actorId: mod.id,
      action: "node.prune-requested",
      targetId: String(forum.id),
      details: { days: 30, before: BEFORE, topicsWhenConfirmed: 1, destination: null },
    });
  });

  describe("on a schedule", () => {
    const save = (over: object = {}, now = NOW) =>
      savePruning(
        r,
        { nodeId: forum.id, enabled: true, days: 30, everyDays: 7, actorId: mod.id, ...over },
        now,
      );
    const next = async () => (await r.pruning.get(forum.id))?.nextRunAt;

    it("is off until switched on, starts a full period later, and is never postponed", async () => {
      expect(await r.pruning.all()).toEqual([]);
      expect(await scheduleDuePruning(r, NOW + 1000 * DAY)).toBe(0);
      expect(await save()).toBeNull();
      expect(await next()).toBe(NOW + 7 * DAY);
      await save({}, NOW + 3 * DAY);
      expect(await next()).toBe(NOW + 7 * DAY);
      await save({ everyDays: 30 }, NOW + 3 * DAY);
      expect(await next()).toBe(NOW + 7 * DAY);
      await save({ everyDays: 1 }, NOW + 3 * DAY);
      expect(await next()).toBe(NOW + 4 * DAY);
      await save({ enabled: false, days: 99 });
      expect(await r.pruning.get(forum.id)).toEqual({
        nodeId: forum.id,
        enabled: false,
        days: 99,
        everyDays: 7,
        nextRunAt: null,
      });
      expect(await scheduleDuePruning(r, NOW + 1000 * DAY)).toBe(0);
      await save({}, NOW + 10 * DAY);
      expect(await next()).toBe(NOW + 17 * DAY);
      expect((await r.audit.recent(1))[0]).toMatchObject({
        actorId: mod.id,
        action: "node.pruning",
        targetId: String(forum.id),
        details: { enabled: true, days: 30, everyDays: 7 },
      });
      expect(await save({ days: 0 })).toBe("days");
      expect(await save({ everyDays: 36_501 })).toBe("days");
      expect(await save({ nodeId: 9999 })).toBe("not-found");
    });

    it("queues a due forum once, however many schedulers there are or periods it missed", async () => {
      await save();
      expect(await scheduleDuePruning(r, NOW + 7 * DAY - 1)).toBe(0);
      const late = NOW + 365 * DAY;
      const ran = await Promise.all([scheduleDuePruning(r, late), scheduleDuePruning(r, late)]);
      expect(ran.toSorted()).toEqual([0, 1]);
      expect(await jobs()).toEqual([
        { nodeId: forum.id, days: 30, before: late - 30 * DAY, actorId: null, scheduled: true },
      ]);
      expect(await next()).toBe(late + 7 * DAY);
      expect(await scheduleDuePruning(r, late)).toBe(0);
    });

    it("keeps the date when the run can't be queued", async () => {
      await save();
      const broken = (repos: Repositories): Repositories => ({
        ...repos,
        jobs: {
          ...repos.jobs,
          enqueue: async () => {
            throw new Error("queue down");
          },
        },
        transaction: (fn) => repos.transaction((tx) => fn(broken(tx))),
      });
      await expect(scheduleDuePruning(broken(r), NOW + 8 * DAY)).rejects.toThrow("queue down");
      expect(await next()).toBe(NOW + 7 * DAY);
    });

    it("stops between batches when switched off or given other days", async () => {
      for (let i = 0; i < 110; i++) await topic(`t${i}`, [OLD]);
      const run = payload({ actorId: null, scheduled: true });
      expect(await pruneBatch(r, run)).toBe(0); // no rule at all
      await save();
      expect(await pruneBatch(r, run)).toBe(50);
      expect((await pruned())[0]).toMatchObject({ actorId: null, details: { scheduled: true } });
      expect(await jobs()).toEqual([run]);
      await save({ days: 60 });
      expect(await pruneBatch(r, run)).toBe(0);
      await save({ enabled: false });
      expect(await pruneBatch(r, run)).toBe(0);
      expect(await jobs()).toEqual([]);
      expect((await preview()).total).toBe(60);
      // A run by hand doesn't ask the schedule.
      expect(await pruneBatch(r, payload())).toBe(50);
    });
  });

  // PGlite and SQLite have one connection: transactions can't overlap there.
  describe.runIf(engine === "postgres")("at the same time as members post", () => {
    /** Starts a transaction, runs `first` in it, and holds it open until released. */
    function hold(first: (tx: Repositories) => Promise<unknown>) {
      let release!: () => void;
      const gate = new Promise<void>((ok) => (release = ok));
      let started!: () => void;
      const ready = new Promise<void>((ok) => (started = ok));
      const done = r.transaction(async (tx) => {
        await first(tx);
        started();
        await gate;
      });
      return { ready, done, release };
    }
    const settle = () => new Promise((ok) => setTimeout(ok, 300));

    it("a reply that got there first keeps its topic, and the rest of the run goes on", async () => {
      const bumped = await topic("bumped", [OLD]);
      const plain = await topic("plain", [OLD]);
      const p = await perms(ann);
      const replying = hold(async (tx) => {
        expect((await reply(tx, p, ann, { topicId: bumped, source: "bump" }, RULES)).ok).toBe(true);
      });
      await replying.ready;
      const run = pruneBatch(r, payload());
      await settle();
      replying.release();
      await replying.done;
      expect(await run).toBe(1);
      expect(await visibility(bumped)).toBe("core:public");
      expect(await visibility(plain)).toBe("core:deleted");
      expect(await r.nodes.get(forum.id)).toMatchObject({ topicCount: 1, postCount: 2 });
    });

    it("goes on after a batch in which every topic got a reply", async () => {
      const first: number[] = [];
      for (let i = 0; i < 50; i++) first.push(await topic(`b${i}`, [OLD]));
      const rest = await topic("the 51st", [OLD]);
      const bumping = hold((tx) =>
        Promise.all(first.map((id) => tx.topics.notePost(id, { id: 1, createdAt: NOW, first: false }))),
      );
      await bumping.ready;
      const run = pruneBatch(r, payload());
      await settle();
      bumping.release();
      await bumping.done;
      await run;
      for (const job of await jobs()) await pruneBatch(r, job);
      expect(await visibility(rest)).toBe("core:deleted");
      for (const id of first) expect(await visibility(id)).toBe("core:public");
    });

    it("a reply that comes second is refused", async () => {
      const id = await topic("t", [OLD]);
      const p = await perms(ann);
      const pruning = hold((tx) => pruneBatch(tx, payload()));
      await pruning.ready;
      const late = reply(r, p, ann, { topicId: id, source: "too late" }, RULES);
      await settle();
      pruning.release();
      await pruning.done;
      expect(await late).toMatchObject({ ok: false, problem: "not-found" });
      expect(await r.nodes.get(forum.id)).toMatchObject({ topicCount: 0, postCount: 0 });
      expect((await r.users.get(ann.id))?.postCount).toBe(0);
    });

    it("a recount doesn't lose a reply to another topic", async () => {
      const kept = await topic("kept", [NOW]);
      await topic("old", [OLD]);
      const p = await perms(ann);
      const replying = hold((tx) => reply(tx, p, ann, { topicId: kept, source: "more" }, RULES));
      await replying.ready;
      const run = pruneBatch(r, payload());
      await settle();
      replying.release();
      await replying.done;
      expect(await run).toBe(1);
      const last = (await r.topics.get(kept))!.lastPostId;
      expect(await r.nodes.get(forum.id)).toMatchObject({ topicCount: 1, postCount: 2, lastPostId: last });
      expect((await r.users.get(ann.id))?.postCount).toBe(2);
    });

    it("two runs of the same job share the topics and count each once", async () => {
      for (let i = 0; i < 40; i++) await topic(`t${i}`, [OLD]);
      const gone = await Promise.all([pruneBatch(r, payload()), pruneBatch(r, payload())]);
      expect(gone[0]! + gone[1]!).toBe(40);
      expect((await r.users.get(ann.id))?.postCount).toBe(0);
      expect((await pruned()).flatMap((e) => e.details.topicIds)).toHaveLength(40);
    });
  });
});
