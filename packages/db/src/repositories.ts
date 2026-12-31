// SPDX-License-Identifier: AGPL-3.0-or-later
// One implementation of the core repository ports for SQLite and Postgres (ADR 0013).
// Counters (topic/post counts, last posts) are not maintained on every insert here: the
// importer writes in bulk and then calls recount(); posting (M2) will update them incrementally.
import {
  type AuditEntry,
  type Ban,
  boardMail,
  childPath,
  depthOf,
  type Effect,
  type Grant,
  type Group,
  type GroupKind,
  hideOnline,
  type Id,
  type Invite,
  idsOf,
  type Job,
  type JobStatus,
  type MassMailing,
  type Membership,
  type Node,
  type NodeKind,
  nameKey,
  type Page,
  type PageRequest,
  type PasswordScheme,
  PLACES,
  type Place,
  type Post,
  type PostOptions,
  type PrivateMessage,
  type ProfileField,
  type PrunableTopics,
  type PruningRule,
  planMove,
  type Rank,
  type Repositories,
  type Role,
  rootPath,
  SEARCH_RESULTS_MAX,
  SESSION_TOUCH_MS,
  type Session,
  type Smiley,
  SORTABLE_KEY,
  type Subject,
  skeleton,
  slugify,
  sortColumn,
  type Topic,
  USER_SLUG_MAX,
  type User,
  type UserStatus,
} from "@postmodem/core";
import { type ExpressionBuilder, type Insertable, type Kysely, type Selectable, sql } from "kysely";

import { fieldStore } from "./platform.ts";
import type {
  JobsTable,
  MembershipsTable,
  NodesTable,
  PostsTable,
  RanksTable,
  Schema,
  SessionsTable,
  TopicsTable,
  UsersTable,
} from "./schema.ts";

type Db = Kysely<Schema>;
const PUBLIC = ["core:public"];

/** Run fn in a transaction unless we're already inside one (no nested transactions). */
const atomic = <T>(db: Db, fn: (db: Db) => Promise<T>): Promise<T> =>
  db.isTransaction ? fn(db) : db.transaction().execute((trx) => fn(trx));

const pending = () => `__pending_${Math.random().toString(36).slice(2)}`;

/** The SQL literal of a sortable field's key: only keys of the strict grammar are inlined. */
function sortKeyLiteral(key: string) {
  if (!SORTABLE_KEY.test(key)) throw new Error(`not a sortable field key: ${key}`);
  return sql.lit(key);
}

const SORT_COLUMN = { vText: "v_text", vInt: "v_int" } as const;

/**
 * Keeps the partial index a sortable profile field's member-list order reads (PLATFORM-SERVICES
 * §5: "partial indexes on (field_id, v_*) are created only for fields declared sortable"). The
 * index is named after the field's id; it is dropped and made again only when the column it
 * covers changes, so reordering fields builds nothing.
 */
async function syncSortIndex(
  db: Db,
  id: Id,
  before: Pick<ProfileField, "type" | "placements"> | null,
  after: Pick<ProfileField, "key" | "type" | "placements"> | null,
) {
  const was = before && sortColumn(before);
  const now = after && SORTABLE_KEY.test(after.key) ? sortColumn(after) : null;
  if (was === now) return;
  const name = sql.id(`field_values_user_sort_${Number(id)}`);
  await sql`drop index if exists ${name}`.execute(db);
  if (now && after)
    await sql`create index if not exists ${name} on field_values_user (field, ${sql.id(SORT_COLUMN[now])}) where field = ${sortKeyLiteral(after.key)}`.execute(
      db,
    );
}

async function uniqueSlug(
  db: Db,
  table: "nodes" | "topics" | "users",
  base: string,
  id: Id,
  fallback: string,
) {
  const slug = base || fallback;
  const clash = await db
    .selectFrom(table)
    .select("id")
    .where("slug", "=", slug)
    .where("id", "!=", id)
    .executeTakeFirst();
  return clash ? `${slug}-${id}` : slug;
}

const SLUG_KIND = { nodes: "node", topics: "topic", users: "user" } as const;

/** Gives a renamed entity a new slug and keeps the old one resolving (ADR 0012). */
async function reslug(db: Db, table: "nodes" | "topics" | "users", id: Id, title: string, max = 80) {
  const row = await db.selectFrom(table).select("slug").where("id", "=", id).executeTakeFirst();
  if (!row) return;
  const fallback = `${SLUG_KIND[table]}-${id}`;
  const base = slugify(title, max);
  // Imported topics carry their id (`title-123`); keep that shape so renames don't collide.
  const keepsId = table === "topics" && row.slug.endsWith(`-${id}`);
  const wanted = keepsId ? `${base || "topic"}-${id}` : base;
  const slug = await uniqueSlug(db, table, wanted, id, fallback);
  if (slug === row.slug) return;
  await db
    .insertInto("slugHistory")
    .values({ kind: SLUG_KIND[table], slug: row.slug, entityId: id, createdAt: Date.now() })
    .onConflict((oc) => oc.columns(["kind", "slug"]).doUpdateSet({ entityId: id }))
    .execute();
  await db.updateTable(table).set({ slug }).where("id", "=", id).execute();
}

type ProfileFieldRow = Selectable<Schema["profileFields"]>;

function toProfileField(r: ProfileFieldRow): ProfileField {
  return {
    id: Number(r.id),
    key: r.key,
    title: r.title,
    titleKey: r.titleKey,
    help: r.help,
    type: r.type as ProfileField["type"],
    options: JSON.parse(r.options) as string[],
    min: r.minValue === null ? null : Number(r.minValue),
    max: r.maxValue === null ? null : Number(r.maxValue),
    required: !!r.required,
    visibility: r.visibility as ProfileField["visibility"],
    editable: r.editable as ProfileField["editable"],
    placements: JSON.parse(r.placements) as ProfileField["placements"],
    position: Number(r.position),
  };
}

/** The columns a (partial) profile field sets. */
function profileFieldRow(f: Partial<Omit<ProfileField, "id" | "key">>) {
  const row: Partial<Insertable<Schema["profileFields"]>> = {};
  if (f.title !== undefined) row.title = f.title;
  if (f.titleKey !== undefined) row.titleKey = f.titleKey;
  if (f.help !== undefined) row.help = f.help;
  if (f.type !== undefined) row.type = f.type;
  if (f.options !== undefined) row.options = JSON.stringify(f.options);
  if (f.min !== undefined) row.minValue = f.min;
  if (f.max !== undefined) row.maxValue = f.max;
  if (f.required !== undefined) row.required = f.required ? 1 : 0;
  if (f.visibility !== undefined) row.visibility = f.visibility;
  if (f.editable !== undefined) row.editable = f.editable;
  if (f.placements !== undefined) row.placements = JSON.stringify(f.placements);
  if (f.position !== undefined) row.position = f.position;
  return row as Insertable<Schema["profileFields"]>;
}

function paginate<T>(items: T[], total: number, p: PageRequest): Page<T> {
  return { items, total, page: p.page, perPage: p.perPage, pages: Math.max(1, Math.ceil(total / p.perPage)) };
}
const offset = (p: PageRequest) => (Math.max(1, p.page) - 1) * p.perPage;
const n = (v: unknown) => Number(v ?? 0);

const toNode = (r: Selectable<NodesTable>): Node => ({
  id: r.id,
  parentId: r.parentId,
  path: r.path,
  depth: r.depth,
  position: r.position,
  kind: r.kind as NodeKind,
  title: r.title,
  slug: r.slug,
  description: r.description,
  linkUrl: r.linkUrl,
  locked: r.locked === 1,
  topicCount: n(r.topicCount),
  postCount: n(r.postCount),
  lastPostId: r.lastPostId,
  visibility: r.visibility,
  createdAt: n(r.createdAt),
  updatedAt: n(r.updatedAt),
});

const toTopic = (r: Selectable<TopicsTable>): Topic => ({
  id: r.id,
  nodeId: r.nodeId,
  title: r.title,
  slug: r.slug,
  authorId: r.authorId,
  authorName: r.authorName,
  type: r.type,
  locked: r.locked === 1,
  movedToTopicId: r.movedToTopicId,
  replyCount: n(r.replyCount),
  viewCount: n(r.viewCount),
  firstPostId: r.firstPostId,
  lastPostId: r.lastPostId,
  lastPostAt: r.lastPostAt === null ? null : n(r.lastPostAt),
  visibility: r.visibility,
  createdAt: n(r.createdAt),
  updatedAt: n(r.updatedAt),
});

const toMembership = (r: Selectable<MembershipsTable>): Membership => ({
  groupId: r.groupId,
  userId: r.userId,
  role: r.role as Membership["role"],
  pending: r.pending === 1,
});

/** The post switches that were given, as columns (#140). */
const postOptions = (o: Partial<PostOptions>) => ({
  ...(o.bbcode !== undefined ? { bbcode: Number(o.bbcode) } : {}),
  ...(o.smilies !== undefined ? { smilies: Number(o.smilies) } : {}),
  ...(o.signature !== undefined ? { signature: Number(o.signature) } : {}),
});

const toPost = (r: Selectable<PostsTable>): Post => ({
  id: r.id,
  topicId: r.topicId,
  nodeId: r.nodeId,
  authorId: r.authorId,
  authorName: r.authorName,
  subject: r.subject,
  source: r.source,
  format: r.format,
  rendered: r.rendered,
  renderVersion: r.renderVersion,
  visibility: r.visibility,
  createdAt: n(r.createdAt),
  editedAt: r.editedAt === null ? null : n(r.editedAt),
  editCount: r.editCount,
  bbcode: r.bbcode === 1,
  smilies: r.smilies === 1,
  signature: r.signature === 1,
});

const toRank = (r: Selectable<RanksTable>): Rank => ({
  id: r.id,
  title: r.title,
  titleKey: r.titleKey,
  minPosts: r.minPosts === null ? null : n(r.minPosts),
  special: r.special === 1,
  image: r.image,
});

const toUser = (r: Selectable<UsersTable>): User => ({
  id: r.id,
  username: r.username,
  usernameKey: r.usernameKey,
  slug: r.slug,
  email: r.email,
  origin: r.origin,
  status: r.status as UserStatus,
  createdAt: n(r.createdAt),
  lastSeenAt: r.lastSeenAt === null ? null : n(r.lastSeenAt),
  lastVisitAt: r.lastVisitAt === null ? null : n(r.lastVisitAt),
  postCount: n(r.postCount),
  rankId: r.rankId,
  signatureSource: r.signatureSource,
  signatureFormat: r.signatureFormat,
  avatar: r.avatar,
  locale: r.locale,
  timezone: r.timezone,
  rulesVersion: r.rulesVersion === null ? null : n(r.rulesVersion),
  rulesAcceptedAt: r.rulesAcceptedAt === null ? null : n(r.rulesAcceptedAt),
  confirmedAge: r.confirmedAge,
  ageConfirmedAt: r.ageConfirmedAt === null ? null : n(r.ageConfirmedAt),
  notifyPm: !!r.notifyPm,
  allowEmail: !!r.allowEmail,
  autoWatch: !!r.autoWatch,
});

const toJob = (r: Selectable<JobsTable>): Job => ({
  id: n(r.id),
  type: r.type,
  payload: JSON.parse(r.payload),
  status: r.status as JobStatus,
  runAt: n(r.runAt),
  attempts: n(r.attempts),
  maxAttempts: n(r.maxAttempts),
  lockedBy: r.lockedBy,
  lockedUntil: r.lockedUntil === null ? null : n(r.lockedUntil),
  lastError: r.lastError,
  createdAt: n(r.createdAt),
  finishedAt: r.finishedAt === null ? null : n(r.finishedAt),
});

const toSession = (r: Selectable<SessionsTable>): Session => ({
  id: r.id,
  userId: n(r.userId),
  createdAt: n(r.createdAt),
  lastSeenAt: n(r.lastSeenAt),
  expiresAt: n(r.expiresAt),
  userAgent: r.userAgent,
  ip: r.ip,
});

/** When a session was last used: its row is touched every 5 minutes, its place every 10 seconds. */
const SEEN = sql`case when s.place_at > s.last_seen_at then s.place_at else s.last_seen_at end`;

/**
 * Who is online (ADR 0033): `active (user_id, seen)`, active members with an unexpired session
 * used since. `last_seen_at` lags by up to SESSION_TOUCH_MS, so sessions that much older are
 * looked at too. "materialized" keeps SQLite on the sessions_last_seen index; without it, it
 * walks every session there is.
 */
const onlineMembers = (since: number, now: number) => sql`recent as materialized (
    select user_id, last_seen_at, place_at from sessions
    where last_seen_at >= ${since - SESSION_TOUCH_MS} and expires_at > ${now}),
  active as (
    select s.user_id, max(${SEEN}) as seen
    from recent s join users u on u.id = s.user_id and u.status = 'active'
    group by s.user_id having max(${SEEN}) >= ${since})`;

/** Members who hide their status (#134). Only choices that differ from the default are stored. */
const hiddenJoin = sql`left join user_preferences h
  on h.user_id = a.user_id and h.key = ${hideOnline.key} and h.value = 'true'`;

const toPlace = (kind: string, id: number | null): Place => {
  const known = PLACES.find((k) => k === kind) ?? "other";
  return { kind: known, id: known === "forum" || known === "topic" ? id : null };
};

