// SPDX-License-Identifier: AGPL-3.0-or-later
// Private conversations (ADR 0035) for SQLite and Postgres. `private_messages` says who still has
// a copy and what is read; `conversation_sides` is each member's list, derived from it: whatever
// changes a conversation locks its row, then `refresh` brings both sides in line. On SQLite the
// transaction itself is the lock (BEGIN IMMEDIATE).
import {
  type Conversation,
  type ConversationRow,
  copyKey,
  type Id,
  type Page,
  type PrivateMessage,
  type PrivateMessageRepository,
  planConversations,
  replySubject,
  type ShownConversation,
  TITLE_MAX,
} from "@postmodem/core";
import { type ExpressionBuilder, type Kysely, type Selectable, sql } from "kysely";
import type { Dialect } from "./migrations.ts";
import type { Schema } from "./schema.ts";

type Db = Kysely<Schema>;
type MessageRow = Selectable<Schema["privateMessages"]>;

const atomic = <T>(db: Db, fn: (db: Db) => Promise<T>): Promise<T> =>
  db.isTransaction ? fn(db) : db.transaction().execute((trx) => fn(trx));

const CHUNK = 500;
function* chunks<T>(items: T[]) {
  for (let i = 0; i < items.length; i += CHUNK) yield items.slice(i, i + CHUNK);
}

/** The copies `userId` still has. Every read of a message for a member goes through this. */
const visibleTo = (userId: Id) => (eb: ExpressionBuilder<Schema, "privateMessages">) =>
  eb.or([
    eb.and([eb("privateMessages.recipientId", "=", userId), eb("privateMessages.recipientDeleted", "=", 0)]),
    eb.and([eb("privateMessages.senderId", "=", userId), eb("privateMessages.senderDeleted", "=", 0)]),
  ]);

const seenBy = (m: PrivateMessage, userId: Id) =>
  (m.recipientId === userId && !m.recipientDeleted) || (m.senderId === userId && !m.senderDeleted);

const toMessage = (m: MessageRow): PrivateMessage => ({
  id: m.id,
  conversationId: m.conversationId,
  senderId: m.senderId,
  recipientId: m.recipientId,
  subject: m.subject,
  source: m.source,
  createdAt: Number(m.createdAt),
  editedAt: m.editedAt === null ? null : Number(m.editedAt),
  readAt: m.readAt === null ? null : Number(m.readAt),
  senderDeleted: !!m.senderDeleted,
  recipientDeleted: !!m.recipientDeleted,
});

const toConversation = (c: Selectable<Schema["conversations"]>): Conversation => ({
  id: c.id,
  subject: c.subject,
  starterId: c.starterId,
  otherId: c.otherId,
  board: !!c.board,
});

/** Conversations always in id order, each once: the lock order. */
const inOrder = (shown: ShownConversation[]) =>
  [...new Map(shown.map((s) => [s.id, s])).values()].sort((a, b) => a.id - b.id);

