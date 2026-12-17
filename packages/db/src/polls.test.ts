// SPDX-License-Identifier: AGPL-3.0-or-later
// Polls (#137) on every engine: phpBB2's rules for creating, voting, changing and deleting a
// topic's poll, and the positions polls-plus relies on.
import {
  cleanPoll,
  coreRegistry,
  createTopic,
  editPost,
  endPoll,
  installCorePermissions,
  loadSnapshot,
  mayPoll,
  type Permissions,
  permissionsFor,
  pollDays,
  type Repositories,
  type User,
  viewerFor,
  votePoll,
} from "@postmodem/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "./database.ts";
import { openTestDatabase, testEngines } from "./testing.ts";

const RULES = { floodSeconds: 0, maxLength: 1000, maxPollOptions: 4 };
const DAY = 86_400_000;
const draft = (question: string, options: string[], days = 0) => ({
  question,
  options: options.map((text) => ({ text })),
  days,
});

describe("poll drafts", () => {
  it("follows phpBB2's limits and treats an empty draft as no poll", () => {
    expect(cleanPoll(draft("", ["", " "]), 10)).toEqual({ ok: true, poll: null });
    expect(cleanPoll(draft(" Q\u0007 ", [" a ", "", "b"], 3), 10)).toEqual({
      ok: true,
      poll: { question: "Q", options: [{ text: "a" }, { text: "b" }], days: 3, keepEnd: false },
    });
    const problem = (d: Parameters<typeof cleanPoll>[0], max = 3) => {
      const r = cleanPoll(d, max);
      return r.ok ? null : r.problem;
    };
    expect(problem(draft("", ["a", "b"]))).toBe("poll-question-missing");
    expect(problem(draft("q".repeat(256), ["a", "b"]))).toBe("poll-question-long");
    expect(problem(draft("Q", ["a"]))).toBe("poll-options-few");
    expect(problem(draft("Q", ["a", "b", "c", "d"]))).toBe("poll-options-many");
    expect(problem(draft("Q", ["a", "b".repeat(256)]))).toBe("poll-option-long");
    expect(problem(draft("Q", ["a", "b"], -1))).toBe("poll-days");
    expect(problem(draft("Q", ["a", "b"], 1.5))).toBe("poll-days");
    expect(problem(draft("Q", ["a", "b"], 3651))).toBe("poll-days");
    // A repeated position is a new option, not a second copy of an existing one.
    const twice = cleanPoll(
      {
        question: "Q",
        options: [
          { position: 1, text: "a" },
          { position: 1, text: "b" },
        ],
        days: 0,
      },
      5,
    );
    expect(twice.ok && twice.poll?.options).toEqual([{ position: 1, text: "a" }, { text: "b" }]);
  });

  it("shows a stored length in whole days, at least one when the poll ends", () => {
    expect(pollDays({ startsAt: 0, endsAt: null })).toBe(0);
    expect(pollDays({ startsAt: 0, endsAt: 7 * DAY })).toBe(7);
    expect(pollDays({ startsAt: 0, endsAt: 60_000 })).toBe(1);
  });
});