const emailKey = (email: string | null | undefined) => (email ? email.trim().toLowerCase() : null);

const subjectToRow = (s: Subject) => ({ subjectType: s.type, subjectId: "id" in s ? s.id : null });
const rowToSubject = (type: string, id: number | null): Subject =>
  type === "group" || type === "user" ? ({ type, id: id! } as Subject) : ({ type } as Subject);

export function createRepositories(db: Db, dialect: "sqlite" | "pg"): Repositories {
  const nodes: Repositories["nodes"] = {
    async create(input) {
      return atomic(db, async (db) => {
        const self = createRepositories(db, dialect); // queries inside a transaction must use it
        const now = input.createdAt ?? Date.now();
        const parent = input.parentId === null ? undefined : await self.nodes.get(input.parentId);
        if (input.parentId !== null && !parent)
          throw new Error(`parent node ${input.parentId} does not exist`);
        const { id } = await db
          .insertInto("nodes")
          .values({
            ...(input.id !== undefined ? { id: input.id } : {}),
            parentId: input.parentId,
            path: "",
            depth: 0,
            position: input.position ?? 0,
            kind: input.kind,
            title: input.title,
            slug: pending(),
            description: input.description ?? "",
            linkUrl: input.linkUrl ?? null,
            locked: input.locked ? 1 : 0,
            topicCount: 0,
            postCount: 0,
            lastPostId: null,
            visibility: "core:public",
            createdAt: now,
            updatedAt: now,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        const path = parent ? childPath(parent.path, id) : rootPath(id);
        const slug = await uniqueSlug(
          db,
          "nodes",
          input.slug ?? slugify(input.title),
          id,
          `${input.kind}-${id}`,
        );
        await db
          .updateTable("nodes")
          .set({ path, depth: depthOf(path), slug })
          .where("id", "=", id)
          .execute();
        return (await self.nodes.get(id))!;
      });
    },
    async get(id) {
      const r = await db.selectFrom("nodes").selectAll().where("id", "=", id).executeTakeFirst();
      return r && toNode(r);
    },
    async bySlug(slug) {
      const r = await db.selectFrom("nodes").selectAll().where("slug", "=", slug).executeTakeFirst();
      return r && toNode(r);
    },
    async children(parentId) {
      let q = db.selectFrom("nodes").selectAll();
      q = parentId === null ? q.where("parentId", "is", null) : q.where("parentId", "=", parentId);
      return (await q.orderBy("position").orderBy("id").execute()).map(toNode);
    },
    async tree() {
      const all = (await db.selectFrom("nodes").selectAll().orderBy("position").orderBy("id").execute()).map(
        toNode,
      );
      const byParent = new Map<Id | null, Node[]>();
      for (const node of all) {
        const list = byParent.get(node.parentId) ?? [];
        list.push(node);
        byParent.set(node.parentId, list);
      }
      const out: Node[] = [];
      const walk = (parent: Id | null) => {
        for (const child of byParent.get(parent) ?? []) {
          out.push(child);
          walk(child.id);
        }
      };
      walk(null);
      return out;
    },
    async subtree(id) {
      const node = await nodes.get(id);
      if (!node) return [];
      const rows = await db.selectFrom("nodes").selectAll().where("path", "like", `${node.path}%`).execute();
      return rows.map(toNode).sort((a, b) => a.depth - b.depth || a.position - b.position || a.id - b.id);
    },
    async move(id, newParentId, position) {
      return atomic(db, async (db) => {
        const self = createRepositories(db, dialect);
        const node = await self.nodes.get(id);
        if (!node) throw new Error(`node ${id} does not exist`);
        const parent = newParentId === null ? undefined : await self.nodes.get(newParentId);
        if (newParentId !== null && !parent) throw new Error(`parent node ${newParentId} does not exist`);
        const newPath = planMove(id, node.path, parent?.path ?? null);
        const depthDelta = depthOf(newPath) - node.depth;
        // Rewrite the prefix of every path in the subtree in one statement.
        await db
          .updateTable("nodes")
          .set({
            path: sql<string>`cast(${newPath} as text) || substr(path, ${node.path.length + 1})`,
            depth: sql<number>`depth + ${depthDelta}`,
          })
          .where("path", "like", `${node.path}%`)
          .execute();
        await db
          .updateTable("nodes")
          .set({ parentId: newParentId, position: position ?? node.position, updatedAt: Date.now() })
          .where("id", "=", id)
          .execute();
        return (await self.nodes.get(id))!;
      });
    },
    async update(id, patch) {
      return atomic(db, async (db) => {
        const self = createRepositories(db, dialect);
        const before = await self.nodes.get(id);
        if (!before) throw new Error(`node ${id} does not exist`);
        await db
          .updateTable("nodes")
          .set({
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.description !== undefined ? { description: patch.description } : {}),
            ...(patch.position !== undefined ? { position: patch.position } : {}),
            ...(patch.linkUrl !== undefined ? { linkUrl: patch.linkUrl } : {}),
            ...(patch.locked !== undefined ? { locked: patch.locked ? 1 : 0 } : {}),
            updatedAt: Date.now(),
          })
          .where("id", "=", id)
          .execute();
        if (patch.title !== undefined && patch.title !== before.title)
          await reslug(db, "nodes", id, patch.title);
        return (await self.nodes.get(id))!;
      });
    },
    async removeEmpty(id) {
      const child = await db.selectFrom("nodes").select("id").where("parentId", "=", id).executeTakeFirst();
      const topic = await db.selectFrom("topics").select("id").where("nodeId", "=", id).executeTakeFirst();
      if (child || topic) return false;
      await db.deleteFrom("grants").where("nodeId", "=", id).execute();
      const r = await db.deleteFrom("nodes").where("id", "=", id).executeTakeFirst();
      return Number(r.numDeletedRows) === 1;
    },
    async notePost(id, post) {
      await db
        .updateTable("nodes")
        .set({
          topicCount: post.topic ? sql<number>`topic_count + 1` : sql<number>`topic_count`,
          postCount: sql<number>`post_count + 1`,
          lastPostId: post.id,
        })
        .where("id", "=", id)
        .execute();
    },
    async recount(id) {
      // Counted under the row's lock: a reply that commits between the count and the update would
      // be lost from the counters, and pruning (#145) recounts forums people are posting in. Not
      // "for update", which would also hold up every new topic's foreign key check.
      if (dialect === "pg")
        await db.selectFrom("nodes").select("id").where("id", "=", id).forNoKeyUpdate().execute();
      const topicCount = await db
        .selectFrom("topics")
        .select((eb) => eb.fn.countAll().as("c"))
        .where("nodeId", "=", id)
        .where("visibility", "in", PUBLIC)
        .where("movedToTopicId", "is", null)
        .executeTakeFirstOrThrow();
      const visiblePosts = db
        .selectFrom("posts")
        .innerJoin("topics", "topics.id", "posts.topicId")
        .where("posts.nodeId", "=", id)
        .where("posts.visibility", "in", PUBLIC)
        .where("topics.visibility", "in", PUBLIC)
        .where("topics.nodeId", "=", id);
      const postCount = await visiblePosts.select((eb) => eb.fn.countAll().as("c")).executeTakeFirstOrThrow();
      const last = await visiblePosts
        .select("posts.id")
        .orderBy("posts.createdAt", "desc")
        .orderBy("posts.id", "desc")
        .limit(1)
        .executeTakeFirst();
      await db
        .updateTable("nodes")
        .set({ topicCount: n(topicCount.c), postCount: n(postCount.c), lastPostId: last?.id ?? null })
        .where("id", "=", id)
        .execute();
      return (await nodes.get(id))!;
    },
  };

  /**
   * The topics pruning takes (#145): one condition for the preview and the run. `type = 'normal'`
   * keeps stickies and announcements, and any type a package adds. A change in the very millisecond
   * the list was made counts as later: such a topic is neither listed nor taken.
   */
  const prunableTopics = ({ nodeId, before, unchangedSince }: PrunableTopics) =>
    db
      .selectFrom("topics")
      .where("nodeId", "=", nodeId)
      .where("visibility", "in", PUBLIC)
      .where("type", "=", "normal")
      .where("movedToTopicId", "is", null)
      .where(sql<number>`coalesce(last_post_at, topics.created_at)`, "<", before)
      .$if(unchangedSince !== undefined, (q) => q.where("updatedAt", "<", unchangedSince!))
      .where((eb) =>
        eb.not(
          eb.exists(eb.selectFrom("polls").select("polls.id").whereRef("polls.topicId", "=", "topics.id")),
        ),
      );

  const topics: Repositories["topics"] = {
    async create(input) {
      return atomic(db, async (db) => {
        const now = input.createdAt ?? Date.now();
        const { id } = await db
          .insertInto("topics")
          .values({
            ...(input.id !== undefined ? { id: input.id } : {}),
            nodeId: input.nodeId,
            title: input.title,
            slug: pending(),
            authorId: input.authorId,
            authorName: input.authorName ?? "",
            type: input.type ?? "normal",
            locked: input.locked ? 1 : 0,
            movedToTopicId: input.movedToTopicId ?? null,
            replyCount: 0,
            viewCount: input.viewCount ?? 0,
            firstPostId: null,
            lastPostId: null,
            lastPostAt: null,
            visibility: input.visibility ?? "core:public",
            createdAt: now,
            updatedAt: now,
          })
          .returning("id")
          .executeTakeFirstOrThrow();
        const slug = await uniqueSlug(db, "topics", input.slug ?? slugify(input.title), id, `topic-${id}`);
        await db.updateTable("topics").set({ slug }).where("id", "=", id).execute();
        return (await createRepositories(db, dialect).topics.get(id))!;
      });
    },
    async get(id, options) {
      const query = db.selectFrom("topics").selectAll().where("id", "=", id);
      const r = await (options?.forUpdate && dialect === "pg" ? query.forUpdate() : query).executeTakeFirst();
      return r && toTopic(r);
    },
    async insertMany(rows) {
      if (!rows.length) return;
      await db
        .insertInto("topics")
        .values(
          rows.map((t) => {
            const at = t.createdAt ?? Date.now();
            return {
              id: t.id,
              nodeId: t.nodeId,
              title: t.title,
              slug: `${slugify(t.title, 60) || "topic"}-${t.id}`,
              authorId: t.authorId,
              authorName: t.authorName ?? "",
              type: t.type ?? "normal",
              locked: t.locked ? 1 : 0,
              movedToTopicId: t.movedToTopicId ?? null,
              replyCount: 0,
              viewCount: t.viewCount ?? 0,
              firstPostId: null,
              lastPostId: null,
              lastPostAt: null,
              visibility: t.visibility ?? "core:public",
              createdAt: at,
              updatedAt: at,
            };
          }),
        )
        .execute();
    },
    async getMany(ids) {
      if (!ids.length) return new Map();
      const rows = await db
        .selectFrom("topics")
        .selectAll()
        .where("id", "in", [...new Set(ids)])
        .execute();
      return new Map(rows.map((r) => [r.id, toTopic(r)]));
    },
    async bySlug(slug) {
      const r = await db.selectFrom("topics").selectAll().where("slug", "=", slug).executeTakeFirst();
      return r && toTopic(r);
    },
    async rename(id, title) {
      return atomic(db, async (db) => {
        const self = createRepositories(db, dialect);
        const before = await self.topics.get(id);
        if (!before) throw new Error(`topic ${id} does not exist`);
        if (title === before.title) return before;
        await db.updateTable("topics").set({ title, updatedAt: Date.now() }).where("id", "=", id).execute();
        await reslug(db, "topics", id, title);
        return (await self.topics.get(id))!;
      });
    },
    async listByNode(nodeId, page, opts) {
      const base = db
        .selectFrom("topics")
        .where("nodeId", "=", nodeId)
        .where("visibility", "in", opts?.visibility ?? PUBLIC)
        .where((eb) =>
          eb.or([
            eb("movedToTopicId", "is", null),
            eb.exists(
              eb
                .selectFrom("topics as destination")
                .select("destination.id")
                .whereRef("destination.id", "=", "topics.movedToTopicId")
                .where("destination.visibility", "in", PUBLIC),
            ),
          ]),
        );
      const total = await base.select((eb) => eb.fn.countAll().as("c")).executeTakeFirstOrThrow();
      const rows = await base
        .selectAll()
        .orderBy(sql`case type when 'announcement' then 0 when 'sticky' then 1 else 2 end`)
        // COALESCE avoids dialect differences in NULL ordering.
        .orderBy(sql`coalesce(last_post_at, created_at)`, "desc")
        .orderBy("id", "desc")
        .limit(page.perPage)
        .offset(offset(page))
        .execute();
      return paginate(rows.map(toTopic), n(total.c), page);
    },
    async recentByAuthor(authorId, nodeIds, limit) {
      if (!nodeIds.length) return [];
      const rows = await db
        .selectFrom("topics")
        .selectAll()
        .where("authorId", "=", authorId)
        .where("visibility", "in", PUBLIC)
        .where("movedToTopicId", "is", null)
        .where("nodeId", "in", nodeIds)
        .orderBy("createdAt", "desc")
        .orderBy("id", "desc")
        .limit(limit)
        .execute();
      return rows.map(toTopic);
    },
    async unanswered(nodeIds, limit) {
      if (!nodeIds.length) return [];
      const rows = await db
        .selectFrom("topics")
        .selectAll()
        // Literals, the same as in the index topics_unanswered (0028): with bound values SQLite
        // can't tell that the partial index covers them.
        .where(sql<boolean>`reply_count = 0 and moved_to_topic_id is null and visibility = 'core:public'`)
        .where("lastPostAt", "is not", null)
        // The plus keeps SQLite from going forum by forum and sorting: with it, the partial index
        // gives the latest topics in order, and reading stops at the limit.
        .where(sql<boolean>`+node_id in (${sql.join(nodeIds)})`)
        .orderBy("lastPostAt", "desc")
        .orderBy("id", "desc")
        .limit(limit)
        .execute();
      return rows.map(toTopic);
    },
    async activeSince(nodeIds, since, limit) {
      if (!nodeIds.length) return [];
      const rows = await db
        .selectFrom("topics")
        .selectAll()
        .where("nodeId", "in", nodeIds)
        .where("visibility", "in", PUBLIC)
        .where("movedToTopicId", "is", null)
        .where("lastPostAt", ">=", since)
        .orderBy("lastPostAt", "desc")
        .orderBy("id", "desc")
        .limit(limit)
        .execute();
      return rows.map(toTopic);
    },
    async recount(id) {
      const visible = db.selectFrom("posts").where("topicId", "=", id).where("visibility", "in", PUBLIC);
      const count = await visible.select((eb) => eb.fn.countAll().as("c")).executeTakeFirstOrThrow();
      const first = await visible.select("id").orderBy("createdAt").orderBy("id").limit(1).executeTakeFirst();
      const last = await visible
        .select(["id", "createdAt"])
        .orderBy("createdAt", "desc")
        .orderBy("id", "desc")
        .limit(1)
        .executeTakeFirst();
      await db
        .updateTable("topics")
        .set({
          replyCount: Math.max(0, n(count.c) - 1),
          firstPostId: first?.id ?? null,
          lastPostId: last?.id ?? null,
          lastPostAt: last ? n(last.createdAt) : null,
          // A deleted reply or a split can make a topic old at once: pruning must see that (#145).
          updatedAt: Date.now(),
        })
        .where("id", "=", id)
        .execute();
      return (await topics.get(id))!;
    },
    async setLocked(id, locked) {
      await db
        .updateTable("topics")
        .set({ locked: locked ? 1 : 0, updatedAt: Date.now() })
        .where("id", "=", id)
        .execute();
    },
    async markMoved(id, targetId) {
      await db
        .updateTable("topics")
        .set({ movedToTopicId: targetId, updatedAt: Date.now() })
        .where("id", "=", id)
        .execute();
    },
    async moveTo(id, nodeId) {
      await db.updateTable("topics").set({ nodeId, updatedAt: Date.now() }).where("id", "=", id).execute();
      await db.updateTable("posts").set({ nodeId }).where("topicId", "=", id).execute();
    },
    async setType(id, type) {
      await db.updateTable("topics").set({ type, updatedAt: Date.now() }).where("id", "=", id).execute();
    },
    async setVisibility(id, visibility) {
      await db
        .updateTable("topics")
        .set({ visibility, updatedAt: Date.now() })
        .where("id", "=", id)
        .execute();
    },
    async notePost(id, post) {
      await db
        .updateTable("topics")
        .set({
          replyCount: post.first ? sql<number>`reply_count` : sql<number>`reply_count + 1`,
          firstPostId: sql<number>`coalesce(first_post_id, ${post.id})`,
          lastPostId: post.id,
          lastPostAt: post.createdAt,
          updatedAt: post.createdAt,
        })
        .where("id", "=", id)
        .execute();
    },
    async addViews(id, by) {
      await db
        .updateTable("topics")
        .set({ viewCount: sql<number>`view_count + ${by}` })
        .where("id", "=", id)
        .execute();
    },
    async prunable(which, page) {
      const base = prunableTopics(which);
      const sums = await base
        .select((eb) => eb.fn.countAll().as("topics"))
        // A topic with no public post left has a reply count of 0, like one with a single post.
        .select(sql<number>`sum(case when last_post_id is null then 0 else reply_count + 1 end)`.as("posts"))
        .executeTakeFirstOrThrow();
      const rows = await base
        .selectAll("topics")
        .orderBy(sql`coalesce(last_post_at, topics.created_at)`)
        .orderBy("id")
        .limit(page.perPage)
        .offset(offset(page))
        .execute();
      return { ...paginate(rows.map(toTopic), n(sums.topics), page), posts: n(sums.posts) };
    },
    async takePrunable(which, limit) {
      // By id: the order mergeTopics locks topics in. On Postgres the condition is checked again
      // after waiting for a row, so a topic that just got a reply isn't taken.
      const query = prunableTopics(which).selectAll("topics").orderBy("id").limit(limit);
      return (await (dialect === "pg" ? query.forUpdate("topics") : query).execute()).map(toTopic);
    },
  };

  const posts: Repositories["posts"] = {
    async create(input) {
      const topic = await topics.get(input.topicId);
      if (!topic) throw new Error(`topic ${input.topicId} does not exist`);
      const { id } = await db
        .insertInto("posts")
        .values({
          ...(input.id !== undefined ? { id: input.id } : {}),
          topicId: input.topicId,
          nodeId: topic.nodeId,
          authorId: input.authorId,
          authorName: input.authorName ?? "",
          subject: input.subject ?? "",
          source: input.source,
          format: input.format,
          rendered: null,
          renderVersion: 0,
          visibility: input.visibility ?? "core:public",
          createdAt: input.createdAt ?? Date.now(),
          editedAt: input.editedAt ?? null,
          editCount: input.editCount ?? 0,
          ...postOptions(input),
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return (await posts.get(id))!;
    },
    async get(id) {
      const r = await db.selectFrom("posts").selectAll().where("id", "=", id).executeTakeFirst();
      return r && toPost(r);
    },
    async insertMany(rows) {
      if (!rows.length) return;
      await db
        .insertInto("posts")
        .values(
          rows.map((p) => ({
            id: p.id,
            topicId: p.topicId,
            nodeId: p.nodeId,
            authorId: p.authorId,
            authorName: p.authorName ?? "",
            subject: p.subject ?? "",
            source: p.source,
            format: p.format,
            rendered: null,
            renderVersion: 0,
            visibility: p.visibility ?? "core:public",
            createdAt: p.createdAt ?? Date.now(),
            editedAt: p.editedAt ?? null,
            editCount: p.editCount ?? 0,
            // Every row the same columns.
            ...postOptions({ bbcode: true, smilies: true, signature: true }),
            ...postOptions(p),
          })),
        )
        .execute();
    },
    async getMany(ids, options) {
      if (!ids.length) return new Map();
      const query = db
        .selectFrom("posts")
        .selectAll()
        .where("id", "in", [...new Set(ids)]);
      const rows = await (options?.forUpdate && dialect === "pg"
        ? query.orderBy("id").forUpdate()
        : query
      ).execute();
      return new Map(rows.map((r) => [r.id, toPost(r)]));
    },
    async listByTopic(topicId, page, opts) {
      const base = db
        .selectFrom("posts")
        .where("topicId", "=", topicId)
        .where("visibility", "in", opts?.visibility ?? PUBLIC);
      const total = await base.select((eb) => eb.fn.countAll().as("c")).executeTakeFirstOrThrow();
      const rows = await base
        .selectAll()
        .orderBy("createdAt")
        .orderBy("id")
        .limit(page.perPage)
        .offset(offset(page))
        .execute();
      return paginate(rows.map(toPost), n(total.c), page);
    },
    async latestInTopic(topicId, limit) {
      const rows = await db
        .selectFrom("posts")
        .selectAll()
        .where("topicId", "=", topicId)
        .where("visibility", "in", PUBLIC)
        .orderBy("createdAt", "desc")
        .orderBy("id", "desc")
        .limit(limit)
        .execute();
      return rows.map(toPost);
    },
    async newSince(topicId, since, exceptAuthor) {
      const base = db
        .selectFrom("posts")
        .where("topicId", "=", topicId)
        .where("visibility", "in", PUBLIC)
        .where("createdAt", ">=", since)
        .where((eb) => eb.or([eb("authorId", "is", null), eb("authorId", "!=", exceptAuthor)]));
      const first = await base.select("id").orderBy("createdAt").orderBy("id").limit(1).executeTakeFirst();
      const total = await base.select((eb) => eb.fn.countAll().as("c")).executeTakeFirstOrThrow();
      return { first: first?.id ?? null, count: Number(total.c) };
    },
    async positionInTopic(postId) {
      const post = await posts.get(postId);
      if (!post) return undefined;
      const before = await db
        .selectFrom("posts")
        .select((eb) => eb.fn.countAll().as("c"))
        .where("topicId", "=", post.topicId)
        .where("visibility", "in", PUBLIC)
        .where((eb) =>
          eb.or([
            eb("createdAt", "<", post.createdAt),
            eb.and([eb("createdAt", "=", post.createdAt), eb("id", "<", post.id)]),
          ]),
        )
        .executeTakeFirstOrThrow();
      return n(before.c);
    },
    async hasReply(topicId, authorId, firstPostId) {
      return !!(await db
        .selectFrom("posts")
        .select("id")
        .where("topicId", "=", topicId)
        .where("authorId", "=", authorId)
        .where("visibility", "in", PUBLIC)
        .where("id", "!=", firstPostId)
        .limit(1)
        .executeTakeFirst());
    },
    async setRendered(id, html, renderVersion, of) {
      const query = db.updateTable("posts").set({ rendered: html, renderVersion }).where("id", "=", id);
      await (of
        ? query
            .where("source", "=", of.source)
            .where("bbcode", "=", Number(of.bbcode))
            .where("smilies", "=", Number(of.smilies))
        : query
      ).execute();
    },
    async edit(id, patch) {
      await db
        .updateTable("posts")
        .set({
          source: patch.source,
          ...(patch.subject !== undefined ? { subject: patch.subject } : {}),
          editedAt: patch.editedAt,
          editCount: patch.editCount,
          ...postOptions(patch),
          rendered: null,
          renderVersion: 0,
        })
        .where("id", "=", id)
        .execute();
      return (await posts.get(id))!;
    },
    async setVisibility(id, visibility) {
      await db.updateTable("posts").set({ visibility }).where("id", "=", id).execute();
    },
    async moveTo(postIds, topicId) {
      if (!postIds.length) return;
      const topic = await db
        .selectFrom("topics")
        .select("nodeId")
        .where("id", "=", topicId)
        .executeTakeFirstOrThrow();
      await db
        .updateTable("posts")
        .set({ topicId, nodeId: topic.nodeId })
        .where("id", "in", postIds)
        .execute();
    },
    async byAuthor(authorId, afterId, limit) {
      const rows = await db
        .selectFrom("posts")
        .selectAll()
        .where("authorId", "=", authorId)
        .where("id", ">", afterId)
        .orderBy("id")
        .limit(limit)
        .execute();
      return rows.map(toPost);
    },
    async anonymiseAuthor(authorId, name) {
      await db
        .updateTable("posts")
        .set({ authorId: null, authorName: name })
        .where("authorId", "=", authorId)
        .execute();
      await db
        .updateTable("topics")
        .set({ authorId: null, authorName: name })
        .where("authorId", "=", authorId)
        .execute();
    },
    async batchAfter(afterId, limit) {
      const rows = await db
        .selectFrom("posts")
        .selectAll()
        .where("id", ">", afterId)
        .orderBy("id")
        .limit(limit)
        .execute();
      return rows.map(toPost);
    },
    async allInTopic(topicId) {
      const rows = await db
        .selectFrom("posts")
        .selectAll()
        .where("topicId", "=", topicId)
        .orderBy("createdAt")
        .orderBy("id")
        .execute();
      return rows.map(toPost);
    },
    async headings(ids) {
      if (!ids.length) return [];
      const rows = await db
        .selectFrom("posts")
        .leftJoin("users", "users.id", "posts.authorId")
        .select(["posts.id", "posts.subject", "posts.authorName", "users.username"])
        .where("posts.id", "in", ids)
        .execute();
      return rows.map((r) => ({ id: r.id, subject: r.subject, author: r.username || r.authorName }));
    },
    async lastByAuthor(authorId) {
      const r = await db
        .selectFrom("posts")
        .select((eb) => eb.fn.max("createdAt").as("at"))
        .where("authorId", "=", authorId)
        .executeTakeFirst();
      return r?.at == null ? undefined : n(r.at);
    },
  };

  const users: Repositories["users"] = {
    async create(input) {
      const { id } = await db
        .insertInto("users")
        .values({
          ...(input.id !== undefined ? { id: input.id } : {}),
          username: input.username,
          usernameKey: nameKey(input.username),
          slug: pending(),
          usernameSkeleton: skeleton(input.username),
          email: input.email,
          emailKey: emailKey(input.email),
          origin: input.origin ?? "local",
          status: input.status ?? "active",
          createdAt: input.createdAt ?? Date.now(),
          lastSeenAt: input.lastSeenAt ?? null,
          lastVisitAt: null,
          postCount: input.postCount ?? 0,
          rankId: input.rankId ?? null,
          signatureSource: input.signatureSource ?? "",
          signatureFormat: input.signatureFormat ?? "bbcode-phpbb2",
          avatar: input.avatar ?? null,
          locale: input.locale ?? null,
          timezone: input.timezone ?? null,
          rulesVersion: input.rulesVersion ?? null,
          rulesAcceptedAt: input.rulesAcceptedAt ?? null,
          confirmedAge: input.confirmedAge ?? null,
          ageConfirmedAt: input.ageConfirmedAt ?? null,
          notifyPm: input.notifyPm === false ? 0 : 1,
          allowEmail: input.allowEmail ? 1 : 0,
          autoWatch: input.autoWatch === false ? 0 : 1,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      const slug = await uniqueSlug(db, "users", slugify(input.username, USER_SLUG_MAX), id, `user-${id}`);
      await db.updateTable("users").set({ slug }).where("id", "=", id).execute();
      return (await users.get(id))!;
    },
    async get(id, options) {
      const query = db.selectFrom("users").selectAll().where("id", "=", id);
      const r = await (options?.forUpdate && dialect === "pg" ? query.forUpdate() : query).executeTakeFirst();
      return r && toUser(r);
    },
    async getMany(ids) {
      if (!ids.length) return new Map();
      const rows = await db
        .selectFrom("users")
        .selectAll()
        .where("id", "in", [...new Set(ids)])
        .execute();
      return new Map(rows.map((r) => [r.id, toUser(r)]));
    },
    async byUsername(username) {
      const r = await db
        .selectFrom("users")
        .selectAll()
        .where("origin", "=", "local")
        .where("usernameKey", "=", nameKey(username))
        .executeTakeFirst();
      return r && toUser(r);
    },
    async byUsernames(usernames) {
      if (!usernames.length) return new Map();
      const rows = await db
        .selectFrom("users")
        .selectAll()
        .where("origin", "=", "local")
        .where("usernameKey", "in", [...new Set(usernames.map(nameKey))])
        .execute();
      return new Map(rows.map((r) => [r.usernameKey, toUser(r)]));
    },
    async named(start, limit) {
      const key = nameKey(start);
      if (!key) return [];
      const pattern = `${key.replace(/[\\%_]/g, "\\$&")}%`;
      const rows = await db
        .selectFrom("users")
        .selectAll()
        .where("origin", "=", "local")
        .where("status", "=", "active")
        .where(sql<boolean>`${sql.ref("usernameKey")} like ${pattern} escape '\\'`)
        .orderBy("postCount", "desc")
        .orderBy("usernameKey")
        .limit(limit)
        .execute();
      return rows.map(toUser);
    },
    async bySlug(slug) {
      const r = await db.selectFrom("users").selectAll().where("slug", "=", slug).executeTakeFirst();
      return r && toUser(r);
    },
    async countWithAvatar(avatar) {
      const r = await db
        .selectFrom("users")
        .select((eb) => eb.fn.countAll<number | string>().as("count"))
        .where("avatar", "=", avatar)
        .executeTakeFirst();
      return n(r?.count);
    },
    async clearAvatar(avatar) {
      const r = await db
        .updateTable("users")
        .set({ avatar: null })
        .where("avatar", "=", avatar)
        .executeTakeFirst();
      return n(r.numUpdatedRows);
    },
    async lookalike(username) {
      const r = await db
        .selectFrom("users")
        .selectAll()
        .where("origin", "=", "local")
        .where("usernameSkeleton", "=", skeleton(username))
        .orderBy("id")
        .limit(1)
        .executeTakeFirst();
      return r && toUser(r);
    },
    async byEmail(email) {
      const r = await db
        .selectFrom("users")
        .selectAll()
        .where("emailKey", "=", emailKey(email))
        .executeTakeFirst();
      return r && toUser(r);
    },
    async update(id, patch) {
      const { email, slug: _slug, notifyPm, autoWatch, allowEmail, ...rest } = patch;
      const before = rest.username !== undefined ? await users.get(id) : undefined;
      await db
        .updateTable("users")
        .set({
          ...rest,
          ...(notifyPm !== undefined ? { notifyPm: notifyPm ? 1 : 0 } : {}),
          ...(allowEmail !== undefined ? { allowEmail: allowEmail ? 1 : 0 } : {}),
          ...(autoWatch !== undefined ? { autoWatch: autoWatch ? 1 : 0 } : {}),
          ...(rest.username !== undefined
            ? { usernameKey: nameKey(rest.username), usernameSkeleton: skeleton(rest.username) }
            : {}),
          ...(email !== undefined ? { email, emailKey: emailKey(email) } : {}),
        })
        .where("id", "=", id)
        .execute();
      if (before && rest.username !== before.username)
        await reslug(db, "users", id, rest.username!, USER_SLUG_MAX);
      const user = await users.get(id);
      if (!user) throw new Error(`user ${id} does not exist`);
      return user;
    },
    async seen(id, now, gap) {
      // Both columns are set from the row as it was, so a second caller finds the visit started.
      await db
        .updateTable("users")
        .set({
          lastVisitAt: sql<
            number | null
          >`case when last_visit_at is null or last_seen_at <= ${now - gap} then last_seen_at else last_visit_at end`,
          lastSeenAt: now,
        })
        .where("id", "=", id)
        // A request still under way when the account is deleted must not write to it again.
        .where("status", "!=", "deleted")
        .where((eb) => eb.or([eb("lastSeenAt", "is", null), eb("lastSeenAt", "<", now)]))
        .execute();
      const r = await db
        .selectFrom("users")
        .select(["lastSeenAt", "lastVisitAt"])
        .where("id", "=", id)
        .executeTakeFirst();
      return (
        r && {
          lastSeenAt: r.lastSeenAt === null ? null : n(r.lastSeenAt),
          lastVisitAt: r.lastVisitAt === null ? null : n(r.lastVisitAt),
        }
      );
    },
    async list(q) {
      const base = db.selectFrom("users").where("origin", "=", "local").where("status", "=", "active");
      const total = await base.select((eb) => eb.fn.countAll().as("c")).executeTakeFirstOrThrow();
      if (typeof q.sort === "object") {
        // By a profile field (#144). The key is inlined, as in the sort index's condition, so the
        // planner can use that partial index. Members without a value come last whichever way it
        // goes; members with the same value are in name order.
        const by = q.sort;
        const rows = await base
          .leftJoin("fieldValuesUser as fv", (join) =>
            join.onRef("fv.entityId", "=", "users.id").on("fv.field", "=", sortKeyLiteral(by.field)),
          )
          .selectAll("users")
          .orderBy(
            sql`${sql.ref(`fv.${SORT_COLUMN[by.column]}`)} ${sql.raw(q.order === "desc" ? "desc" : "asc")} nulls last`,
          )
          .orderBy("users.usernameKey")
          .orderBy("users.id")
          .limit(q.page.perPage)
          .offset(offset(q.page))
          .execute();
        return paginate(rows.map(toUser), n(total.c), q.page);
      }
      const column = q.sort === "username" ? "usernameKey" : q.sort === "posts" ? "postCount" : "createdAt";
      const rows = await base
        .selectAll()
        .orderBy(column, q.order)
        .orderBy("id", q.order)
        .limit(q.page.perPage)
        .offset(offset(q.page))
        .execute();
      return paginate(rows.map(toUser), n(total.c), q.page);
    },
    async adjustPostCount(id, by) {
      await db
        .updateTable("users")
        .set({ postCount: sql<number>`case when post_count + ${by} < 0 then 0 else post_count + ${by} end` })
        .where("id", "=", id)
        .execute();
    },
    async count() {
      const r = await db
        .selectFrom("users")
        .select((eb) => eb.fn.countAll().as("c"))
        .executeTakeFirstOrThrow();
      return n(r.c);
    },
    async newest() {
      const r = await db
        .selectFrom("users")
        .selectAll()
        .where("status", "=", "active")
        .where("origin", "=", "local")
        .orderBy("createdAt", "desc")
        .orderBy("id", "desc")
        .limit(1)
        .executeTakeFirst();
      return r && toUser(r);
    },
  };

  const credentials: Repositories["credentials"] = {
    async get(userId) {
      const r = await db
        .selectFrom("credentials")
        .selectAll()
        .where("userId", "=", userId)
        .executeTakeFirst();
      return (
        r && {
          userId: r.userId,
          scheme: r.scheme as PasswordScheme,
          hash: r.hash,
          updatedAt: n(r.updatedAt),
        }
      );
    },
    async set(userId, scheme, hash) {
      const updatedAt = Date.now();
      await db
        .insertInto("credentials")
        .values({ userId, scheme, hash, updatedAt })
        .onConflict((oc) => oc.column("userId").doUpdateSet({ scheme, hash, updatedAt }))
        .execute();
    },
    async remove(userId) {
      await db.deleteFrom("credentials").where("userId", "=", userId).execute();
    },
    async legacyUnusedSince(before) {
      const rows = await db
        .selectFrom("credentials")
        .innerJoin("users", "users.id", "credentials.userId")
        .select(["credentials.userId", "credentials.scheme"])
        .where("credentials.scheme", "!=", "argon2id")
        .where((eb) => eb.or([eb("users.lastSeenAt", "is", null), eb("users.lastSeenAt", "<", before)]))
        .orderBy("credentials.userId")
        .execute();
      return rows.map((r) => ({ userId: r.userId, scheme: r.scheme as PasswordScheme }));
    },
  };

  const toGroup = (r: Selectable<Schema["groups"]>): Group => ({
    id: r.id,
    name: r.name,
    nameKey: r.nameKey,
    description: r.description,
    kind: r.kind as GroupKind,
    createdAt: n(r.createdAt),
  });

  const groups: Repositories["groups"] = {
    async create(input) {
      const { id } = await db
        .insertInto("groups")
        .values({
          ...(input.id !== undefined ? { id: input.id } : {}),
          name: input.name,
          nameKey: nameKey(input.name),
          description: input.description,
          kind: input.kind,
          createdAt: input.createdAt ?? Date.now(),
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return (await groups.get(id))!;
    },
    async get(id) {
      const r = await db.selectFrom("groups").selectAll().where("id", "=", id).executeTakeFirst();
      return r && toGroup(r);
    },
    async all() {
      const rows = await db.selectFrom("groups").selectAll().orderBy("nameKey").execute();
      return rows.map(toGroup);
    },
    async byName(name) {
      const r = await db
        .selectFrom("groups")
        .selectAll()
        .where("nameKey", "=", nameKey(name))
        .executeTakeFirst();
      return r && toGroup(r);
    },
    async addMember(m) {
      const values = { role: m.role, pending: m.pending ? 1 : 0 };
      await db
        .insertInto("memberships")
        .values({ groupId: m.groupId, userId: m.userId, ...values })
        .onConflict((oc) => oc.columns(["groupId", "userId"]).doUpdateSet(values))
        .execute();
    },
    async addNew(m) {
      const r = await db
        .insertInto("memberships")
        .values({ groupId: m.groupId, userId: m.userId, role: m.role, pending: m.pending ? 1 : 0 })
        .onConflict((oc) => oc.columns(["groupId", "userId"]).doNothing())
        .executeTakeFirst();
      return n(r.numInsertedOrUpdatedRows ?? 0) > 0;
    },
    async approve(groupId, userId) {
      const r = await db
        .updateTable("memberships")
        .set({ pending: 0 })
        .where("groupId", "=", groupId)
        .where("userId", "=", userId)
        .where("pending", "=", 1)
        .executeTakeFirst();
      return n(r.numUpdatedRows) > 0;
    },
    async removeMember(groupId, userId, only) {
      let query = db.deleteFrom("memberships").where("groupId", "=", groupId).where("userId", "=", userId);
      if (only) query = query.where("role", "=", only.role).where("pending", "=", only.pending ? 1 : 0);
      return n((await query.executeTakeFirst()).numDeletedRows) > 0;
    },
    async membership(groupId, userId) {
      const r = await db
        .selectFrom("memberships")
        .selectAll()
        .where("groupId", "=", groupId)
        .where("userId", "=", userId)
        .executeTakeFirst();
      return r && toMembership(r);
    },
    async membershipsOf(userId) {
      const rows = await db.selectFrom("memberships").selectAll().where("userId", "=", userId).execute();
      return rows.map(toMembership);
    },
    async counts() {
      const rows = await db
        .selectFrom("memberships")
        .select((eb) => ["groupId", "pending", eb.fn.countAll().as("c")])
        .groupBy(["groupId", "pending"])
        .execute();
      const out = new Map<Id, { members: number; pending: number }>();
      for (const r of rows) {
        const at = out.get(r.groupId) ?? { members: 0, pending: 0 };
        at[r.pending === 1 ? "pending" : "members"] = n(r.c);
        out.set(r.groupId, at);
      }
      return out;
    },
    async roster(groupId, of, page) {
      let base = db
        .selectFrom("memberships")
        .innerJoin("users", "users.id", "memberships.userId")
        .where("memberships.groupId", "=", groupId)
        .where("memberships.pending", "=", of.pending ? 1 : 0);
      if (of.role) base = base.where("memberships.role", "=", of.role);
      const total = await base.select((eb) => eb.fn.countAll().as("c")).executeTakeFirstOrThrow();
      const rows = await base
        .selectAll("users")
        .select("memberships.role as groupRole")
        .orderBy("users.usernameKey")
        .orderBy("users.id")
        .limit(page.perPage)
        .offset(offset(page))
        .execute();
      return paginate(
        rows.map((r) => ({ user: toUser(r), role: r.groupRole as Membership["role"] })),
        n(total.c),
        page,
      );
    },
    async update(id, patch) {
      const { kind, description } = patch;
      if (kind === undefined && description === undefined) return;
      await db
        .updateTable("groups")
        .set({
          ...(kind !== undefined ? { kind } : {}),
          ...(description !== undefined ? { description } : {}),
        })
        .where("id", "=", id)
        .execute();
    },
    async members(groupId) {
      const rows = await db
        .selectFrom("memberships")
        .selectAll()
        .where("groupId", "=", groupId)
        .orderBy("userId")
        .execute();
      return rows.map(toMembership);
    },
    async removeAllFor(userId) {
      await db.deleteFrom("memberships").where("userId", "=", userId).execute();
    },
    async groupsOf(userId) {
      const rows = await db
        .selectFrom("memberships")
        .select("groupId")
        .where("userId", "=", userId)
        .where("pending", "=", 0)
        .orderBy("groupId")
        .execute();
      return rows.map((r) => r.groupId);
    },
  };

  const roles: Repositories["roles"] = {
    async upsert(role) {
      return atomic(db, async (db) => {
        const existing = await db
          .selectFrom("roles")
          .select("id")
          .where("key", "=", role.key)
          .executeTakeFirst();
        const id = existing
          ? existing.id
          : (
              await db
                .insertInto("roles")
                .values({ key: role.key, name: role.name, builtin: role.builtin ? 1 : 0 })
                .returning("id")
                .executeTakeFirstOrThrow()
            ).id;
        if (existing)
          await db
            .updateTable("roles")
            .set({ name: role.name, builtin: role.builtin ? 1 : 0 })
            .where("id", "=", id)
            .execute();
        await db.deleteFrom("roleCapabilities").where("roleId", "=", id).execute();
        const caps = Object.entries(role.capabilities);
        if (caps.length) {
          await db
            .insertInto("roleCapabilities")
            .values(caps.map(([capability, effect]) => ({ roleId: id, capability, effect })))
            .execute();
        }
        return (await createRepositories(db, dialect).roles.get(id))!;
      });
    },
    async get(id) {
      const r = await db.selectFrom("roles").selectAll().where("id", "=", id).executeTakeFirst();
      if (!r) return undefined;
      const caps = await db.selectFrom("roleCapabilities").selectAll().where("roleId", "=", id).execute();
      return {
        id: r.id,
        key: r.key,
        name: r.name,
        builtin: r.builtin === 1,
        capabilities: Object.fromEntries(caps.map((c) => [c.capability, c.effect as Effect])),
      } satisfies Role;
    },
    async byKey(key) {
      const r = await db.selectFrom("roles").select("id").where("key", "=", key).executeTakeFirst();
      return r && roles.get(r.id);
    },
    async all() {
      const rows = await db.selectFrom("roles").select("id").orderBy("id").execute();
      return Promise.all(rows.map((r) => roles.get(r.id) as Promise<Role>));
    },
  };

  const toGrant = (r: Selectable<Schema["grants"]>): Grant => ({
    id: r.id,
    roleId: r.roleId,
    subject: rowToSubject(r.subjectType, r.subjectId),
    nodeId: r.nodeId,
    createdAt: n(r.createdAt),
  });

  const grants: Repositories["grants"] = {
    async create(roleId, subject, nodeId) {
      const { id } = await db
        .insertInto("grants")
        .values({ roleId, ...subjectToRow(subject), nodeId, createdAt: Date.now() })
        .returning("id")
        .executeTakeFirstOrThrow();
      return toGrant(
        await db.selectFrom("grants").selectAll().where("id", "=", id).executeTakeFirstOrThrow(),
      );
    },
    async remove(id) {
      await db.deleteFrom("grants").where("id", "=", id).execute();
    },
    async forScopes(nodeIds) {
      const ids = nodeIds.filter((x): x is Id => x !== null);
      const board = nodeIds.includes(null);
      if (!ids.length && !board) return [];
      const rows = await db
        .selectFrom("grants")
        .selectAll()
        .where((eb) => {
          const ors = [];
          if (ids.length) ors.push(eb("nodeId", "in", ids));
          if (board) ors.push(eb("nodeId", "is", null));
          return eb.or(ors);
        })
        .orderBy("id")
        .execute();
      return rows.map(toGrant);
    },
    async all() {
      return (await db.selectFrom("grants").selectAll().orderBy("id").execute()).map(toGrant);
    },
  };

  const legacyIds: Repositories["legacyIds"] = {
    async set(source, kind, legacyId, newId) {
      await db
        .insertInto("legacyIds")
        .values({ source, kind, legacyId, newId })
        .onConflict((oc) => oc.columns(["source", "kind", "legacyId"]).doUpdateSet({ newId }))
        .execute();
    },
    async get(source, kind, legacyId) {
      const r = await db
        .selectFrom("legacyIds")
        .select("newId")
        .where("source", "=", source)
        .where("kind", "=", kind)
        .where("legacyId", "=", legacyId)
        .executeTakeFirst();
      return r?.newId;
    },
    async list(kind) {
      return db
        .selectFrom("legacyIds")
        .select(["source", "legacyId", "newId"])
        .where("kind", "=", kind)
        .execute();
    },
  };

  const slugs: Repositories["slugs"] = {
    async record(kind, slug, entityId) {
      await db
        .insertInto("slugHistory")
        .values({ kind, slug, entityId, createdAt: Date.now() })
        .onConflict((oc) => oc.columns(["kind", "slug"]).doUpdateSet({ entityId }))
        .execute();
    },
    async resolve(kind, slug) {
      const r = await db
        .selectFrom("slugHistory")
        .select("entityId")
        .where("kind", "=", kind)
        .where("slug", "=", slug)
        .executeTakeFirst();
      return r?.entityId;
    },
  };

  const audit: Repositories["audit"] = {
    async append(e) {
      await db
        .insertInto("auditLog")
        .values({
          at: e.at ?? Date.now(),
          actorId: e.actorId,
          action: e.action,
          targetType: e.targetType,
          targetId: e.targetId,
          details: JSON.stringify(e.details),
        })
        .execute();
    },
    async recent(limit) {
      const rows = await db
        .selectFrom("auditLog")
        .selectAll()
        .orderBy("at", "desc")
        .orderBy("id", "desc")
        .limit(limit)
        .execute();
      return rows.map(
        (r): AuditEntry => ({
          id: r.id,
          at: n(r.at),
          actorId: r.actorId,
          action: r.action,
          targetType: r.targetType,
          targetId: r.targetId,
          details: JSON.parse(r.details) as Record<string, unknown>,
        }),
      );
    },
  };

  const profileFields: Repositories["profileFields"] = {
    async all() {
      const rows = await db
        .selectFrom("profileFields")
        .selectAll()
        .orderBy("position")
        .orderBy("id")
        .execute();
      return rows.map(toProfileField);
    },
    async get(id) {
      const r = await db.selectFrom("profileFields").selectAll().where("id", "=", id).executeTakeFirst();
      return r && toProfileField(r);
    },
    async create(field) {
      const last = await db
        .selectFrom("profileFields")
        .select((eb) => eb.fn.max("position").as("p"))
        .executeTakeFirst();
      const position = field.position ?? Number(last?.p ?? 0) + 1;
      // A key is needed before the id is known: a placeholder, then custom.f<id>.
      const { id } = await db
        .insertInto("profileFields")
        .values({
          ...profileFieldRow(field),
          key: field.key ?? `custom.new-${crypto.randomUUID()}`,
          position,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (!field.key)
        await db
          .updateTable("profileFields")
          .set({ key: `custom.f${id}` })
          .where("id", "=", id)
          .execute();
      const created = (await profileFields.get(id))!;
      await syncSortIndex(db, id, null, created);
      return created;
    },
    async update(id, patch) {
      const set = profileFieldRow(patch);
      if (!Object.keys(set).length) return profileFields.get(id);
      return atomic(db, async (tx) => {
        const self = createRepositories(tx, dialect).profileFields;
        const before = await self.get(id);
        await tx.updateTable("profileFields").set(set).where("id", "=", id).execute();
        const after = await self.get(id);
        if (before) await syncSortIndex(tx, id, before, after ?? null);
        return after;
      });
    },
    async delete(id) {
      await db.deleteFrom("profileFields").where("id", "=", id).execute();
      await sql`drop index if exists ${sql.id(`field_values_user_sort_${Number(id)}`)}`.execute(db);
    },
  };

  const ranks: Repositories["ranks"] = {
    async create(rank) {
      const { id } = await db
        .insertInto("ranks")
        .values({
          ...(rank.id !== undefined ? { id: rank.id } : {}),
          title: rank.title,
          titleKey: rank.titleKey,
          minPosts: rank.minPosts,
          special: rank.special ? 1 : 0,
          image: rank.image,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return { ...rank, id };
    },
    async all() {
      const rows = await db
        .selectFrom("ranks")
        .selectAll()
        .orderBy("special", "desc")
        .orderBy("minPosts")
        .orderBy("id")
        .execute();
      return rows.map(toRank);
    },
    async get(id) {
      const r = await db.selectFrom("ranks").selectAll().where("id", "=", id).executeTakeFirst();
      return r && toRank(r);
    },
    async update(id, patch) {
      const set: Partial<{
        title: string;
        titleKey: string | null;
        minPosts: number | null;
        special: 0 | 1;
        image: string | null;
      }> = {};
      if (patch.title !== undefined) set.title = patch.title;
      if (patch.titleKey !== undefined) set.titleKey = patch.titleKey;
      if (patch.minPosts !== undefined) set.minPosts = patch.minPosts;
      if (patch.special !== undefined) set.special = patch.special ? 1 : 0;
      if (patch.image !== undefined) set.image = patch.image;
      if (Object.keys(set).length) await db.updateTable("ranks").set(set).where("id", "=", id).execute();
      return ranks.get(id);
    },
    async delete(id) {
      await atomic(db, async (db) => {
        await db.updateTable("users").set({ rankId: null }).where("rankId", "=", id).execute();
        await db.deleteFrom("ranks").where("id", "=", id).execute();
      });
    },
    async memberCounts() {
      const rows = await db
        .selectFrom("users")
        .select(["rankId", (eb) => eb.fn.countAll<number | string>().as("count")])
        .where("rankId", "is not", null)
        .groupBy("rankId")
        .execute();
      return new Map(rows.map((r) => [n(r.rankId), n(r.count)]));
    },
  };

  const bans: Repositories["bans"] = {
    async create(b) {
      const { id } = await db
        .insertInto("bans")
        .values({
          kind: b.kind,
          value: b.value,
          reason: b.reason,
          createdBy: b.createdBy,
          createdAt: b.createdAt ?? Date.now(),
          expiresAt: b.expiresAt,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return { ...b, id, createdAt: b.createdAt ?? Date.now() };
    },
    async remove(id) {
      await db.deleteFrom("bans").where("id", "=", id).execute();
    },
    async active(now) {
      const rows = await db
        .selectFrom("bans")
        .selectAll()
        .where((eb) => eb.or([eb("expiresAt", "is", null), eb("expiresAt", ">", now)]))
        .orderBy("createdAt", "desc")
        .orderBy("id", "desc")
        .execute();
      return rows.map((b) => ({
        id: b.id,
        kind: b.kind as Ban["kind"],
        value: b.value,
        reason: b.reason,
        createdBy: b.createdBy,
        createdAt: n(b.createdAt),
        expiresAt: b.expiresAt === null ? null : n(b.expiresAt),
      }));
    },
  };

  const toMessage = (m: Selectable<Schema["privateMessages"]>): PrivateMessage => ({
    id: m.id,
    senderId: m.senderId,
    recipientId: m.recipientId,
    subject: m.subject,
    source: m.source,
    createdAt: n(m.createdAt),
    readAt: m.readAt === null ? null : n(m.readAt),
    senderDeleted: !!m.senderDeleted,
    recipientDeleted: !!m.recipientDeleted,
  });
  const messageFolder = async (column: "recipientId" | "senderId", userId: Id, page: PageRequest) => {
    const deleted = column === "recipientId" ? "recipientDeleted" : "senderDeleted";
    const base = db.selectFrom("privateMessages").where(column, "=", userId).where(deleted, "=", 0);
    const total = await base.select((eb) => eb.fn.countAll().as("c")).executeTakeFirstOrThrow();
    const rows = await base
      .selectAll()
      .orderBy("createdAt", "desc")
      .orderBy("id", "desc")
      .limit(page.perPage)
      .offset(offset(page))
      .execute();
    return paginate(rows.map(toMessage), n(total.c), page);
  };
  const messages: Repositories["messages"] = {
    async create(m) {
      const { id } = await db
        .insertInto("privateMessages")
        .values({
          ...(m.id !== undefined ? { id: m.id } : {}),
          senderId: m.senderId,
          recipientId: m.recipientId,
          subject: m.subject,
          source: m.source,
          createdAt: m.createdAt,
          readAt: m.readAt ?? null,
          senderDeleted: m.senderDeleted ? 1 : 0,
          recipientDeleted: m.recipientDeleted ? 1 : 0,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return (await messages.get(id))!;
    },
    async get(id) {
      const r = await db.selectFrom("privateMessages").selectAll().where("id", "=", id).executeTakeFirst();
      return r && toMessage(r);
    },
    inbox: (userId, page) => messageFolder("recipientId", userId, page),
    sent: (userId, page) => messageFolder("senderId", userId, page),
    async unreadCount(userId) {
      const r = await db
        .selectFrom("privateMessages")
        .select((eb) => eb.fn.countAll().as("c"))
        .where("recipientId", "=", userId)
        .where("recipientDeleted", "=", 0)
        .where("readAt", "is", null)
        .executeTakeFirstOrThrow();
      return n(r.c);
    },
    async inboxCount(userId) {
      const r = await db
        .selectFrom("privateMessages")
        .select((eb) => eb.fn.countAll().as("c"))
        .where("recipientId", "=", userId)
        .where("recipientDeleted", "=", 0)
        .executeTakeFirstOrThrow();
      return n(r.c);
    },
    async markRead(id, at) {
      await db
        .updateTable("privateMessages")
        .set({ readAt: at })
        .where("id", "=", id)
        .where("readAt", "is", null)
        .execute();
    },
    async allFor(userId) {
      const rows = await db
        .selectFrom("privateMessages")
        .selectAll()
        .where((eb) =>
          eb.or([
            eb.and([eb("recipientId", "=", userId), eb("recipientDeleted", "=", 0)]),
            eb.and([eb("senderId", "=", userId), eb("senderDeleted", "=", 0)]),
          ]),
        )
        .orderBy("createdAt")
        .execute();
      return rows.map(toMessage);
    },
    async deleteFor(id, userId) {
      const m = await messages.get(id);
      if (!m) return;
      const patch = {
        ...(m.recipientId === userId ? { recipientDeleted: 1 } : {}),
        ...(m.senderId === userId ? { senderDeleted: 1 } : {}),
      };
      if (!Object.keys(patch).length) return;
      await db.updateTable("privateMessages").set(patch).where("id", "=", id).execute();
      await db
        .deleteFrom("privateMessages")
        .where("id", "=", id)
        .where("recipientDeleted", "=", 1)
        .where((eb) => eb.or([eb("senderDeleted", "=", 1), eb("senderId", "is", null)]))
        .execute();
    },
  };

  const watches: Repositories["watches"] = {
    async watch(userId, topicId) {
      await db
        .insertInto("topicWatches")
        .values({ userId, topicId, notified: 0 })
        .onConflict((oc) => oc.columns(["userId", "topicId"]).doNothing())
        .execute();
    },
    async unwatch(userId, topicId) {
      await db
        .deleteFrom("topicWatches")
        .where("userId", "=", userId)
        .where("topicId", "=", topicId)
        .execute();
    },
    async isWatching(userId, topicId) {
      return !!(await db
        .selectFrom("topicWatches")
        .select("userId")
        .where("userId", "=", userId)
        .where("topicId", "=", topicId)
        .executeTakeFirst());
    },
    async takeWatchersToNotify(topicId, except) {
      const rows = await db
        .selectFrom("topicWatches")
        .select("userId")
        .where("topicId", "=", topicId)
        .where("notified", "=", 0)
        .where("userId", "!=", except)
        .execute();
      const ids = rows.map((r) => r.userId);
      if (ids.length)
        await db
          .updateTable("topicWatches")
          .set({ notified: 1 })
          .where("topicId", "=", topicId)
          .where("userId", "in", ids)
          .execute();
      return ids;
    },
    async topicsOf(userId) {
      return (
        await db.selectFrom("topicWatches").select("topicId").where("userId", "=", userId).execute()
      ).map((r) => r.topicId);
    },
    async removeAllFor(userId) {
      await db.deleteFrom("topicWatches").where("userId", "=", userId).execute();
    },
    async visited(userId, topicId) {
      await db
        .updateTable("topicWatches")
        .set({ notified: 0 })
        .where("userId", "=", userId)
        .where("topicId", "=", topicId)
        .where("notified", "=", 1)
        .execute();
    },
  };

  const digests: Repositories["digests"] = {
    async add(entry) {
      await db
        .insertInto("notificationDigests")
        .values(entry)
        .onConflict((oc) => oc.columns(["userId", "topicId"]).doNothing())
        .execute();
    },
    async forget(userId, topicId) {
      await db
        .deleteFrom("notificationDigests")
        .where("userId", "=", userId)
        .where("topicId", "=", topicId)
        .execute();
    },
    async takeDue(now, members) {
      // One statement, so a member's due entries are taken exactly once.
      const due = db
        .selectFrom("notificationDigests")
        .select("userId")
        .where("dueAt", "<=", now)
        .groupBy("userId")
        .orderBy((eb) => eb.fn.min("dueAt"))
        .orderBy("userId")
        .limit(members);
      const rows = await db
        .deleteFrom("notificationDigests")
        .where("dueAt", "<=", now)
        .where("userId", "in", due)
        .returningAll()
        .execute();
      return rows
        .map((r) => ({ userId: r.userId, topicId: r.topicId, since: r.since, dueAt: r.dueAt }))
        .sort((a, b) => a.userId - b.userId || a.since - b.since);
    },
    async removeAllFor(userId) {
      await db.deleteFrom("notificationDigests").where("userId", "=", userId).execute();
    },
  };

  const toInvite = (i: Selectable<Schema["invites"]>): Invite => ({
    id: i.id,
    codeHash: i.codeHash,
    createdBy: i.createdBy,
    createdAt: n(i.createdAt),
    expiresAt: i.expiresAt === null ? null : n(i.expiresAt),
    usesLeft: i.usesLeft,
    note: i.note,
  });
  const invites: Repositories["invites"] = {
    async create(i) {
      const row = {
        codeHash: i.codeHash,
        createdBy: i.createdBy,
        createdAt: i.createdAt ?? Date.now(),
        expiresAt: i.expiresAt,
        usesLeft: i.usesLeft,
        note: i.note,
      };
      const { id } = await db.insertInto("invites").values(row).returning("id").executeTakeFirstOrThrow();
      return toInvite({ id, ...row });
    },
    async usable(codeHash, now) {
      const r = await db
        .selectFrom("invites")
        .selectAll()
        .where("codeHash", "=", codeHash)
        .where("usesLeft", ">", 0)
        .where((eb) => eb.or([eb("expiresAt", "is", null), eb("expiresAt", ">", now)]))
        .executeTakeFirst();
      return r && toInvite(r);
    },
    async consume(id) {
      const r = await db
        .updateTable("invites")
        .set({ usesLeft: sql<number>`uses_left - 1` })
        .where("id", "=", id)
        .where("usesLeft", ">", 0)
        .executeTakeFirst();
      return Number(r.numUpdatedRows) === 1;
    },
    async list() {
      return (await db.selectFrom("invites").selectAll().orderBy("createdAt", "desc").execute()).map(
        toInvite,
      );
    },
    async remove(id) {
      await db.deleteFrom("invites").where("id", "=", id).execute();
    },
  };

  const sqlite = dialect === "sqlite";
  const search: Repositories["search"] = {
    async scheduleRebuild(version) {
      const current = await db
        .selectFrom("searchIndexState")
        .select("appliedVersion")
        .where("id", "=", 1)
        .executeTakeFirstOrThrow();
      if (current.appliedVersion === version) return false;
      return atomic(db, async (tx) => {
        const stateQuery = tx.selectFrom("searchIndexState").selectAll().where("id", "=", 1);
        const state = await (sqlite ? stateQuery : stateQuery.forUpdate()).executeTakeFirstOrThrow();
        if (state.appliedVersion === version) return false;
        const r = createRepositories(tx, dialect);
        const previous = state.jobId === null ? undefined : await r.jobs.get(Number(state.jobId));
        if (previous?.status === "queued" || previous?.status === "running") return false;
        const jobId = await r.jobs.enqueue("search.rebuild", { version });
        await tx.updateTable("searchIndexState").set({ jobId }).where("id", "=", 1).execute();
        return true;
      });
    },
    async finishRebuild(version) {
      await db.updateTable("searchIndexState").set({ appliedVersion: version }).where("id", "=", 1).execute();
    },
    async index(docs) {
      if (!docs.length) return;
      await search.remove(docs.map((d) => d.postId));
      for (const d of docs) {
        await db
          .insertInto("searchMeta")
          .values({
            postId: d.postId,
            topicId: d.topicId,
            nodeId: d.nodeId,
            authorId: d.authorId,
            createdAt: d.createdAt,
          })
          .execute();
        if (sqlite)
          await sql`insert into search_fts (rowid, title, body) values (${d.postId}, ${d.title}, ${d.body})`.execute(
            db,
          );
        else
          await sql`update search_meta set document = setweight(to_tsvector('simple', ${d.title}), 'A') || to_tsvector('simple', ${d.body}) where post_id = ${d.postId}`.execute(
            db,
          );
      }
    },
    async remove(postIds) {
      if (!postIds.length) return;
      if (sqlite) await sql`delete from search_fts where rowid in (${sql.join(postIds)})`.execute(db);
      await db.deleteFrom("searchMeta").where("postId", "in", postIds).execute();
    },
    async forgetAuthor(authorId) {
      await db.updateTable("searchMeta").set({ authorId: null }).where("authorId", "=", authorId).execute();
    },
    async clear() {
      if (sqlite) await sql`delete from search_fts`.execute(db);
      await db.deleteFrom("searchMeta").execute();
    },
    async query(q) {
      if (!q.nodeIds.length) return [];
      const integer = (value: number) => {
        if (!Number.isSafeInteger(value)) throw new Error("invalid search value");
        return value;
      };
      // Only folded [a-z0-9] words reach here, so the match expressions can't be injected.
      const terms = q.terms.filter((t) => /^[a-z0-9]+$/.test(t));
      // Dropping a bad term must not turn a search by words into one by author alone.
      if (!terms.length && (q.terms.length || q.authorId == null)) return [];
      const any = q.match === "any";
      const match = !terms.length
        ? sql`p.author_id = ${integer(q.authorId!)}`
        : sqlite
          ? sql`m.post_id in (select rowid from search_fts where search_fts match ${terms.map((t) => `"${t}"*`).join(any ? " OR " : " ")})`
          : sql`m.document @@ to_tsquery('simple', ${terms.map((t) => `${t}:*`).join(any ? " | " : " & ")})`;
      // By author alone the board's own table answers; by words, the index.
      const from = terms.length
        ? sql`search_meta m
          join posts p on p.id = m.post_id and p.topic_id = m.topic_id
          join topics t on t.id = p.topic_id and t.node_id = m.node_id`
        : sql`posts p join topics t on t.id = p.topic_id`;
      const source = terms.length ? "m" : "p";
      const fields = {
        authorId: `${source}.author_id`,
        topicId: `${source}.topic_id`,
        postId: terms.length ? "m.post_id" : "p.id",
        createdAt: `${source}.created_at`,
      };
      const operators = { eq: sql`=`, gte: sql`>=`, lte: sql`<=` };
      const conditions = [
        ...(q.filters ?? []),
        ...(terms.length && q.authorId != null
          ? [{ field: "authorId", op: "eq", value: q.authorId } as const]
          : []),
        ...(q.since !== undefined ? [{ field: "createdAt", op: "gte", value: q.since } as const] : []),
      ].map(({ field, op, value }) => {
        if (!Object.hasOwn(fields, field) || !Object.hasOwn(operators, op))
          throw new Error("invalid search filter");
        return sql`and ${sql.ref(fields[field])} ${operators[op]} ${integer(value)}`;
      });
      // Like phpBB2, a search covers SEARCH_RESULTS_MAX posts: 50,000 matches cost more than
      // anyone reads. One row over the limit says "more". The short names are there because the
      // CamelCasePlugin renames the result columns of raw queries too.
      const { rows } = await sql<{ pid: number; tid: number; nid: number; at: number }>`
        select p.id as pid, p.topic_id as tid, t.node_id as nid, p.created_at as at
        from ${from}
        where ${match} and p.visibility = 'core:public' and t.visibility = 'core:public'
          and t.moved_to_topic_id is null and t.node_id in (${sql.join(q.nodeIds)})
          ${sql.join(conditions, sql` `)}
        order by ${sql.ref(fields.createdAt)} desc, ${sql.ref(fields.postId)} desc
        limit ${SEARCH_RESULTS_MAX + 1}`.execute(db);
      return rows.map((r) => ({
        postId: n(r.pid),
        topicId: n(r.tid),
        nodeId: n(r.nid),
        createdAt: n(r.at),
      }));
    },
  };

  const polls: Repositories["polls"] = {
    async create(p) {
      const { id } = await db
        .insertInto("polls")
        .values({
          ...(p.id !== undefined ? { id: p.id } : {}),
          topicId: p.topicId,
          question: p.question,
          startsAt: p.startsAt,
          endsAt: p.endsAt,
          hideResults: p.hideResults ? 1 : 0,
          createdAt: Date.now(),
          lastPosition: Math.max(0, ...p.options.map((o) => o.position)),
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      if (p.options.length)
        await db
          .insertInto("pollOptions")
          .values(p.options.map((o) => ({ pollId: id, position: o.position, text: o.text, votes: o.votes })))
          .execute();
      return (await polls.forTopic(p.topicId))!;
    },
    async forTopic(topicId) {
      const p = await db.selectFrom("polls").selectAll().where("topicId", "=", topicId).executeTakeFirst();
      if (!p) return undefined;
      const options = await db
        .selectFrom("pollOptions")
        .select(["position", "text", "votes"])
        .where("pollId", "=", p.id)
        .orderBy("position")
        .execute();
      const voters = await db
        .selectFrom("pollVoters")
        .select((eb) => eb.fn.countAll().as("c"))
        .where("pollId", "=", p.id)
        .executeTakeFirstOrThrow();
      return {
        id: p.id,
        topicId: p.topicId,
        question: p.question,
        startsAt: n(p.startsAt),
        endsAt: p.endsAt === null ? null : n(p.endsAt),
        hideResults: !!p.hideResults,
        options: options.map((o) => ({ position: o.position, text: o.text, votes: o.votes })),
        voterCount: n(voters.c),
      };
    },
    async addVoters(pollId, userIds) {
      const ids = [...new Set(userIds)];
      if (!ids.length) return;
      await db
        .insertInto("pollVoters")
        .values(ids.map((userId) => ({ pollId, userId })))
        .onConflict((oc) => oc.columns(["pollId", "userId"]).doNothing())
        .execute();
    },
    async topicsWithPolls(topicIds) {
      const ids = [...new Set(topicIds)];
      if (!ids.length) return new Set();
      const rows = await db.selectFrom("polls").select("topicId").where("topicId", "in", ids).execute();
      return new Set(rows.map((r) => n(r.topicId)));
    },
    async hasVoted(pollId, userId) {
      const row = await db
        .selectFrom("pollVoters")
        .select("userId")
        .where("pollId", "=", pollId)
        .where("userId", "=", userId)
        .executeTakeFirst();
      return !!row;
    },
    async castVote(pollId, userId, position) {
      // The voter row first: its primary key decides a race between two votes by one member.
      return atomic(db, async (tx) => {
        const option = await tx
          .selectFrom("pollOptions")
          .select("position")
          .where("pollId", "=", pollId)
          .where("position", "=", position)
          .executeTakeFirst();
        if (!option) return false;
        const added = await tx
          .insertInto("pollVoters")
          .values({ pollId, userId })
          .onConflict((oc) => oc.columns(["pollId", "userId"]).doNothing())
          .executeTakeFirst();
        if (!Number(added.numInsertedOrUpdatedRows ?? 0)) return false;
        await tx
          .updateTable("pollOptions")
          .set((eb) => ({ votes: eb("votes", "+", 1) }))
          .where("pollId", "=", pollId)
          .where("position", "=", position)
          .execute();
        return true;
      });
    },
    async update(pollId, change) {
      await atomic(db, async (tx) => {
        const poll = await tx
          .selectFrom("polls")
          .select("lastPosition")
          .where("id", "=", pollId)
          .executeTakeFirstOrThrow();
        let last = n(poll.lastPosition);
        const kept = change.options.flatMap((o) => (o.position !== undefined ? [o.position] : []));
        let remove = tx.deleteFrom("pollOptions").where("pollId", "=", pollId);
        if (kept.length) remove = remove.where("position", "not in", kept);
        await remove.execute();
        for (const o of change.options) {
          if (o.position !== undefined) {
            await tx
              .updateTable("pollOptions")
              .set({ text: o.text })
              .where("pollId", "=", pollId)
              .where("position", "=", o.position)
              .execute();
          } else {
            last += 1;
            await tx
              .insertInto("pollOptions")
              .values({ pollId, position: last, text: o.text, votes: 0 })
              .execute();
          }
        }
        await tx
          .updateTable("polls")
          .set({ question: change.question, endsAt: change.endsAt, lastPosition: last })
          .where("id", "=", pollId)
          .execute();
      });
    },
    async setEnd(pollId, endsAt) {
      await db.updateTable("polls").set({ endsAt }).where("id", "=", pollId).execute();
    },
    async remove(pollId) {
      // Options and voters first, in one transaction, rather than relying on the cascade.
      await atomic(db, async (tx) => {
        // Without its poll the topic can be pruned: that is a change of the topic (#145).
        await tx
          .updateTable("topics")
          .set({ updatedAt: Date.now() })
          .where("id", "in", tx.selectFrom("polls").select("topicId").where("id", "=", pollId))
          .execute();
        await tx.deleteFrom("pollVoters").where("pollId", "=", pollId).execute();
        await tx.deleteFrom("pollOptions").where("pollId", "=", pollId).execute();
        await tx.deleteFrom("polls").where("id", "=", pollId).execute();
      });
    },
  };

  const smilies: Repositories["smilies"] = {
    async create(s) {
      const { id } = await db
        .insertInto("smilies")
        .values({
          ...(s.id !== undefined ? { id: s.id } : {}),
          code: s.code,
          image: s.image,
          emotion: s.emotion,
          position: s.position,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return { ...s, id };
    },
    async all() {
      const rows = await db.selectFrom("smilies").selectAll().orderBy("position").orderBy("id").execute();
      return rows.map(
        (r): Smiley => ({ id: r.id, code: r.code, image: r.image, emotion: r.emotion, position: r.position }),
      );
    },
    async update(id, patch) {
      if (Object.keys(patch).length)
        await db.updateTable("smilies").set(patch).where("id", "=", id).execute();
    },
    async delete(id) {
      await db.deleteFrom("smilies").where("id", "=", id).execute();
    },
    async deleteAll() {
      await db.deleteFrom("smilies").execute();
    },
  };

  const sessions: Repositories["sessions"] = {
    async create(session) {
      await db.insertInto("sessions").values(session).execute();
    },
    async get(id) {
      const r = await db.selectFrom("sessions").selectAll().where("id", "=", id).executeTakeFirst();
      return r && toSession(r);
    },
    async touch(id, lastSeenAt, expiresAt) {
      await db.updateTable("sessions").set({ lastSeenAt, expiresAt }).where("id", "=", id).execute();
    },
    async remove(id) {
      await db.deleteFrom("sessions").where("id", "=", id).execute();
    },
    async removeForUser(userId, keep) {
      let q = db.deleteFrom("sessions").where("userId", "=", userId);
      if (keep !== undefined) q = q.where("id", "!=", keep);
      const r = await q.executeTakeFirst();
      return Number(r.numDeletedRows);
    },
    async listForUser(userId) {
      const rows = await db
        .selectFrom("sessions")
        .selectAll()
        .where("userId", "=", userId)
        .orderBy("lastSeenAt", "desc")
        .execute();
      return rows.map(toSession);
    },
    async activeUserIds(since, now) {
      const { rows } = await sql<{ userId: number }>`
        with ${onlineMembers(since, now)} select user_id from active order by seen desc, user_id`.execute(db);
      return rows.map((r) => n(r.userId));
    },
    async purgeExpired(now) {
      const r = await db.deleteFrom("sessions").where("expiresAt", "<=", now).executeTakeFirst();
      return Number(r.numDeletedRows);
    },
  };

  const online: Repositories["online"] = {
    async summary(since, now) {
      const { rows } = await sql<Record<"all" | "hidden" | "guests" | "total" | "at", number | null>>`
        with ${onlineMembers(since, now)}
        select count(*) as "all", count(h.user_id) as hidden,
          (select count(*) from online_guests where present = 1 and seen_at >= ${since}) as guests,
          (select total from online_record where id = 1) as total,
          (select at from online_record where id = 1) as at
        from active a ${hiddenJoin}`.execute(db);
      const r = rows[0]!;
      return {
        members: n(r.all) - n(r.hidden),
        hidden: n(r.hidden),
        guests: n(r.guests),
        record: r.total === null ? null : { total: n(r.total), at: n(r.at) },
      };
    },
    async members(q) {
      const may = q.seeHidden
        ? sql``
        : q.viewer === null
          ? sql`where h.user_id is null`
          : sql`where h.user_id is null or a.user_id = ${q.viewer}`;
      // The count comes along with the page, also past the last one (where the page is empty).
      const { rows } = await sql<{
        total: number;
        id: number | null;
        slug: string;
        username: string;
        seen: number;
        hidden: number;
      }>`
        with ${onlineMembers(q.since, q.now)},
        shown as (
          select a.user_id, a.seen, case when h.user_id is null then 0 else 1 end as hidden
          from active a ${hiddenJoin} ${may})
        select c.total, p.* from (select count(*) as total from shown) c left join (
          select u.id, u.slug, u.username, s.seen, s.hidden from shown s join users u on u.id = s.user_id
          order by s.seen desc, u.id limit ${q.limit} offset ${q.offset}) p on 1 = 1
        order by p.seen desc, p.id`.execute(db);
      return {
        total: n(rows[0]?.total),
        items: rows.flatMap((r) =>
          r.id === null
            ? []
            : [
                {
                  user: { id: n(r.id), slug: r.slug, username: r.username },
                  hidden: n(r.hidden) === 1,
                  seenAt: n(r.seen),
                },
              ],
        ),
      };
    },
    async places(userIds, since, now) {
      const out = new Map<Id, Place>();
      if (!userIds.length) return out;
      const { rows } = await sql<{ userId: number; place: string; placeId: number | null }>`
        select user_id, place, place_id from sessions s
        where user_id in (${sql.join(userIds)}) and last_seen_at >= ${since - SESSION_TOUCH_MS} and expires_at > ${now}
        order by place_at desc nulls last, id`.execute(db);
      for (const r of rows) if (!out.has(n(r.userId))) out.set(n(r.userId), toPlace(r.place, r.placeId));
      return out;
    },
    async lastPages(userId) {
      const rows = await db
        .selectFrom("sessions")
        .select(["id", "place", "placeId", "placeAt"])
        .where("userId", "=", userId)
        .where("placeAt", "is not", null)
        .execute();
      return new Map(rows.map((r) => [r.id, { place: toPlace(r.place, r.placeId), at: n(r.placeAt) }]));
    },
    async saveMembers(rows) {
      // In one order, so two replicas saving the same sessions wait for each other, never deadlock.
      const sorted = rows.toSorted((a, b) => (a.sessionId < b.sessionId ? -1 : 1));
      for (let i = 0; i < sorted.length; i += 100)
        await atomic(db, async (db) => {
          for (const { sessionId, place, at } of sorted.slice(i, i + 100))
            await sql`update sessions set place = ${place.kind}, place_id = ${place.id}, place_at = ${at}
              where id = ${sessionId} and (place_at is null or place_at < ${at})`.execute(db);
        });
    },
    async saveGuests(rows) {
      const sorted = rows.toSorted((a, b) => (a.id < b.id ? -1 : 1));
      for (let i = 0; i < sorted.length; i += 500) {
        const values = sorted.slice(i, i + 500).map((r) => sql`(${r.id}, ${r.at}, ${r.present ? 1 : 0})`);
        await sql`insert into online_guests (id, seen_at, present) values ${sql.join(values)}
          on conflict (id) do update set seen_at = excluded.seen_at, present = excluded.present
          where excluded.seen_at > online_guests.seen_at`.execute(db);
      }
    },
    async raiseRecord(total, at) {
      await sql`insert into online_record (id, total, at) values (1, ${total}, ${at})
        on conflict (id) do update set total = excluded.total, at = excluded.at
        where excluded.total > online_record.total`.execute(db);
    },
    async forget(before) {
      const guests = await db.deleteFrom("onlineGuests").where("seenAt", "<", before).executeTakeFirst();
      const places = await db
        .updateTable("sessions")
        .set({ place: "", placeId: null, placeAt: null })
        .where("placeAt", "<", before)
        .executeTakeFirst();
      return Number(guests.numDeletedRows) + Number(places.numUpdatedRows);
    },
  };

  const emailTokens: Repositories["emailTokens"] = {
    async create(t) {
      await db
        .insertInto("emailTokens")
        .values({ ...t, usedAt: null, targetEmail: t.targetEmail ?? null })
        .execute();
    },
    async peek(tokenHash, purpose, now) {
      const r = await db
        .selectFrom("emailTokens")
        .select(["userId", "targetEmail"])
        .where("tokenHash", "=", tokenHash)
        .where("purpose", "=", purpose)
        .where("usedAt", "is", null)
        .where("expiresAt", ">", now)
        .executeTakeFirst();
      return r && { userId: n(r.userId), targetEmail: r.targetEmail };
    },
    async consume(tokenHash, purpose, now) {
      const row = await db
        .updateTable("emailTokens")
        .set({ usedAt: now, targetEmail: null })
        .where("tokenHash", "=", tokenHash)
        .where("purpose", "=", purpose)
        .where("usedAt", "is", null)
        .where("expiresAt", ">", now)
        .returning("userId")
        .executeTakeFirst();
      return row && n(row.userId);
    },
    async revoke(userId, purpose, now) {
      await db
        .updateTable("emailTokens")
        .set({ usedAt: now, targetEmail: null })
        .where("userId", "=", userId)
        .where("purpose", "=", purpose)
        .where("usedAt", "is", null)
        .execute();
    },
    async lastIssued(userId, purpose) {
      const r = await db
        .selectFrom("emailTokens")
        .select((eb) => eb.fn.max("createdAt").as("at"))
        .where("userId", "=", userId)
        .where("purpose", "=", purpose)
        .executeTakeFirst();
      return r?.at == null ? undefined : n(r.at);
    },
    async purgeExpired(now) {
      const result = await db.deleteFrom("emailTokens").where("expiresAt", "<=", now).executeTakeFirst();
      return Number(result.numDeletedRows);
    },
  };

  const jobs: Repositories["jobs"] = {
    async enqueue(type, payload, opts) {
      const now = Date.now();
      const { id } = await db
        .insertInto("jobs")
        .values({
          type,
          payload: JSON.stringify(payload ?? {}),
          status: "queued",
          runAt: opts?.runAt ?? now,
          attempts: 0,
          maxAttempts: opts?.maxAttempts ?? 5,
          lockedBy: null,
          lockedUntil: null,
          lastError: "",
          createdAt: now,
          finishedAt: null,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      return n(id);
    },
    async claim(types, workerId, now, leaseMs) {
      if (!types.length) return undefined;
      // Optimistic claim, portable across engines: pick candidates, then take one with a
      // conditional UPDATE. Losing a race just means trying the next candidate.
      const due = (eb: ExpressionBuilder<Schema, "jobs">) =>
        eb.or([
          eb.and([eb("status", "=", "queued"), eb("runAt", "<=", now)]),
          eb.and([eb("status", "=", "running"), eb("lockedUntil", "<", now)]),
        ]);
      const candidates = await db
        .selectFrom("jobs")
        .select("id")
        .where("type", "in", types)
        .where(due)
        .orderBy("runAt")
        .orderBy("id")
        .limit(5)
        .execute();
      for (const { id } of candidates) {
        const r = await db
          .updateTable("jobs")
          .set((eb) => ({
            status: "running",
            lockedBy: workerId,
            lockedUntil: now + leaseMs,
            attempts: eb("attempts", "+", 1),
          }))
          .where("id", "=", id)
          .where(due)
          .executeTakeFirst();
        if (Number(r.numUpdatedRows) === 1) return jobs.get(n(id));
      }
      return undefined;
    },
    async complete(id, now) {
      await db
        .updateTable("jobs")
        // Payloads can hold secrets (a mail job carries a one-time link); drop them when done.
        .set({ status: "done", finishedAt: now, lockedBy: null, lockedUntil: null, payload: "{}" })
        .where("id", "=", id)
        .execute();
    },
    async fail(id, error, now, retryAt) {
      await db
        .updateTable("jobs")
        .set({
          status: retryAt === null ? "failed" : "queued",
          runAt: retryAt ?? now,
          finishedAt: retryAt === null ? now : null,
          lastError: error.slice(0, 2000),
          lockedBy: null,
          lockedUntil: null,
          ...(retryAt === null ? { payload: "{}" } : {}),
        })
        .where("id", "=", id)
        .execute();
    },
    async get(id) {
      const r = await db.selectFrom("jobs").selectAll().where("id", "=", id).executeTakeFirst();
      return r && toJob(r);
    },
    async purgeFinished(before) {
      const r = await db
        .deleteFrom("jobs")
        .where("status", "in", ["done", "failed"])
        .where("finishedAt", "<", before)
        .executeTakeFirst();
      return Number(r.numDeletedRows);
    },
  };

  const toRule = (r: Selectable<Schema["forumPruning"]>): PruningRule => ({
    nodeId: r.nodeId,
    enabled: r.enabled === 1,
    days: r.days,
    everyDays: r.everyDays,
    nextRunAt: r.nextRunAt === null ? null : n(r.nextRunAt),
  });
  const pruning: Repositories["pruning"] = {
    async get(nodeId, options) {
      const query = db.selectFrom("forumPruning").selectAll().where("nodeId", "=", nodeId);
      const r = await (options?.forUpdate && dialect === "pg" ? query.forUpdate() : query).executeTakeFirst();
      return r && toRule(r);
    },
    async all() {
      return (await db.selectFrom("forumPruning").selectAll().orderBy("nodeId").execute()).map(toRule);
    },
    async save({ nodeId, ...rule }) {
      const values = { ...rule, enabled: rule.enabled ? 1 : 0 };
      await db
        .insertInto("forumPruning")
        .values({ nodeId, ...values })
        .onConflict((oc) => oc.column("nodeId").doUpdateSet(values))
        .execute();
    },
    async due(now) {
      const rows = await db
        .selectFrom("forumPruning")
        .selectAll()
        .where("enabled", "=", 1)
        .where("nextRunAt", "<=", now)
        .orderBy("nodeId")
        .execute();
      return rows.map(toRule);
    },
    async advance(nodeId, from, to) {
      const r = await db
        .updateTable("forumPruning")
        .set({ nextRunAt: to })
        .where("nodeId", "=", nodeId)
        .where("enabled", "=", 1)
        .where("nextRunAt", "=", from)
        .executeTakeFirst();
      return Number(r.numUpdatedRows) === 1;
    },
  };

  const toMailing = (r: Selectable<Schema["massMailings"]>): MassMailing => ({
    id: n(r.id),
    token: r.token,
    subject: r.subject,
    body: r.body,
    groupId: r.groupId === null ? null : n(r.groupId),
    createdBy: r.createdBy === null ? null : n(r.createdBy),
    createdAt: n(r.createdAt),
    status: r.status as MassMailing["status"],
    reason: r.reason,
    recipients: r.recipients,
    upTo: n(r.upTo),
    cursor: n(r.cursor),
    run: r.run,
    nextRunAt: n(r.nextRunAt),
    pausedUntil: r.pausedUntil === null ? null : n(r.pausedUntil),
    outages: r.outages,
    refusals: r.refusals,
    sent: r.sent,
    failed: r.failed,
    unclear: r.unclear,
    finishedAt: r.finishedAt === null ? null : n(r.finishedAt),
  });
  const massMail: Repositories["massMail"] = {
    async create(m) {
      // Either unique index may refuse it: the form's token, or the one being sent.
      const r = await db
        .insertInto("massMailings")
        .values({
          ...m,
          status: "sending",
          run: 1,
          nextRunAt: m.createdAt,
          pausedUntil: null,
          finishedAt: null,
        })
        .onConflict((oc) => oc.doNothing())
        .returning("id")
        .executeTakeFirst();
      return r && n(r.id);
    },
    async get(id, options) {
      const query = db.selectFrom("massMailings").selectAll().where("id", "=", id);
      const r = await (options?.forUpdate && dialect === "pg" ? query.forUpdate() : query).executeTakeFirst();
      return r && toMailing(r);
    },
    async byToken(token) {
      const r = await db.selectFrom("massMailings").selectAll().where("token", "=", token).executeTakeFirst();
      return r && toMailing(r);
    },
    async sending() {
      const r = await db
        .selectFrom("massMailings")
        .selectAll()
        .where("status", "=", "sending")
        .executeTakeFirst();
      return r && toMailing(r);
    },
    async recent(limit) {
      const rows = await db
        .selectFrom("massMailings")
        .selectAll()
        .orderBy("id", "desc")
        .limit(limit)
        .execute();
      return rows.map(toMailing);
    },
    async update(id, patch) {
      await db.updateTable("massMailings").set(patch).where("id", "=", id).execute();
    },
    async candidates({ groupId, after, upTo, limit }) {
      let q = db
        .selectFrom("users as u")
        .select(["u.id", "u.email"])
        .where("u.status", "=", "active")
        .where("u.origin", "=", "local")
        .where("u.email", "is not", null)
        .where("u.id", ">", after)
        .where("u.id", "<=", upTo)
        // Only choices that differ from the default are stored: a row is an opt-out.
        .where((eb) =>
          eb.not(
            eb.exists(
              eb
                .selectFrom("userPreferences as p")
                .select("p.userId")
                .whereRef("p.userId", "=", "u.id")
                .where("p.key", "=", boardMail.key)
                .where("p.value", "=", "false"),
            ),
          ),
        );
      if (groupId !== null)
        q = q.where((eb) =>
          eb.exists(
            eb
              .selectFrom("memberships as m")
              .select("m.userId")
              .whereRef("m.userId", "=", "u.id")
              .where("m.groupId", "=", groupId)
              .where("m.pending", "=", 0),
          ),
        );
      const rows = await q.orderBy("u.id").limit(limit).execute();
      return rows.map((r) => ({ id: n(r.id), email: r.email! }));
    },
    take: (id, from, userId, now) =>
      atomic(db, async (tx) => {
        // The member's row is touched before the mailing's, as when an account is deleted.
        const added = await tx
          .insertInto("massMailPending")
          .values({ mailingId: id, userId, attempts: 0, dueAt: null, claimedAt: now })
          .onConflict((oc) => oc.doNothing())
          .returning("userId")
          .executeTakeFirst();
        if (!added) return false;
        const moved = await tx
          .updateTable("massMailings")
          .set({ cursor: userId })
          .where("id", "=", id)
          .where("status", "=", "sending")
          .where("cursor", "=", from)
          .executeTakeFirst();
        if (Number(moved.numUpdatedRows) === 1) return true;
        await tx
          .deleteFrom("massMailPending")
          .where("mailingId", "=", id)
          .where("userId", "=", userId)
          .execute();
        return false;
      }),
    async due(id, now, limit) {
      const rows = await db
        .selectFrom("massMailPending")
        .select(["userId", "attempts"])
        .where("mailingId", "=", id)
        .where("dueAt", "<=", now)
        .orderBy("dueAt")
        .orderBy("userId")
        .limit(limit)
        .execute();
      return rows.map((r) => ({ userId: n(r.userId), attempts: r.attempts }));
    },
    async retake(id, userId, now) {
      const r = await db
        .updateTable("massMailPending")
        .set({ dueAt: null, claimedAt: now })
        .where("mailingId", "=", id)
        .where("userId", "=", userId)
        .where("dueAt", "<=", now)
        .where((eb) =>
          eb.exists(
            eb
              .selectFrom("massMailings as m")
              .select("m.id")
              .where("m.id", "=", id)
              .where("m.status", "=", "sending"),
          ),
        )
        .executeTakeFirst();
      return Number(r.numUpdatedRows) === 1;
    },
    async wait(id, userId, dueAt, attempts) {
      await db
        .updateTable("massMailPending")
        .set({ dueAt, attempts, claimedAt: null })
        .where("mailingId", "=", id)
        .where("userId", "=", userId)
        .where("dueAt", "is", null)
        .execute();
    },
    async settle(id, userId) {
      const r = await db
        .deleteFrom("massMailPending")
        .where("mailingId", "=", id)
        .where("userId", "=", userId)
        .where("dueAt", "is", null)
        .executeTakeFirst();
      return Number(r.numDeletedRows) === 1;
    },
    async dropWaiting(id) {
      const r = await db
        .deleteFrom("massMailPending")
        .where("mailingId", "=", id)
        .where("dueAt", "is not", null)
        .executeTakeFirst();
      return Number(r.numDeletedRows);
    },
    async lost(before) {
      const rows = await db
        .selectFrom("massMailPending")
        .select(["mailingId", "userId"])
        .where("dueAt", "is", null)
        .where("claimedAt", "<", before)
        .execute();
      return rows.map((r) => ({ mailingId: n(r.mailingId), userId: n(r.userId) }));
    },
    async anyPending(id) {
      const r = await db
        .selectFrom("massMailPending")
        .select("userId")
        .where("mailingId", "=", id)
        .limit(1)
        .executeTakeFirst();
      return !!r;
    },
    async ofMember(userId) {
      const written = await db
        .selectFrom("massMailings")
        .selectAll()
        .where("createdBy", "=", userId)
        .orderBy("id")
        .execute();
      const pending = await db
        .selectFrom("massMailPending")
        .select("mailingId")
        .where("userId", "=", userId)
        .orderBy("mailingId")
        .execute();
      return { written: written.map(toMailing), pending: pending.map((r) => n(r.mailingId)) };
    },
    async forgetMember(userId) {
      await db.updateTable("massMailings").set({ createdBy: null }).where("createdBy", "=", userId).execute();
      await db.deleteFrom("massMailPending").where("userId", "=", userId).execute();
    },
  };

  const throttle: Repositories["throttle"] = {
    async get(key) {
      const r = await db.selectFrom("throttle").selectAll().where("key", "=", key).executeTakeFirst();
      return r && { failures: n(r.failures), last: n(r.last) };
    },
    async put(key, failures, last) {
      await db
        .insertInto("throttle")
        .values({ key, failures, last })
        .onConflict((oc) => oc.column("key").doUpdateSet({ failures, last }))
        .execute();
    },
    async increment(key, now, windowMs) {
      await db
        .insertInto("throttle")
        .values({ key, failures: 1, last: now })
        .onConflict((oc) =>
          oc.column("key").doUpdateSet((eb) => ({
            failures: eb
              .case()
              .when("throttle.last", "<", now - windowMs)
              .then(1)
              .else(eb("throttle.failures", "+", 1))
              .end(),
            last: eb.case().when("throttle.last", "<", now).then(now).else(eb.ref("throttle.last")).end(),
          })),
        )
        .execute();
    },
    async remove(key) {
      await db.deleteFrom("throttle").where("key", "=", key).execute();
    },
    async purge(before) {
      const r = await db.deleteFrom("throttle").where("last", "<", before).executeTakeFirst();
      return Number(r.numDeletedRows);
    },
  };

  return {
    nodes,
    topics,
    posts,
    users,
    credentials,
    sessions,
    online,
    emailTokens,
    jobs,
    throttle,
    groups,
    roles,
    grants,
    legacyIds,
    slugs,
    audit,
    ranks,
    profileFields,
    smilies,
    polls,
    bans,
    messages,
    watches,
    digests,
    search,
    invites,
    pruning,
    massMail,
    fields: fieldStore(db),
    raw: db.withoutPlugins(),
    transaction: (fn) =>
      db.isTransaction
        ? fn(createRepositories(db, dialect))
        : db.transaction().execute((trx) => fn(createRepositories(trx, dialect))),
  };
}

export { idsOf };