export function messageRepository(db: Db, dialect: Dialect): PrivateMessageRepository {
  const lock = async (trx: Db, id: Id) => {
    const query = trx.selectFrom("conversations").selectAll().where("id", "=", id);
    return (dialect === "pg" ? query.forUpdate() : query).executeTakeFirst();
  };

  const latest = (trx: Db, conversationId: Id, userId: Id) =>
    trx
      .selectFrom("privateMessages")
      .select(["id", "createdAt"])
      .where("conversationId", "=", conversationId)
      .where(visibleTo(userId))
      .orderBy("createdAt", "desc")
      .orderBy("id", "desc")
      .limit(1)
      .executeTakeFirst();

  /**
   * Derives both sides from the messages, under the conversation's lock. A side with nothing left
   * goes, and so does a conversation without messages. `bringBack`: a new message arrived.
   */
  async function refresh(trx: Db, id: Id, bringBack = false) {
    const c = await trx.selectFrom("conversations").selectAll().where("id", "=", id).executeTakeFirst();
    if (!c) return;
    let sides = 0;
    for (const userId of new Set([c.starterId, c.otherId])) {
      if (userId === null) continue;
      const last = await latest(trx, id, userId);
      if (!last) {
        await trx
          .deleteFrom("conversationSides")
          .where("conversationId", "=", id)
          .where("userId", "=", userId)
          .execute();
        continue;
      }
      sides++;
      const now = { lastMessageId: last.id, lastAt: last.createdAt, ...(bringBack ? { archived: 0 } : {}) };
      await trx
        .insertInto("conversationSides")
        .values({ conversationId: id, userId, archived: 0, ...now })
        .onConflict((oc) => oc.columns(["conversationId", "userId"]).doUpdateSet(now))
        .execute();
    }
    if (!sides)
      await trx
        .deleteFrom("conversations")
        .where("id", "=", id)
        .where((eb) =>
          eb.not(eb.exists(eb.selectFrom("privateMessages").select("id").where("conversationId", "=", id))),
        )
        .execute();
  }

  /** Drops a member's copies up to `upTo`; unread ones count as read. A row nobody has goes. */
  async function drop(trx: Db, conversationId: Id | null, userId: Id, upTo: Id | null, now: number) {
    const which =
      conversationId === null
        ? sql<boolean>`conversation_id is null`
        : sql<boolean>`conversation_id = ${conversationId}`;
    let received = trx
      .updateTable("privateMessages")
      .set({ recipientDeleted: 1, readAt: sql<number>`coalesce(read_at, ${now})` })
      .where(which)
      .where("recipientId", "=", userId)
      .where("recipientDeleted", "=", 0);
    let sent = trx
      .updateTable("privateMessages")
      .set({ senderDeleted: 1 })
      .where(which)
      .where("senderId", "=", userId)
      .where("senderDeleted", "=", 0);
    if (upTo !== null) {
      received = received.where("id", "<=", upTo);
      sent = sent.where("id", "<=", upTo);
    }
    const n =
      Number((await received.executeTakeFirst()).numUpdatedRows) +
      Number((await sent.executeTakeFirst()).numUpdatedRows);
    if (n)
      await trx
        .deleteFrom("privateMessages")
        .where(which)
        .where((eb) => eb.or([eb("recipientId", "=", userId), eb("senderId", "=", userId)]))
        .where("recipientDeleted", "=", 1)
        .where((eb) => eb.or([eb("senderDeleted", "=", 1), eb("senderId", "is", null)]))
        .execute();
    return n;
  }

  const raw = async (trx: Db, id: Id) => {
    const r = await trx.selectFrom("privateMessages").selectAll().where("id", "=", id).executeTakeFirst();
    return r && toMessage(r);
  };

  const insert = async (
    trx: Db,
    m: Pick<
      PrivateMessage,
      "conversationId" | "senderId" | "recipientId" | "subject" | "source" | "createdAt"
    > & {
      readAt?: number | null;
    },
  ) => {
    const { id } = await trx
      .insertInto("privateMessages")
      .values({ ...m, editedAt: null, readAt: m.readAt ?? null, senderDeleted: 0, recipientDeleted: 0 })
      .returning("id")
      .executeTakeFirstOrThrow();
    return (await raw(trx, id))!;
  };

  const isOnly = async (trx: Db, conversationId: Id) => {
    const rows = await trx
      .selectFrom("privateMessages")
      .select("id")
      .where("conversationId", "=", conversationId)
      .limit(2)
      .execute();
    return rows.length === 1;
  };

  const newestSeen = async (trx: Db, conversationId: Id, userId: Id) => {
    const r = await trx
      .selectFrom("privateMessages")
      .select((eb) => eb.fn.max("id").as("id"))
      .where("conversationId", "=", conversationId)
      .where(visibleTo(userId))
      .executeTakeFirst();
    return Number(r?.id ?? 0);
  };

  /** Gives one pair's messages their conversations (see planConversations). */
  async function groupPair(trx: Db, senderId: Id | null, recipientId: Id) {
    if (dialect === "pg") {
      // The pair's accounts are the lock: two replicas mustn't both start the same conversation.
      const people = [senderId, recipientId].filter((id): id is Id => id !== null).sort((a, b) => a - b);
      for (const id of people)
        await trx.selectFrom("users").select("id").where("id", "=", id).forUpdate().execute();
    }
    const between = (eb: ExpressionBuilder<Schema, "privateMessages">) =>
      senderId === null
        ? eb.and([eb("senderId", "is", null), eb("recipientId", "=", recipientId)])
        : eb.or([
            eb.and([eb("senderId", "=", senderId), eb("recipientId", "=", recipientId)]),
            eb.and([eb("senderId", "=", recipientId), eb("recipientId", "=", senderId)]),
          ]);
    const heading = ["id", "senderId", "recipientId", "subject", "createdAt"] as const;
    const messages = (
      await trx
        .selectFrom("privateMessages")
        .select(heading)
        .where("conversationId", "is", null)
        .where(between)
        .execute()
    ).map((m) => ({ ...m, createdAt: Number(m.createdAt) }));
    if (!messages.length) return { messages: 0, conversations: 0, unmatched: 0 };
    const existing =
      senderId === null
        ? []
        : await trx
            .selectFrom("conversations")
            .select(["id", "subject"])
            .where("board", "=", 0)
            .where((eb) =>
              eb.or([
                eb.and([eb("starterId", "=", senderId), eb("otherId", "=", recipientId)]),
                eb.and([eb("starterId", "=", recipientId), eb("otherId", "=", senderId)]),
              ]),
            )
            .orderBy("id")
            .execute();
    const times = messages.map((m) => m.createdAt);
    const copies = await trx
      .selectFrom("privateMessages")
      .select([...heading, "conversationId"])
      .where("conversationId", "is not", null)
      .where(between)
      .where(
        "createdAt",
        ">=",
        times.reduce((a, b) => Math.min(a, b)),
      )
      .where(
        "createdAt",
        "<=",
        times.reduce((a, b) => Math.max(a, b)),
      )
      .execute();
    const plan = planConversations(
      messages,
      existing,
      new Map(copies.map((m) => [copyKey({ ...m, createdAt: Number(m.createdAt) }), m.conversationId!])),
    );
    const put = async (conversationId: Id, ids: Id[]) => {
      for (const part of chunks(ids))
        await trx.updateTable("privateMessages").set({ conversationId }).where("id", "in", part).execute();
      await refresh(trx, conversationId, true);
    };
    for (const id of [...plan.joined.keys()].sort((a, b) => a - b)) {
      await lock(trx, id);
      await put(id, plan.joined.get(id)!);
    }
    for (const c of plan.started) {
      const { id } = await trx
        .insertInto("conversations")
        .values({ subject: c.subject, starterId: c.starterId, otherId: c.otherId, board: 0 })
        .returning("id")
        .executeTakeFirstOrThrow();
      await put(id, c.messages);
    }
    return { messages: messages.length, conversations: plan.started.length, unmatched: plan.unmatched };
  }

  const repo: PrivateMessageRepository = {
    start: (m) =>
      atomic(db, async (trx) => {
        const row = await trx
          .insertInto("conversations")
          .values({ subject: m.subject, starterId: m.starterId, otherId: m.otherId, board: m.board ? 1 : 0 })
          .returningAll()
          .executeTakeFirstOrThrow();
        const message = await insert(trx, {
          conversationId: row.id,
          senderId: m.starterId,
          recipientId: m.otherId,
          subject: m.subject,
          source: m.source,
          createdAt: m.createdAt,
          readAt: m.readAt ?? null,
        });
        await refresh(trx, row.id, true);
        return { conversation: toConversation(row), message };
      }),

    reply: (m) =>
      atomic(db, async (trx) => {
        const c = await lock(trx, m.conversationId);
        if (!c) throw new Error(`conversation ${m.conversationId} does not exist`);
        const pair = [c.starterId, c.otherId];
        if (
          c.board ||
          m.senderId === m.recipientId ||
          !pair.includes(m.senderId) ||
          !pair.includes(m.recipientId)
        )
          throw new Error(`conversation ${m.conversationId} is not between these members`);
        const waiting = await trx
          .selectFrom("privateMessages")
          .select("id")
          .where("conversationId", "=", c.id)
          .where("recipientId", "=", m.recipientId)
          .where("recipientDeleted", "=", 0)
          .where("readAt", "is", null)
          .limit(1)
          .executeTakeFirst();
        const message = await insert(trx, {
          conversationId: c.id,
          senderId: m.senderId,
          recipientId: m.recipientId,
          // What the previous release shows, and its own replies look like.
          subject: replySubject(c.subject, TITLE_MAX),
          source: m.source,
          createdAt: m.createdAt,
          readAt: m.readAt ?? null,
        });
        await refresh(trx, c.id, true);
        return { message, first: !waiting };
      }),

    async conversation(id, userId, options) {
      const c = options?.lock
        ? await lock(db, id)
        : await db.selectFrom("conversations").selectAll().where("id", "=", id).executeTakeFirst();
      return c && (await latest(db, id, userId)) ? toConversation(c) : undefined;
    },

    async get(id, userId) {
      const m = await raw(db, id);
      return m && seenBy(m, userId) ? m : undefined;
    },

    async context(id, userId, before) {
      const m = await repo.get(id, userId);
      if (!m) return [];
      const earlier = await db
        .selectFrom("privateMessages")
        .selectAll()
        .where("conversationId", "=", m.conversationId)
        .where(visibleTo(userId))
        .where((eb) =>
          eb.or([
            eb("createdAt", "<", m.createdAt),
            eb.and([eb("createdAt", "=", m.createdAt), eb("id", "<", m.id)]),
          ]),
        )
        .orderBy("createdAt", "desc")
        .orderBy("id", "desc")
        .limit(before)
        .execute();
      return [...earlier.map(toMessage).reverse(), m];
    },

    async isArchived(id, userId) {
      const r = await db
        .selectFrom("conversationSides")
        .select("archived")
        .where("conversationId", "=", id)
        .where("userId", "=", userId)
        .executeTakeFirst();
      return !!r?.archived;
    },

    async list(userId, archived, page): Promise<Page<ConversationRow>> {
      const base = db
        .selectFrom("conversationSides")
        .where("userId", "=", userId)
        .where("archived", "=", archived ? 1 : 0);
      const { c } = await base.select((eb) => eb.fn.countAll().as("c")).executeTakeFirstOrThrow();
      const sides = await base
        .selectAll()
        .orderBy("lastAt", "desc")
        .orderBy("conversationId", "desc")
        .limit(page.perPage)
        .offset((page.page - 1) * page.perPage)
        .execute();
      const total = Number(c);
      const paged = {
        total,
        page: page.page,
        perPage: page.perPage,
        pages: Math.max(1, Math.ceil(total / page.perPage)),
      };
      const ids = sides.map((s) => s.conversationId);
      if (!ids.length) return { items: [], ...paged };
      const conversations = new Map(
        (await db.selectFrom("conversations").selectAll().where("id", "in", ids).execute()).map((row) => [
          row.id,
          toConversation(row),
        ]),
      );
      // Only a copy the member still has: the previous release may have deleted this one.
      const last = new Map(
        (
          await db
            .selectFrom("privateMessages")
            .selectAll()
            .where(
              "id",
              "in",
              sides.map((s) => s.lastMessageId),
            )
            .where(visibleTo(userId))
            .execute()
        ).map((row) => [row.id, toMessage(row)]),
      );
      const newest = new Map(
        (
          await db
            .selectFrom("privateMessages")
            .select(["conversationId", (eb) => eb.fn.max("id").as("id")])
            .where("conversationId", "in", ids)
            .where(visibleTo(userId))
            .groupBy("conversationId")
            .execute()
        ).map((row) => [row.conversationId, Number(row.id)]),
      );
      const unread = new Map<Id, Id[]>();
      for (const row of await db
        .selectFrom("privateMessages")
        .select(["id", "conversationId"])
        .where("conversationId", "in", ids)
        .where("recipientId", "=", userId)
        .where("recipientDeleted", "=", 0)
        .where("readAt", "is", null)
        .orderBy("createdAt")
        .orderBy("id")
        .execute()) {
        const waiting = unread.get(row.conversationId!);
        if (waiting) waiting.push(row.id);
        else unread.set(row.conversationId!, [row.id]);
      }
      return {
        items: sides.flatMap((s) => {
          const conversation = conversations.get(s.conversationId);
          if (!conversation) return [];
          const waiting = unread.get(s.conversationId) ?? [];
          const shown = last.get(s.lastMessageId) ?? null;
          return [
            {
              conversation,
              archived: !!s.archived,
              last: shown,
              lastAt: Number(s.lastAt),
              unread: waiting.length,
              openAt: waiting[0] ?? shown?.id ?? null,
              upTo: newest.get(s.conversationId) ?? 0,
            },
          ];
        }),
        ...paged,
      };
    },

    async position(m, userId) {
      const r = await db
        .selectFrom("privateMessages")
        .select((eb) => eb.fn.countAll().as("c"))
        .where("conversationId", "=", m.conversationId)
        .where(visibleTo(userId))
        .where((eb) =>
          eb.or([
            eb("createdAt", "<", m.createdAt),
            eb.and([eb("createdAt", "=", m.createdAt), eb("id", "<", m.id)]),
          ]),
        )
        .executeTakeFirstOrThrow();
      return Number(r.c);
    },

    async open(conversationId, userId, page, now) {
      const mine = db
        .selectFrom("privateMessages")
        .where("conversationId", "=", conversationId)
        .where(visibleTo(userId));
      // First: a message that comes while this runs may be shown, but isn't archived or deleted.
      const upTo = await newestSeen(db, conversationId, userId);
      const { c } = await mine.select((eb) => eb.fn.countAll().as("c")).executeTakeFirstOrThrow();
      const headings = await mine
        .select(["id", "recipientId", "readAt"])
        .orderBy("createdAt")
        .orderBy("id")
        .limit(page.perPage)
        .offset((page.page - 1) * page.perPage)
        .execute();
      const total = Number(c);
      const ids = headings.map((m) => m.id);
      const unread = headings.filter((m) => m.recipientId === userId && m.readAt === null).map((m) => m.id);
      const fresh = new Set<Id>();
      if (unread.length)
        await atomic(db, async (trx) => {
          await lock(trx, conversationId);
          const marked = await trx
            .updateTable("privateMessages")
            .set({ readAt: now })
            .where("id", "in", unread)
            .where("recipientId", "=", userId)
            .where("recipientDeleted", "=", 0)
            .where("readAt", "is", null)
            .returning("id")
            .execute();
          for (const m of marked) fresh.add(m.id);
        });
      const rows = ids.length
        ? await mine
            .selectAll()
            .where("id", "in", ids)
            .where((eb) => eb.or([eb("recipientId", "!=", userId), eb("readAt", "is not", null)]))
            .orderBy("createdAt")
            .orderBy("id")
            .execute()
        : [];
      return {
        items: rows.map(toMessage),
        total,
        page: page.page,
        perPage: page.perPage,
        pages: Math.max(1, Math.ceil(total / page.perPage)),
        fresh,
        upTo,
      };
    },

    edit: (id, senderId, change) =>
      atomic(db, async (trx) => {
        const m = await raw(trx, id);
        if (!m) return false;
        if (m.conversationId !== null) await lock(trx, m.conversationId);
        const rename =
          change.subject !== undefined && m.conversationId !== null && (await isOnly(trx, m.conversationId));
        const r = await trx
          .updateTable("privateMessages")
          .set({
            source: change.source,
            editedAt: change.editedAt,
            ...(rename ? { subject: change.subject! } : {}),
          })
          .where("id", "=", id)
          .where("senderId", "=", senderId)
          .where("senderDeleted", "=", 0)
          .where("readAt", "is", null)
          .where("recipientDeleted", "=", 0)
          .executeTakeFirst();
        if (!Number(r.numUpdatedRows)) return false;
        if (rename)
          await trx
            .updateTable("conversations")
            .set({ subject: change.subject! })
            .where("id", "=", m.conversationId!)
            .execute();
        return true;
      }),

    async isOnly(id) {
      const m = await raw(db, id);
      return !!m && m.conversationId !== null && isOnly(db, m.conversationId);
    },

    withdraw: (id, senderId) =>
      atomic(db, async (trx) => {
        const m = await raw(trx, id);
        if (!m) return false;
        if (m.conversationId !== null) await lock(trx, m.conversationId);
        const r = await trx
          .deleteFrom("privateMessages")
          .where("id", "=", id)
          .where("senderId", "=", senderId)
          .where("senderDeleted", "=", 0)
          .where("readAt", "is", null)
          .where("recipientDeleted", "=", 0)
          .executeTakeFirst();
        if (!Number(r.numDeletedRows)) return false;
        if (m.conversationId === null) return "gone";
        await refresh(trx, m.conversationId);
        return (await latest(trx, m.conversationId, senderId)) ? "withdrawn" : "gone";
      }),

    setArchived: (userId, shown, archived) =>
      atomic(db, async (trx) => {
        const changed: Id[] = [];
        for (const { id, upTo } of inOrder(shown)) {
          if (!(await lock(trx, id))) continue;
          if (archived && (await newestSeen(trx, id, userId)) > upTo) continue;
          const r = await trx
            .updateTable("conversationSides")
            .set({ archived: archived ? 1 : 0 })
            .where("conversationId", "=", id)
            .where("userId", "=", userId)
            .where("archived", "=", archived ? 0 : 1)
            .executeTakeFirst();
          if (Number(r.numUpdatedRows)) changed.push(id);
        }
        return changed;
      }),

    deleteFor: (userId, shown, now) =>
      atomic(db, async (trx) => {
        const out = { deleted: [] as Id[], kept: [] as Id[] };
        for (const { id, upTo } of inOrder(shown)) {
          if (!(await lock(trx, id))) continue;
          if (!(await drop(trx, id, userId, upTo, now))) continue;
          await refresh(trx, id);
          out.deleted.push(id);
          if (await latest(trx, id, userId)) out.kept.push(id);
        }
        return out;
      }),

    eraseFor: (userId, now) =>
      atomic(db, async (trx) => {
        const mine = await trx
          .selectFrom("privateMessages")
          .select("conversationId")
          .distinct()
          .where(visibleTo(userId))
          .execute();
        const ids = mine.map((m) => m.conversationId);
        for (const id of ids.filter((i): i is Id => i !== null).sort((a, b) => a - b)) {
          await lock(trx, id);
          await drop(trx, id, userId, null, now);
          await refresh(trx, id);
        }
        if (ids.includes(null)) await drop(trx, null, userId, null, now);
      }),

    async unreadCount(userId) {
      // The conditions of the partial index pm_unread, word for word, or SQLite wouldn't use it.
      const r = await sql<{ c: number }>`
        select count(distinct m.conversation_id) as c from private_messages m
        join conversation_sides s on s.conversation_id = m.conversation_id and s.user_id = m.recipient_id
        where m.recipient_id = ${userId} and m.read_at is null and m.recipient_deleted = 0
          and s.archived = 0`.execute(db);
      return Number(r.rows[0]?.c ?? 0);
    },

    async allFor(userId) {
      const rows = await db
        .selectFrom("privateMessages")
        .selectAll()
        .where(visibleTo(userId))
        .orderBy("createdAt")
        .orderBy("id")
        .execute();
      return rows.map(toMessage);
    },

    async archivedIds(userId) {
      const rows = await db
        .selectFrom("conversationSides")
        .select("conversationId")
        .where("userId", "=", userId)
        .where("archived", "=", 1)
        .execute();
      return new Set(rows.map((r) => r.conversationId));
    },

    async insertMany(rows) {
      for (const part of chunks(rows))
        await db
          .insertInto("privateMessages")
          .values(
            part.map((m) => ({
              ...m,
              conversationId: null,
              editedAt: null,
              senderDeleted: m.senderDeleted ? 1 : 0,
              recipientDeleted: m.recipientDeleted ? 1 : 0,
            })),
          )
          .execute();
    },

    async group(pairs) {
      const waiting = await db
        .selectFrom("privateMessages")
        .select(["senderId", "recipientId"])
        .distinct()
        .where(sql<boolean>`conversation_id is null`)
        .limit(pairs)
        .execute();
      const done = { messages: 0, conversations: 0, unmatched: 0 };
      const seen = new Set<string>();
      for (const { senderId, recipientId } of waiting) {
        const pair =
          senderId === null ? `null ${recipientId}` : [senderId, recipientId].sort((a, b) => a - b).join(" ");
        if (seen.has(pair)) continue;
        seen.add(pair);
        const r = await atomic(db, (trx) => groupPair(trx, senderId, recipientId));
        done.messages += r.messages;
        done.conversations += r.conversations;
        done.unmatched += r.unmatched;
      }
      return done;
    },

    async ungrouped() {
      const r = await db
        .selectFrom("privateMessages")
        .select("id")
        .where(sql<boolean>`conversation_id is null`)
        .limit(1)
        .executeTakeFirst();
      return !!r;
    },

    async repair(now) {
      // The previous release deletes an unread message without reading it: its author mustn't be
      // able to change what nobody will open.
      await db
        .updateTable("privateMessages")
        .set({ readAt: now })
        .where("recipientDeleted", "=", 1)
        .where("readAt", "is", null)
        .execute();
      const stale = await sql<{ id: number }>`
        select distinct s.conversation_id as id from conversation_sides s
        left join private_messages m on m.id = s.last_message_id
          and ((m.recipient_id = s.user_id and m.recipient_deleted = 0)
            or (m.sender_id = s.user_id and m.sender_deleted = 0))
        where m.id is null order by s.conversation_id`.execute(db);
      for (const { id } of stale.rows)
        await atomic(db, async (trx) => {
          if (await lock(trx, id)) await refresh(trx, id);
        });
      return stale.rows.length;
    },

    archiveSaved: (saved) =>
      atomic(db, async (trx) => {
        const sides = new Map<string, { id: Id; userId: Id }>();
        for (const part of chunks([...saved])) {
          const rows = await trx.selectFrom("privateMessages").selectAll().where("id", "in", part).execute();
          for (const m of rows.map(toMessage))
            for (const userId of [m.senderId, m.recipientId])
              if (userId !== null && m.conversationId !== null && seenBy(m, userId))
                sides.set(`${m.conversationId} ${userId}`, { id: m.conversationId, userId });
        }
        let archived = 0;
        for (const { id, userId } of sides.values()) {
          const seen = await trx
            .selectFrom("privateMessages")
            .select("id")
            .where("conversationId", "=", id)
            .where(visibleTo(userId))
            .execute();
          if (!seen.every((m) => saved.has(m.id))) continue;
          await trx
            .updateTable("conversationSides")
            .set({ archived: 1 })
            .where("conversationId", "=", id)
            .where("userId", "=", userId)
            .execute();
          archived++;
        }
        return archived;
      }),
  };
  return repo;
}