describe.each(testEngines())("polls on %s", (engine) => {
  let db: Database;
  let r: Repositories;
  let forum: Awaited<ReturnType<Repositories["nodes"]["create"]>>;
  let alice: User;
  let bob: User;
  let mod: User;
  const perms = async (u: User | null): Promise<Permissions> =>
    permissionsFor(coreRegistry(), await loadSnapshot(r), await viewerFor(r, u?.id ?? null));

  beforeEach(async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    r = db.repos;
    await installCorePermissions(r);
    forum = await r.nodes.create({ parentId: null, kind: "forum", title: "Forum" });
    alice = await r.users.create({ username: "alice", email: null });
    bob = await r.users.create({ username: "bob", email: null });
    mod = await r.users.create({ username: "mod", email: null });
    const role = (await r.roles.byKey("core:moderator"))!;
    await r.grants.create(role.id, { type: "user", id: mod.id }, forum.id);
  });
  afterEach(async () => {
    await db.close();
  });

  const pollTopic = async (days = 0, now?: number) => {
    const t = await createTopic(
      r,
      await perms(alice),
      alice,
      {
        nodeId: forum.id,
        title: "Ankieta",
        source: "Głosujcie",
        poll: draft("Amiga or Atari?", ["Amiga", "Atari"], days),
      },
      { ...RULES, ...(now ? { now } : {}) },
    );
    if (!t.ok) throw new Error(t.problem);
    return t;
  };
  const vote = async (u: User | null, topicId: number, position: number | null, now?: number) =>
    votePoll(r, await perms(u), u, { topicId, position }, now ? { now } : {});

  it("starts a topic with a poll, and without one when the poll fields are empty", async () => {
    const t = await pollTopic(7, 1_000);
    const poll = (await r.polls.forTopic(t.topic.id))!;
    expect(poll).toMatchObject({ question: "Amiga or Atari?", startsAt: 1_000, endsAt: 1_000 + 7 * DAY });
    expect(poll.options).toEqual([
      { position: 1, text: "Amiga", votes: 0 },
      { position: 2, text: "Atari", votes: 0 },
    ]);
    const plain = await createTopic(
      r,
      await perms(alice),
      alice,
      { nodeId: forum.id, title: "Bez", source: "x", poll: draft("", []) },
      RULES,
    );
    if (!plain.ok) throw new Error(plain.problem);
    expect(await r.polls.forTopic(plain.topic.id)).toBeUndefined();
    expect(await r.polls.topicsWithPolls([t.topic.id, plain.topic.id])).toEqual(new Set([t.topic.id]));
    // A bad poll stops the whole topic.
    const bad = await createTopic(
      r,
      await perms(alice),
      alice,
      { nodeId: forum.id, title: "Zła", source: "x", poll: draft("Q", ["a", "b", "c", "d", "e"]) },
      RULES,
    );
    expect(bad).toEqual({ ok: false, problem: "poll-options-many" });
    expect((await r.topics.listByNode(forum.id, { page: 1, perPage: 10 })).total).toBe(2);
  });

  it("needs poll.create to add a poll", async () => {
    const role = await r.roles.upsert({
      key: "test:no-polls",
      name: "No polls",
      builtin: false,
      capabilities: { "poll.create": "deny" },
    });
    await r.grants.create(role.id, { type: "user", id: bob.id }, forum.id);
    const t = await createTopic(
      r,
      await perms(bob),
      bob,
      { nodeId: forum.id, title: "Ankieta", source: "x", poll: draft("Q", ["a", "b"]) },
      RULES,
    );
    expect(t).toEqual({ ok: false, problem: "forbidden" });
  });

  it("takes one vote per member, never from guests, and none once it ends or the topic is locked", async () => {
    const t = await pollTopic(1, 1_000);
    const id = t.topic.id;
    expect(await vote(null, id, 1)).toEqual({ ok: false, problem: "sign-in" });
    expect(await vote(bob, id, 9, 2_000)).toEqual({ ok: false, problem: "no-option" });
    expect(await vote(bob, id, null, 2_000)).toEqual({ ok: false, problem: "no-option" });
    const ok = await vote(bob, id, 2, 2_000);
    expect(ok.ok && ok.poll.options.map((o) => o.votes)).toEqual([0, 1]);
    expect(await vote(bob, id, 1, 2_000)).toEqual({ ok: false, problem: "already-voted" });
    expect(await r.polls.hasVoted(ok.ok ? ok.poll.id : 0, bob.id)).toBe(true);
    // Two votes at once from one member: the voter row lets one through.
    const both = await Promise.all([vote(alice, id, 1, 2_000), vote(alice, id, 2, 2_000)]);
    expect(both.filter((v) => v.ok)).toHaveLength(1);
    const poll = (await r.polls.forTopic(id))!;
    expect(poll.options.reduce((s, o) => s + o.votes, 0)).toBe(2);
    expect(poll.voterCount).toBe(2);
    expect(await vote(mod, id, 1, 1_000 + DAY)).toEqual({ ok: false, problem: "ended" });
    await r.topics.setLocked(id, true);
    expect(await vote(mod, id, 1, 2_000)).toEqual({ ok: false, problem: "locked" });
  });

  it("lets the author change the poll until the first vote, keeping positions", async () => {
    const t = await pollTopic(0, 1_000);
    const edit = async (u: User, poll: Parameters<typeof editPost>[3]["poll"]) =>
      editPost(
        r,
        await perms(u),
        u,
        { postId: t.post.id, source: "Głosujcie", poll },
        { ...RULES, now: 5_000 },
      );
    const changed = await edit(alice, {
      draft: {
        question: "Amiga, Atari or C64?",
        options: [{ position: 2, text: "Atari ST" }, { text: "C64" }],
        days: 2,
      },
    });
    expect(changed.ok).toBe(true);
    let poll = (await r.polls.forTopic(t.topic.id))!;
    // Amiga (1) is gone; C64 gets 3, not the freed 1: positions are never reused.
    expect(poll.options.map((o) => [o.position, o.text])).toEqual([
      [2, "Atari ST"],
      [3, "C64"],
    ]);
    expect(poll.endsAt).toBe(1_000 + 2 * DAY);
    await edit(alice, {
      draft: { question: "Q", options: [{ position: 3, text: "C64" }, { text: "Amiga" }], days: 0 },
    });
    poll = (await r.polls.forTopic(t.topic.id))!;
    expect(poll.options.map((o) => o.position)).toEqual([3, 4]);
    expect(poll.endsAt).toBeNull();

    expect((await vote(bob, t.topic.id, 3)).ok).toBe(true);
    expect(await edit(alice, { draft: { question: "Q2", options: poll.options, days: 0 } })).toEqual({
      ok: false,
      problem: "poll-locked",
    });
    expect(await edit(alice, { remove: true })).toEqual({ ok: false, problem: "poll-locked" });
    // Others may not touch it at all.
    expect(await edit(bob, { remove: true })).toEqual({ ok: false, problem: "forbidden" });
    // Editing the post without its poll still works.
    expect((await edit(alice, undefined)).ok).toBe(true);
  });

  it("lets moderators change and end a voted poll, and audits it", async () => {
    const t = await pollTopic(0, 1_000);
    expect((await vote(bob, t.topic.id, 1)).ok).toBe(true);
    expect((await vote(alice, t.topic.id, 2)).ok).toBe(true);
    const edited = await editPost(
      r,
      await perms(mod),
      mod,
      {
        postId: t.post.id,
        source: "Głosujcie",
        poll: {
          draft: {
            question: "Amiga or Atari?",
            options: [{ position: 1, text: "Amiga 500" }, { text: "C64" }],
            days: 0,
          },
        },
      },
      RULES,
    );
    expect(edited.ok).toBe(true);
    const poll = (await r.polls.forTopic(t.topic.id))!;
    expect(poll.options).toEqual([
      { position: 1, text: "Amiga 500", votes: 1 },
      { position: 3, text: "C64", votes: 0 },
    ]);
    expect((await r.audit.recent(1))[0]).toMatchObject({
      actorId: mod.id,
      action: "moderation.poll-edited",
      targetId: String(t.topic.id),
      details: { removed: [{ text: "Atari", votes: 1 }] },
    });
    // Ending: moderators only, once.
    const p = await perms(mod);
    expect(mayPoll.end(p, forum, poll, 2_000)).toBe(true);
    expect(await endPoll(r, await perms(alice), alice, t.topic.id)).toEqual({
      ok: false,
      problem: "forbidden",
    });
    const ended = await endPoll(r, p, mod, t.topic.id, { now: 2_000 });
    expect(ended.ok && ended.poll.endsAt).toBe(2_000);
    expect(await endPoll(r, p, mod, t.topic.id, { now: 3_000 })).toEqual({ ok: false, problem: "ended" });
    expect((await r.audit.recent(1))[0]).toMatchObject({ action: "moderation.poll-ended" });
    // An unchanged length keeps the early end; a new one starts counting from the poll's start.
    const keep = async (days: number, keepEnd: boolean) =>
      editPost(
        r,
        p,
        mod,
        {
          postId: t.post.id,
          source: "Głosujcie",
          poll: { draft: { question: "Q", options: poll.options, days, keepEnd } },
        },
        RULES,
      );
    await keep(1, true);
    expect((await r.polls.forTopic(t.topic.id))?.endsAt).toBe(2_000);
    await keep(3, false);
    expect((await r.polls.forTopic(t.topic.id))?.endsAt).toBe(1_000 + 3 * DAY);
    // Deleting a voted poll is audited too.
    expect(
      (await editPost(r, p, mod, { postId: t.post.id, source: "x", poll: { remove: true } }, RULES)).ok,
    ).toBe(true);
    expect(await r.polls.forTopic(t.topic.id)).toBeUndefined();
    expect((await r.audit.recent(1))[0]).toMatchObject({ action: "moderation.poll-deleted" });
  });

  it("adds a poll by editing the first post only, and doesn't audit the author's own changes", async () => {
    const t = await createTopic(
      r,
      await perms(alice),
      alice,
      { nodeId: forum.id, title: "T", source: "x" },
      RULES,
    );
    if (!t.ok) throw new Error(t.problem);
    const reply = await r.posts.create({
      topicId: t.topic.id,
      authorId: alice.id,
      source: "y",
      format: "bbcode-phpbb2",
      createdAt: 2,
    });
    await r.topics.notePost(t.topic.id, { id: reply.id, createdAt: 2, first: false });
    const p = await perms(alice);
    expect(
      await editPost(
        r,
        p,
        alice,
        { postId: reply.id, source: "y", poll: { draft: draft("Q", ["a", "b"]) } },
        RULES,
      ),
    ).toEqual({ ok: false, problem: "forbidden" });
    const before = (await r.audit.recent(1))[0]?.id;
    const added = await editPost(
      r,
      p,
      alice,
      { postId: t.post.id, source: "x", poll: { draft: draft("Q", ["a", "b"]) } },
      RULES,
    );
    expect(added.ok).toBe(true);
    expect((await r.polls.forTopic(t.topic.id))?.question).toBe("Q");
    // Emptied fields don't delete it; that's the Delete button.
    expect(
      await editPost(r, p, alice, { postId: t.post.id, source: "x", poll: { draft: draft("", []) } }, RULES),
    ).toEqual({ ok: false, problem: "poll-question-missing" });
    expect(
      (await editPost(r, p, alice, { postId: t.post.id, source: "x", poll: { remove: true } }, RULES)).ok,
    ).toBe(true);
    expect(await r.polls.forTopic(t.topic.id)).toBeUndefined();
    expect((await r.audit.recent(1))[0]?.id).toBe(before);
  });

  it("keeps a migrated poll's highest position, so imported options aren't reused", async () => {
    const topic = await r.topics.create({
      nodeId: forum.id,
      title: "Import",
      authorId: alice.id,
      createdAt: 1,
    });
    const poll = await r.polls.create({
      topicId: topic.id,
      question: "Q",
      startsAt: 1,
      endsAt: null,
      hideResults: false,
      options: [
        { position: 1, text: "a", votes: 0 },
        { position: 5, text: "b", votes: 0 },
      ],
    });
    await r.polls.update(poll.id, {
      question: "Q",
      endsAt: null,
      options: [{ position: 1, text: "a" }, { text: "c" }],
    });
    expect((await r.polls.forTopic(topic.id))?.options.map((o) => o.position)).toEqual([1, 6]);
  });
});
