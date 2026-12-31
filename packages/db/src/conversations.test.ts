// SPDX-License-Identifier: AGPL-3.0-or-later
// Private conversations (#149, ADR 0035), on every engine: who sees what, reading against
// changing, two of everything at once, and the previous release writing next to this one.
import {
  type ContentHooks,
  coreRegistry,
  deleteAccount,
  editMessage,
  GUEST,
  type Id,
  installCorePermissions,
  loadSnapshot,
  openConversation,
  type PrivateMessage,
  permissionsFor,
  type Repositories,
  replyMessage,
  sendMessage,
  systemMessage,
  type User,
  viewerFor,
  withdrawMessage,
} from "@postmodem/core";
import { type Kysely, sql } from "kysely";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "./database.ts";
import { migrations } from "./migrations.ts";
import { openTestDatabase, testEngines } from "./testing.ts";

const RULES = { maxLength: 1000 };
const FIRST = { page: 1, perPage: 50 };

describe.each(testEngines())("private conversations (%s)", (engine) => {
  let db: Database;
  let r: Repositories;
  let alice: User;
  let bob: User;
  let carol: User;
  let n = 0;
  const raw = () => db.kysely.withoutPlugins() as unknown as Kysely<unknown>;
  const perms = async (u: User | null) =>
    permissionsFor(coreRegistry(), await loadSnapshot(r), u ? await viewerFor(r, u.id) : GUEST);

  beforeAll(async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    r = db.repos;
    await installCorePermissions(r);
  });
  afterAll(() => db.close());
  beforeEach(async () => {
    n++;
    [alice, bob, carol] = (await Promise.all(
      ["alice", "bob", "carol"].map((name) => r.users.create({ username: `${name}${n}`, email: null })),
    )) as [User, User, User];
  });

  const send = async (from: User, to: User, subject = "Amiga", source = "Hello", hooks?: ContentHooks) => {
    const s = await sendMessage(
      r,
      await perms(from),
      from,
      { to: to.username, subject, source },
      { ...RULES, hooks },
    );
    if (!s.ok) throw new Error(s.problem);
    return s;
  };
  const answer = async (from: User, conversationId: Id, source = "Answer") => {
    const s = await replyMessage(r, await perms(from), from, { conversationId, source }, RULES);
    if (!s.ok) throw new Error(s.problem);
    return s;
  };
  const inbox = async (u: User) => (await r.messages.list(u.id, false, FIRST)).items;
  const archive = async (u: User) => (await r.messages.list(u.id, true, FIRST)).items;
  const shown = async (u: User, id: Id) => {
    const row = [...(await inbox(u)), ...(await archive(u))].find((c) => c.conversation.id === id);
    return row ? [{ id, upTo: row.upTo }] : [];
  };
  const drop = async (u: User, id: Id) => r.messages.deleteFor(u.id, await shown(u, id), Date.now());
  const read = async (u: User, id: Id) =>
    (await openConversation(r, u, { conversationId: id, page: 1 }, 50))?.messages.items.map(
      (m) => m.source,
    ) ?? null;

  it("keeps an exchange in one conversation, and never joins one by its subject", async () => {
    const { conversation } = await send(alice, bob, "Amiga", "One");
    expect(await read(bob, conversation.id)).toEqual(["One"]);
    await answer(bob, conversation.id, "Two");
    await answer(alice, conversation.id, "Three");
    await send(alice, bob, "Amiga", "Another matter");
    expect(await read(alice, conversation.id)).toEqual(["One", "Two", "Three"]);
    expect((await inbox(alice)).map((c) => c.last?.source)).toEqual(["Another matter", "Three"]);
    expect((await inbox(bob)).map((c) => [c.last?.source, c.unread])).toEqual([
      ["Another matter", 1],
      ["Three", 1],
    ]);
  });

  it("refuses what can't be sent", async () => {
    const p = await perms(alice);
    const to = (name: string, subject = "x", source = "y") =>
      sendMessage(r, p, alice, { to: name, subject, source }, RULES);
    expect(await to("nobody")).toMatchObject({ problem: "recipient-unknown" });
    expect(await to(alice.username)).toMatchObject({ problem: "self" });
    expect(await to(bob.username, " ")).toMatchObject({ problem: "subject-missing" });
    expect(await to(bob.username, "x".repeat(101))).toMatchObject({ problem: "subject-long" });
    expect(await to(bob.username, "x", " ")).toMatchObject({ problem: "body-missing" });
    expect(await to(bob.username, "x", "y".repeat(1001))).toMatchObject({ problem: "body-long" });
    expect(
      await sendMessage(r, await perms(null), null, { to: bob.username, subject: "x", source: "y" }, RULES),
    ).toMatchObject({ problem: "sign-in" });
    expect(await inbox(bob)).toEqual([]);
  });

  it("has no limit on how much is kept, and pages the list", async () => {
    for (let i = 0; i < 30; i++)
      await r.messages.start({
        starterId: alice.id,
        otherId: bob.id,
        subject: `S${i}`,
        source: "x",
        createdAt: 1000 + i,
      });
    const second = await r.messages.list(bob.id, false, { page: 2, perPage: 25 });
    expect(second).toMatchObject({ total: 30, pages: 2 });
    expect(second.items.map((c) => c.conversation.subject)).toEqual(["S4", "S3", "S2", "S1", "S0"]);
    expect(await r.messages.unreadCount(bob.id)).toBe(30);
  });

  it("shows nobody else anything: not by id, not in a context, not to answer, edit or delete", async () => {
    const { conversation, message } = await send(alice, bob);
    await send(carol, alice, "Mine");
    expect(await r.messages.get(message.id, carol.id)).toBeUndefined();
    expect(await openConversation(r, carol, { messageId: message.id }, 50)).toBeNull();
    expect(await openConversation(r, carol, { conversationId: conversation.id, page: 1 }, 50)).toBeNull();
    expect(await r.messages.context(message.id, carol.id, 3)).toEqual([]);
    expect(
      await replyMessage(
        r,
        await perms(carol),
        carol,
        { conversationId: conversation.id, source: "x" },
        RULES,
      ),
    ).toMatchObject({ problem: "not-found" });
    for (const u of [bob, carol]) {
      expect(await editMessage(r, await perms(u), u, { id: message.id, source: "x" }, RULES)).toMatchObject({
        problem: "not-found",
      });
      expect(await withdrawMessage(r, u, message.id)).toMatchObject({ problem: "not-found" });
      expect(await r.messages.edit(message.id, u.id, { source: "x", editedAt: 1 })).toBe(false);
      expect(await r.messages.withdraw(message.id, u.id)).toBe(false);
    }
    const far = [{ id: conversation.id, upTo: 1e9 }];
    expect(await r.messages.deleteFor(carol.id, far, 1)).toEqual({ deleted: [], kept: [] });
    expect(await r.messages.setArchived(carol.id, far, true)).toEqual([]);
    await expect(
      r.messages.reply({
        conversationId: conversation.id,
        senderId: carol.id,
        recipientId: alice.id,
        source: "x",
        createdAt: 1,
      }),
    ).rejects.toThrow("not between");
    // None of it marked anything read.
    expect(await r.messages.unreadCount(bob.id)).toBe(1);
  });

  it("deletes only one's own copy; a later answer brings back only what is new", async () => {
    const { conversation } = await send(alice, bob, "Amiga", "One");
    expect((await drop(alice, conversation.id)).deleted).toEqual([conversation.id]);
    expect(await inbox(alice)).toEqual([]);
    expect(await read(alice, conversation.id)).toBeNull();
    // Still unread for Bob.
    expect(await r.messages.unreadCount(bob.id)).toBe(1);
    expect(await read(bob, conversation.id)).toEqual(["One"]);
    const back = await answer(bob, conversation.id, "Two");
    expect(await read(alice, conversation.id)).toEqual(["Two"]);
    expect((await r.messages.context(back.message.id, alice.id, 3)).map((m) => m.source)).toEqual(["Two"]);
    expect((await r.messages.allFor(alice.id)).map((m) => m.source)).toEqual(["Two"]);
    // Both gone: nothing is left of it.
    await drop(alice, conversation.id);
    await drop(bob, conversation.id);
    const left = await sql<{ c: number }>`select
      (select count(*) from conversations where id = ${conversation.id}) +
      (select count(*) from conversation_sides where conversation_id = ${conversation.id}) +
      (select count(*) from private_messages where conversation_id = ${conversation.id}) as c`.execute(raw());
    expect(Number(left.rows[0]!.c)).toBe(0);
  });

  it("archives and deletes no further than the page showed", async () => {
    const { conversation } = await send(alice, bob, "Amiga", "One");
    const page = await shown(bob, conversation.id);
    await answer(alice, conversation.id, "Came since");
    expect(await r.messages.setArchived(bob.id, page, true)).toEqual([]);
    expect(await archive(bob)).toEqual([]);
    expect(await r.messages.deleteFor(bob.id, page, 5)).toEqual({
      deleted: [conversation.id],
      kept: [conversation.id],
    });
    expect(await read(bob, conversation.id)).toEqual(["Came since"]);
  });

  it("a new message from either side brings an archived conversation back", async () => {
    const { conversation } = await send(alice, bob);
    for (const writer of [alice, bob]) {
      for (const u of [alice, bob]) await r.messages.setArchived(u.id, await shown(u, conversation.id), true);
      expect([(await archive(alice)).length, (await archive(bob)).length]).toEqual([1, 1]);
      await answer(writer, conversation.id);
      expect([(await archive(alice)).length, (await archive(bob)).length]).toEqual([0, 0]);
    }
    const page = await shown(alice, conversation.id);
    expect(await r.messages.setArchived(alice.id, page, true)).toEqual([conversation.id]);
    expect(await r.messages.isArchived(conversation.id, alice.id)).toBe(true);
    expect(await r.messages.setArchived(alice.id, page, false)).toEqual([conversation.id]);
    expect((await inbox(alice)).length).toBe(1);
  });

  it("counts unread conversations in the inbox, not messages, not the archive", async () => {
    const { conversation } = await send(alice, bob);
    await answer(alice, conversation.id);
    await send(carol, bob, "Other");
    expect(await r.messages.unreadCount(bob.id)).toBe(2);
    expect(await r.messages.unreadCount(alice.id)).toBe(0);
    await r.messages.setArchived(bob.id, await shown(bob, conversation.id), true);
    expect(await r.messages.unreadCount(bob.id)).toBe(1);
  });

  it("changes and takes back only what nobody has read", async () => {
    const { conversation, message } = await send(alice, bob, "Amiga", "One");
    const p = await perms(alice);
    // The only message carries the subject too.
    expect(await r.messages.isOnly(message.id)).toBe(true);
    const changed = await editMessage(
      r,
      p,
      alice,
      { id: message.id, subject: "Atari", source: "Uno" },
      { ...RULES, now: 77 },
    );
    expect(changed).toMatchObject({
      ok: true,
      message: { source: "Uno", subject: "Atari", editedAt: 77, createdAt: message.createdAt },
    });
    expect((await inbox(bob))[0]!.conversation.subject).toBe("Atari");
    expect(await editMessage(r, p, alice, { id: message.id, subject: "", source: "x" }, RULES)).toMatchObject(
      { problem: "subject-missing" },
    );
    const second = await answer(alice, conversation.id, "Two");
    expect(await r.messages.isOnly(message.id)).toBe(false);
    await editMessage(r, p, alice, { id: second.message.id, subject: "Not any more", source: "Dos" }, RULES);
    expect((await inbox(bob))[0]!.conversation.subject).toBe("Atari");

    expect(await withdrawMessage(r, alice, second.message.id)).toEqual({
      ok: true,
      conversationId: conversation.id,
    });
    expect((await inbox(bob))[0]!.last?.source).toBe("Uno");
    expect(await read(bob, conversation.id)).toEqual(["Uno"]);
    expect(await editMessage(r, p, alice, { id: message.id, source: "Late" }, RULES)).toMatchObject({
      problem: "read",
    });
    expect(await withdrawMessage(r, alice, message.id)).toMatchObject({ problem: "read" });
    expect(await r.messages.edit(message.id, alice.id, { source: "Late", editedAt: 1 })).toBe(false);
    expect(await r.messages.withdraw(message.id, alice.id)).toBe(false);
    expect(await read(bob, conversation.id)).toEqual(["Uno"]);
  });

  it("withdrawing the only message takes the conversation from both", async () => {
    const { conversation, message } = await send(alice, bob);
    expect(await withdrawMessage(r, alice, message.id)).toEqual({ ok: true, conversationId: null });
    expect([await inbox(alice), await inbox(bob)]).toEqual([[], []]);
    expect(await openConversation(r, bob, { messageId: message.id }, 50)).toBeNull();
    expect(
      await replyMessage(r, await perms(bob), bob, { conversationId: conversation.id, source: "x" }, RULES),
    ).toMatchObject({ problem: "not-found" });
  });

  it("deleting an unread message counts as reading it", async () => {
    const { conversation, message } = await send(alice, bob);
    await drop(bob, conversation.id);
    expect(
      await editMessage(r, await perms(alice), alice, { id: message.id, source: "x" }, RULES),
    ).toMatchObject({ problem: "read" });
    expect(await withdrawMessage(r, alice, message.id)).toMatchObject({ problem: "read" });
  });

  it("nobody reads a text that changes afterwards: reading races with changing and withdrawing", async () => {
    for (let i = 0; i < 15; i++) {
      const { conversation, message } = await send(alice, bob, "Race", "before");
      const [seen, edited] = await Promise.all([
        openConversation(r, bob, { conversationId: conversation.id, page: 1 }, 50),
        r.messages.edit(message.id, alice.id, { source: "after", editedAt: 1 }),
      ]);
      const now = (await r.messages.get(message.id, alice.id))!;
      expect(seen!.messages.items.map((m) => m.source)).toEqual([now.source]);
      expect(now.source).toBe(edited ? "after" : "before");

      const other = await send(alice, bob, "Race", "text");
      const [page, gone] = await Promise.all([
        openConversation(r, bob, { conversationId: other.conversation.id, page: 1 }, 50),
        r.messages.withdraw(other.message.id, alice.id),
      ]);
      expect(page?.messages.items.length ?? 0).toBe(gone ? 0 : 1);
    }
  });

  it("both lists stay right when answers, withdrawals, deletions and archiving come at once", async () => {
    const wrong: string[] = [];
    for (let i = 0; i < 25; i++) {
      const { conversation: c, message } = await send(alice, bob, "Busy", "0");
      const say = (from: User, to: User, createdAt: number) =>
        r.messages.reply({
          conversationId: c.id,
          senderId: from.id,
          recipientId: to.id,
          source: "x",
          createdAt,
        });
      const at = Date.now() + 1000;
      const more = (await say(alice, bob, at)).message;
      await Promise.all([
        say(alice, bob, at + 1),
        say(bob, alice, at + 2),
        r.messages.withdraw(more.id, alice.id),
        r.messages.deleteFor(bob.id, [{ id: c.id, upTo: message.id }], at),
        r.messages.setArchived(alice.id, [{ id: c.id, upTo: more.id }], true),
        say(alice, bob, at + 3),
      ]);
      for (const u of [alice, bob]) {
        const row = [...(await inbox(u)), ...(await archive(u))].find((x) => x.conversation.id === c.id);
        const newest = (await r.messages.allFor(u.id)).filter((m) => m.conversationId === c.id).at(-1);
        if (!newest || row?.last?.id !== newest.id || row.lastAt !== newest.createdAt)
          wrong.push(`${i}: ${row?.last?.id} is not ${newest?.id}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it("marks read exactly what the page shows", async () => {
    const { conversation } = await send(alice, bob, "Long", "0");
    for (let i = 1; i < 5; i++) await answer(alice, conversation.id, String(i));
    const page = await openConversation(r, bob, { conversationId: conversation.id, page: 1 }, 2);
    expect(page!.messages.items.map((m) => [m.source, page!.messages.fresh.has(m.id)])).toEqual([
      ["0", true],
      ["1", true],
    ]);
    expect((await inbox(bob))[0]).toMatchObject({ unread: 3 });
    // The list leads to the first unread one, on its page.
    const next = await openConversation(r, bob, { messageId: (await inbox(bob))[0]!.openAt! }, 2);
    expect(next!.messages).toMatchObject({ page: 2, pages: 3, total: 5 });
    expect(next!.messages.items.map((m) => m.source)).toEqual(["2", "3"]);
    // The author opening it marks nothing.
    expect(
      (await openConversation(r, alice, { conversationId: conversation.id, page: 3 }, 2))!.messages.items[0]!
        .readAt,
    ).toBeNull();
  });

  it("says when the recipient had nothing unread yet: one e-mail until they open it", async () => {
    const { conversation, first } = await send(alice, bob);
    expect(first).toBe(true);
    expect((await answer(alice, conversation.id)).first).toBe(false);
    await read(bob, conversation.id);
    expect((await answer(alice, conversation.id)).first).toBe(true);
    expect((await answer(bob, conversation.id)).first).toBe(true);
    const both = await send(alice, bob, "At once");
    await read(bob, both.conversation.id);
    const firsts = await Promise.all([1, 2, 3, 4].map(() => answer(alice, both.conversation.id)));
    expect(firsts.filter((s) => s.first).length).toBe(1);
  });

  it("an account's deletion takes its copies, keeps the other's, and ends the exchange", async () => {
    const { conversation } = await send(alice, bob, "Amiga", "One");
    await answer(bob, conversation.id, "Two");
    const unread = await send(alice, bob, "Unread", "From Alice");
    const toAlice = await send(bob, alice, "To Alice", "Never opened");
    await deleteAccount(r, alice, { posts: "keep", deletedName: "Deleted user" });
    expect(await r.messages.allFor(alice.id)).toEqual([]);
    expect((await r.messages.list(alice.id, false, FIRST)).total).toBe(0);
    expect(await read(bob, conversation.id)).toEqual(["One", "Two"]);
    expect(await read(bob, unread.conversation.id)).toEqual(["From Alice"]);
    for (const c of [conversation.id, toAlice.conversation.id])
      expect(
        await replyMessage(r, await perms(bob), bob, { conversationId: c, source: "x" }, RULES),
      ).toMatchObject({ problem: "no-reply" });
    expect(await withdrawMessage(r, bob, toAlice.message.id)).toMatchObject({ problem: "read" });
  });

  it("no message is left with an account deleted while it was sent", async () => {
    for (let i = 0; i < 5; i++) {
      const gone = await r.users.create({ username: `gone${n}-${i}`, email: null });
      const { conversation } = await send(gone, bob, "Before");
      await Promise.allSettled([
        deleteAccount(r, gone, { posts: "keep", deletedName: "Deleted user" }),
        answer(bob, conversation.id, "Meanwhile"),
        send(bob, gone, "New meanwhile"),
      ]);
      expect(await r.messages.allFor(gone.id)).toEqual([]);
    }
  });

  it("everything at once leaves both lists in line with the messages", async () => {
    const { conversation } = await send(alice, bob);
    const id = conversation.id;
    const chaos = [0, 1, 2, 3, 4, 5].flatMap((i) => [
      () => answer(i % 2 ? alice : bob, id, `m${i}`),
      () => openConversation(r, i % 2 ? bob : alice, { conversationId: id, page: 1 }, 50),
      async () => r.messages.setArchived(alice.id, await shown(alice, id), true),
      async () => r.messages.deleteFor(bob.id, await shown(bob, id), Date.now()),
    ]);
    const done = await Promise.allSettled(chaos.map((f) => f()));
    // Only "nothing left to answer in" may fail, never a deadlock.
    for (const d of done) if (d.status === "rejected") expect(String(d.reason)).toContain("not-found");
    for (const u of [alice, bob]) {
      const mine = (await r.messages.allFor(u.id)).filter((m) => m.conversationId === id);
      const row = [...(await inbox(u)), ...(await archive(u))].find((c) => c.conversation.id === id);
      expect(row?.last?.id).toBe(mine.at(-1)?.id);
    }
  });

  it("the board's message has one member and no answer; a missing one gets none", async () => {
    const sent = (await systemMessage(r, { recipientId: bob.id, subject: "Your report", source: "Done" }))!;
    expect(sent.conversation).toMatchObject({ starterId: null, otherId: bob.id, board: true });
    expect(await read(bob, sent.conversation.id)).toEqual(["Done"]);
    expect(
      await replyMessage(
        r,
        await perms(bob),
        bob,
        { conversationId: sent.conversation.id, source: "x" },
        RULES,
      ),
    ).toMatchObject({ problem: "no-reply" });
    await drop(bob, sent.conversation.id);
    expect(await r.messages.conversation(sent.conversation.id, bob.id)).toBeUndefined();
    await deleteAccount(r, carol, { posts: "keep", deletedName: "x" });
    expect(await systemMessage(r, { recipientId: carol.id, subject: "x", source: "y" })).toBeNull();
  });

  it("a banned member can still be answered, but not written to anew (as before)", async () => {
    const { conversation } = await send(alice, bob);
    await r.users.update(alice.id, { status: "banned" });
    expect((await answer(bob, conversation.id)).ok).toBe(true);
    expect(
      await sendMessage(r, await perms(bob), bob, { to: alice.username, subject: "x", source: "y" }, RULES),
    ).toMatchObject({ problem: "recipient-unknown" });
  });

  it("a package can change or refuse a message, and knows the conversation or that it is new", async () => {
    const asked: (Id | null)[] = [];
    const hooks: ContentHooks = {
      async beforeMessage({ conversation, draft }) {
        asked.push(conversation?.id ?? null);
        if (draft.source === "no") return { veto: { package: "ignore-users", code: "ignored" } };
        return { draft: { ...draft, source: draft.source.toUpperCase() } };
      },
    };
    const s = await send(alice, bob, "x", "loud", hooks);
    expect(s.message.source).toBe("LOUD");
    const refused = await replyMessage(
      r,
      await perms(bob),
      bob,
      { conversationId: s.conversation.id, source: "no" },
      { ...RULES, hooks },
    );
    expect(refused).toEqual({
      ok: false,
      problem: "refused",
      refusal: { package: "ignore-users", code: "ignored" },
    });
    expect(asked).toEqual([null, s.conversation.id]);
    const empties: ContentHooks = {
      beforeMessage: async ({ draft }) => ({ draft: { ...draft, source: "" } }),
    };
    expect(
      await sendMessage(
        r,
        await perms(alice),
        alice,
        { to: bob.username, subject: "x", source: "y" },
        { ...RULES, hooks: empties },
      ),
    ).toMatchObject({ problem: "body-missing" });
  });

  // ── the previous release, and what it left ──────────────────────────────────────────────

  /** A message as the previous release writes it: it doesn't know the new columns. */
  async function old(
    from: User | null,
    to: User,
    subject: string,
    at: number,
    o: { read?: boolean; from?: boolean; to?: boolean; source?: string } = {},
  ): Promise<Id> {
    const { rows } = await sql<{ id: number }>`insert into private_messages
      (sender_id, recipient_id, subject, source, created_at, read_at, sender_deleted, recipient_deleted)
      values (${from?.id ?? null}, ${to.id}, ${subject}, ${o.source ?? subject}, ${at}, ${o.read ? at + 1 : null},
        ${o.from === false ? 1 : 0}, ${o.to === false ? 1 : 0}) returning id`.execute(raw());
    return rows[0]!.id;
  }
  const groupAll = async () => {
    while ((await r.messages.group(100)).messages) {}
  };

  /** The same messages whatever gives them conversations: migration 0030 or group(). */
  async function history() {
    const ids = {
      hi: await old(alice, bob, "Hi", 100, { read: true }),
      re: await old(bob, alice, "Re: Hi", 200, { read: true }),
      again: await old(alice, bob, "Hi", 300, { read: true }),
      reAgain: await old(bob, alice, "RE: re: hi ", 400),
      lone: await old(bob, alice, "Re: Nothing here", 500, { read: true }),
      // phpBB2's two rows: the recipient's, and the sender's copy.
      inboxCopy: await old(carol, alice, "Swap", 600, { read: true, from: false }),
      sentCopy: await old(carol, alice, "Swap", 600, { read: true, to: false }),
      // Deleted unread by the previous release: read_at stayed empty.
      dropped: await old(alice, carol, "Dropped", 700, { to: false }),
      missing: await old(null, alice, "From nobody", 800, { read: true }),
      reMissing: await old(null, alice, "Re: From nobody", 900, { read: true }),
      self: await old(alice, alice, "Note to self", 1000),
    };
    return ids;
  }
  async function expectGrouped(ids: Awaited<ReturnType<typeof history>>) {
    const all = await sql<{
      id: number;
      conversation_id: number;
    }>`select id, conversation_id from private_messages`.execute(raw());
    const of = new Map(all.rows.map((m) => [m.id, m.conversation_id]));
    const c = Object.fromEntries(Object.entries(ids).map(([k, id]) => [k, of.get(id)]));
    expect(Object.values(c).every((id) => typeof id === "number")).toBe(true);
    expect(c.re).toBe(c.hi);
    expect(c.reAgain).toBe(c.again);
    expect(c.sentCopy).toBe(c.inboxCopy);
    // hi, again, lone, swap, dropped, missing, reMissing, self
    expect(new Set(Object.values(c)).size).toBe(8);
    const sources = async (u: User, id: number | undefined) =>
      ((await r.messages.allFor(u.id)) as PrivateMessage[])
        .filter((m) => m.conversationId === id)
        .map((m) => m.id);
    expect(await sources(alice, c.inboxCopy)).toEqual([ids.inboxCopy]);
    expect(await sources(carol, c.inboxCopy)).toEqual([ids.sentCopy]);
    expect((await inbox(alice)).map((row) => row.last?.id)).toEqual([
      ids.self,
      ids.reMissing,
      ids.missing,
      ids.dropped,
      ids.inboxCopy,
      ids.lone,
      ids.reAgain,
      ids.re,
    ]);
    expect((await inbox(bob)).map((row) => row.last?.id)).toEqual([ids.lone, ids.reAgain, ids.re]);
    expect((await inbox(carol)).map((row) => row.last?.id)).toEqual([ids.sentCopy]);
    // A missing sender is not the board.
    expect((await r.messages.conversation(c.missing!, alice.id))!).toMatchObject({
      starterId: null,
      board: false,
    });
    expect(await r.messages.unreadCount(alice.id)).toBe(2);
  }

  it("migration 0030 keeps every message, its state and who sees it", async () => {
    const fresh = await openTestDatabase(engine);
    const before = { db, r, alice, bob, carol };
    try {
      db = fresh;
      r = fresh.repos;
      await fresh.migrate();
      await installCorePermissions(r);
      // Back to the previous release's tables; then its data, then this migration again.
      for (const q of [
        "drop index pm_unread",
        "drop index pm_ungrouped",
        "drop index pm_conversation",
        "alter table private_messages drop column conversation_id",
        "alter table private_messages drop column edited_at",
        "drop table conversation_sides",
        "drop table conversations",
      ])
        await sql.raw(q).execute(raw());
      [alice, bob, carol] = (await Promise.all(
        ["alice", "bob", "carol"].map((name) => r.users.create({ username: name, email: null })),
      )) as [User, User, User];
      const ids = await history();
      const snapshot = () =>
        sql`select id, sender_id, recipient_id, subject, source, created_at, sender_deleted, recipient_deleted
          from private_messages order by id`.execute(raw());
      const was = (await snapshot()).rows;
      await migrations(fresh.dialect)["0030_conversations"]!.up(raw());
      expect((await snapshot()).rows).toEqual(was);
      await expectGrouped(ids);
      expect(
        await editMessage(r, await perms(alice), alice, { id: ids.dropped, source: "x" }, RULES),
      ).toMatchObject({ problem: "read" });
      // The next conversation gets an id of its own.
      expect((await send(alice, bob)).conversation.id).toBeGreaterThan(8);
      expect(await r.messages.repair(1)).toBe(0);
    } finally {
      ({ db, r, alice, bob, carol } = before);
      await fresh.close();
    }
  });

  it("the start-up job groups by the same rule", async () => {
    const ids = await history();
    expect(await r.messages.ungrouped()).toBe(true);
    await groupAll();
    expect(await r.messages.ungrouped()).toBe(false);
    await expectGrouped(ids);
  });

  it("an old replica's answer joins the conversation, also from two jobs at once", async () => {
    const { conversation } = await send(alice, bob, "Rolling");
    await r.messages.setArchived(alice.id, await shown(alice, conversation.id), true);
    const at = Date.now() + 1000;
    await old(bob, alice, "Re: Rolling", at, { source: "From the old one" });
    await old(bob, alice, "Fresh", at + 1);
    const [a, b] = await Promise.all([r.messages.group(100), r.messages.group(100)]);
    expect(a.messages + b.messages).toBe(2);
    expect((await inbox(alice)).map((c) => c.last?.source)).toEqual(["Fresh", "From the old one"]);
    expect(await read(alice, conversation.id)).toEqual(["Hello", "From the old one"]);
  });

  it("opens an old replica's message at once, before any job ran", async () => {
    const id = await old(alice, bob, "Quick", Date.now());
    expect((await openConversation(r, bob, { messageId: id }, 50))!.messages.items.map((m) => m.id)).toEqual([
      id,
    ]);
  });

  it("brings in line what an old replica deleted, and never shows it meanwhile", async () => {
    const { conversation, message } = await send(alice, bob, "Rolling", "One");
    const second = await answer(alice, conversation.id, "Secret two");
    // The previous release's own statement.
    await sql`update private_messages set recipient_deleted = 1 where id = ${second.message.id}`.execute(
      raw(),
    );
    const row = (await inbox(bob))[0]!;
    expect(row.last).toBeNull();
    expect(row.openAt).toBe(message.id);
    expect(await r.messages.repair(5)).toBe(1);
    expect((await inbox(bob))[0]!.last?.source).toBe("One");
    expect(
      await editMessage(r, await perms(alice), alice, { id: second.message.id, source: "x" }, RULES),
    ).toMatchObject({ problem: "read" });
    // Both sides deleted there: it removes the rows, this removes the conversation.
    await sql`delete from private_messages where conversation_id = ${conversation.id}`.execute(raw());
    await r.messages.repair(5);
    expect([await inbox(alice), await inbox(bob)]).toEqual([[], []]);
  });

  it("the previous release's reads and writes still work, answers included", async () => {
    const { conversation } = await send(alice, bob, "Old eyes");
    await answer(bob, conversation.id, "Hello from the new one");
    const folder = await sql<{ subject: string }>`select subject from private_messages
      where recipient_id = ${alice.id} and recipient_deleted = 0 order by created_at desc`.execute(raw());
    expect(folder.rows).toEqual([{ subject: "Re: Old eyes" }]);
  });

  it("the header's count reads the partial index", async () => {
    if (engine !== "sqlite") return;
    const plan = await sql<{ detail: string }>`explain query plan
      select count(distinct m.conversation_id) as c from private_messages m
      join conversation_sides s on s.conversation_id = m.conversation_id and s.user_id = m.recipient_id
      where m.recipient_id = ${1} and m.read_at is null and m.recipient_deleted = 0 and s.archived = 0`.execute(
      raw(),
    );
    expect(plan.rows.map((x) => x.detail).join("\n")).toContain("pm_unread");
  });
});
