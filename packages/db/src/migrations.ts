// SPDX-License-Identifier: AGPL-3.0-or-later
// Embedded migrations (bundle-safe; no filesystem lookup). Rules (CONTAINERS.md §4.4):
// append only, expand/contract, never edit a released migration.
// They run without the CamelCasePlugin, so names here are the real snake_case names.

import { skeleton, slugify, USER_SLUG_MAX } from "@postmodem/core";
import { type ColumnDefinitionBuilder, type CreateTableBuilder, type Kysely, sql } from "kysely";
import type { Migration } from "kysely/migration";

export type Dialect = "sqlite" | "pg";

type Db = Kysely<unknown>;
type Table = CreateTableBuilder<string, never>;

/** Auto-generated id that still accepts explicit (legacy) values. */
function withId(t: Table, dialect: Dialect): Table {
  return dialect === "sqlite"
    ? t.addColumn("id", "integer", (c) => c.primaryKey().autoIncrement())
    : t.addColumn("id", "bigint", (c) => c.primaryKey().generatedByDefaultAsIdentity());
}
const notNull = (c: ColumnDefinitionBuilder) => c.notNull();
const zero = (c: ColumnDefinitionBuilder) => c.notNull().defaultTo(0);
const empty = (c: ColumnDefinitionBuilder) => c.notNull().defaultTo("");

export function migrations(dialect: Dialect): Record<string, Migration> {
  return {
    "0001_settings": {
      // Created by M0 with a hand-written runner; IF NOT EXISTS keeps old dev databases working.
      async up(db: Db) {
        await db.schema
          .createTable("settings")
          .ifNotExists()
          .addColumn("key", "text", (c) => c.primaryKey())
          .addColumn("value", dialect === "pg" ? "jsonb" : "text", notNull)
          .addColumn(
            "updated_at",
            dialect === "pg" ? "timestamptz" : "text",
            dialect === "pg" ? (c) => c.notNull().defaultTo(sql`now()`) : notNull,
          )
          .execute();
      },
    },

    "0002_core_model": {
      async up(db: Db) {
        const s = db.schema;

        await withId(s.createTable("nodes"), dialect)
          .addColumn("parent_id", "bigint", (c) => c.references("nodes.id"))
          .addColumn("path", "text", notNull)
          .addColumn("depth", "integer", zero)
          .addColumn("position", "integer", zero)
          .addColumn("kind", "text", notNull)
          .addColumn("title", "text", notNull)
          .addColumn("slug", "text", notNull)
          .addColumn("description", "text", empty)
          .addColumn("link_url", "text")
          .addColumn("locked", "integer", zero)
          .addColumn("topic_count", "bigint", zero)
          .addColumn("post_count", "bigint", zero)
          .addColumn("last_post_id", "bigint")
          .addColumn("visibility", "text", (c) => c.notNull().defaultTo("core:public"))
          .addColumn("created_at", "bigint", notNull)
          .addColumn("updated_at", "bigint", notNull)
          .execute();
        await s.createIndex("nodes_parent_position").on("nodes").columns(["parent_id", "position"]).execute();
        await s.createIndex("nodes_path").on("nodes").column("path").execute();
        await s.createIndex("nodes_slug").on("nodes").column("slug").unique().execute();

        await withId(s.createTable("users"), dialect)
          .addColumn("username", "text", notNull)
          .addColumn("username_key", "text", notNull)
          .addColumn("email", "text")
          .addColumn("email_key", "text")
          .addColumn("origin", "text", (c) => c.notNull().defaultTo("local"))
          .addColumn("status", "text", (c) => c.notNull().defaultTo("active"))
          .addColumn("created_at", "bigint", notNull)
          .addColumn("last_seen_at", "bigint")
          .addColumn("post_count", "bigint", zero)
          .addColumn("rank_id", "bigint")
          .addColumn("signature_source", "text", empty)
          .addColumn("signature_format", "text", (c) => c.notNull().defaultTo("bbcode-phpbb2"))
          .addColumn("avatar", "text")
          .addColumn("location", "text", empty)
          .addColumn("website", "text", empty)
          .addColumn("locale", "text")
          .addColumn("timezone", "text")
          .execute();
        // Uniqueness per origin: a remote "alice@example.social" may share a name with local alice.
        await s
          .createIndex("users_username_key")
          .on("users")
          .columns(["origin", "username_key"])
          .unique()
          .execute();
        await s.createIndex("users_email_key").on("users").column("email_key").unique().execute(); // NULLs don't collide

        await s
          .createTable("credentials")
          .addColumn("user_id", "bigint", (c) => c.primaryKey().references("users.id").onDelete("cascade"))
          .addColumn("scheme", "text", notNull)
          .addColumn("hash", "text", notNull)
          .addColumn("updated_at", "bigint", notNull)
          .execute();

        await withId(s.createTable("email_tokens"), dialect)
          .addColumn("user_id", "bigint", (c) => c.notNull().references("users.id").onDelete("cascade"))
          .addColumn("purpose", "text", notNull)
          .addColumn("token_hash", "text", (c) => c.notNull().unique())
          .addColumn("expires_at", "bigint", notNull)
          .addColumn("used_at", "bigint")
          .addColumn("created_at", "bigint", notNull)
          .execute();

        await s
          .createTable("sessions")
          .addColumn("id", "text", (c) => c.primaryKey())
          .addColumn("user_id", "bigint", (c) => c.notNull().references("users.id").onDelete("cascade"))
          .addColumn("created_at", "bigint", notNull)
          .addColumn("last_seen_at", "bigint", notNull)
          .addColumn("expires_at", "bigint", notNull)
          .addColumn("user_agent", "text", empty)
          .execute();
        await s.createIndex("sessions_user").on("sessions").column("user_id").execute();
        await s.createIndex("sessions_last_seen").on("sessions").column("last_seen_at").execute();

        await withId(s.createTable("groups"), dialect)
          .addColumn("name", "text", notNull)
          .addColumn("name_key", "text", (c) => c.notNull().unique())
          .addColumn("description", "text", empty)
          .addColumn("kind", "text", notNull)
          .addColumn("created_at", "bigint", notNull)
          .execute();

        await s
          .createTable("memberships")
          .addColumn("group_id", "bigint", (c) => c.notNull().references("groups.id").onDelete("cascade"))
          .addColumn("user_id", "bigint", (c) => c.notNull().references("users.id").onDelete("cascade"))
          .addColumn("role", "text", (c) => c.notNull().defaultTo("member"))
          .addColumn("pending", "integer", zero)
          .addPrimaryKeyConstraint("memberships_pk", ["group_id", "user_id"])
          .execute();
        await s.createIndex("memberships_user").on("memberships").column("user_id").execute();

        await withId(s.createTable("roles"), dialect)
          .addColumn("key", "text", (c) => c.notNull().unique())
          .addColumn("name", "text", notNull)
          .addColumn("builtin", "integer", zero)
          .execute();

        await s
          .createTable("role_capabilities")
          .addColumn("role_id", "bigint", (c) => c.notNull().references("roles.id").onDelete("cascade"))
          .addColumn("capability", "text", notNull)
          .addColumn("effect", "text", notNull)
          .addPrimaryKeyConstraint("role_capabilities_pk", ["role_id", "capability"])
          .execute();

        await withId(s.createTable("grants"), dialect)
          .addColumn("role_id", "bigint", (c) => c.notNull().references("roles.id").onDelete("cascade"))
          .addColumn("subject_type", "text", notNull)
          .addColumn("subject_id", "bigint")
          .addColumn("node_id", "bigint", (c) => c.references("nodes.id").onDelete("cascade"))
          .addColumn("created_at", "bigint", notNull)
          .execute();
        await s.createIndex("grants_node").on("grants").column("node_id").execute();
        await s.createIndex("grants_subject").on("grants").columns(["subject_type", "subject_id"]).execute();

        await withId(s.createTable("topics"), dialect)
          .addColumn("node_id", "bigint", (c) => c.notNull().references("nodes.id"))
          .addColumn("title", "text", notNull)
          .addColumn("slug", "text", notNull)
          .addColumn("author_id", "bigint")
          .addColumn("author_name", "text", empty)
          .addColumn("type", "text", (c) => c.notNull().defaultTo("normal"))
          .addColumn("locked", "integer", zero)
          .addColumn("moved_to_topic_id", "bigint")
          .addColumn("reply_count", "bigint", zero)
          .addColumn("view_count", "bigint", zero)
          .addColumn("first_post_id", "bigint")
          .addColumn("last_post_id", "bigint")
          .addColumn("last_post_at", "bigint")
          .addColumn("visibility", "text", (c) => c.notNull().defaultTo("core:public"))
          .addColumn("created_at", "bigint", notNull)
          .addColumn("updated_at", "bigint", notNull)
          .execute();
        await s
          .createIndex("topics_node_activity")
          .on("topics")
          .columns(["node_id", "visibility", "last_post_at"])
          .execute();
        await s.createIndex("topics_slug").on("topics").column("slug").unique().execute();

        await withId(s.createTable("posts"), dialect)
          .addColumn("topic_id", "bigint", (c) => c.notNull())
          .addColumn("node_id", "bigint", (c) => c.notNull())
          .addColumn("author_id", "bigint")
          .addColumn("author_name", "text", empty)
          .addColumn("source", "text", notNull)
          .addColumn("format", "text", notNull)
          .addColumn("rendered", "text")
          .addColumn("render_version", "integer", zero)
          .addColumn("visibility", "text", (c) => c.notNull().defaultTo("core:public"))
          .addColumn("created_at", "bigint", notNull)
          .addColumn("edited_at", "bigint")
          .addColumn("edit_count", "integer", zero)
          .execute();
        await s
          .createIndex("posts_topic_order")
          .on("posts")
          .columns(["topic_id", "visibility", "created_at", "id"])
          .execute();
        await s.createIndex("posts_node").on("posts").columns(["node_id", "visibility"]).execute();
        await s.createIndex("posts_author").on("posts").column("author_id").execute();

        await withId(s.createTable("ranks"), dialect)
          .addColumn("title", "text", notNull)
          .addColumn("min_posts", "bigint")
          .addColumn("special", "integer", zero)
          .addColumn("image", "text")
          .execute();

        await withId(s.createTable("smilies"), dialect)
          .addColumn("code", "text", (c) => c.notNull().unique())
          .addColumn("image", "text", notNull)
          .addColumn("emotion", "text", empty)
          .addColumn("position", "integer", zero)
          .execute();

        await withId(s.createTable("audit_log"), dialect)
          .addColumn("at", "bigint", notNull)
          .addColumn("actor_id", "bigint")
          .addColumn("action", "text", notNull)
          .addColumn("target_type", "text", notNull)
          .addColumn("target_id", "text", notNull)
          .addColumn("details", "text", (c) => c.notNull().defaultTo("{}"))
          .execute();
        await s.createIndex("audit_log_at").on("audit_log").column("at").execute();

        await s
          .createTable("legacy_ids")
          .addColumn("source", "text", notNull)
          .addColumn("kind", "text", notNull)
          .addColumn("legacy_id", "text", notNull)
          .addColumn("new_id", "bigint", notNull)
          .addPrimaryKeyConstraint("legacy_ids_pk", ["source", "kind", "legacy_id"])
          .execute();

        await s
          .createTable("slug_history")
          .addColumn("kind", "text", notNull)
          .addColumn("slug", "text", notNull)
          .addColumn("entity_id", "bigint", notNull)
          .addColumn("created_at", "bigint", notNull)
          .addPrimaryKeyConstraint("slug_history_pk", ["kind", "slug"])
          .execute();
      },
    },
    "0003_accounts": {
      async up(db: Db) {
        // Board rules acceptance (slice 4): which version of the rules, and when.
        await db.schema.alterTable("users").addColumn("rules_version", "bigint").execute();
        await db.schema.alterTable("users").addColumn("rules_accepted_at", "bigint").execute();
        await db.schema.alterTable("sessions").addColumn("ip", "text", empty).execute();
        // Lookalike-folded username (core `skeleton()`), so "Admin" and Cyrillic "Аdmin" collide.
        await db.schema.alterTable("users").addColumn("username_skeleton", "text", empty).execute();
        const rows = await sql<{ id: number; username: string }>`select id, username from users`.execute(db);
        for (const r of rows.rows)
          await sql`update users set username_skeleton = ${skeleton(r.username)} where id = ${r.id}`.execute(
            db,
          );
        await db.schema
          .createIndex("users_username_skeleton")
          .on("users")
          .column("username_skeleton")
          .execute();
      },
    },
    "0004_jobs_and_throttle": {
      async up(db: Db) {
        const s = db.schema;
        await withId(s.createTable("jobs"), dialect)
          .addColumn("type", "text", notNull)
          .addColumn("payload", "text", (c) => c.notNull().defaultTo("{}"))
          .addColumn("status", "text", (c) => c.notNull().defaultTo("queued"))
          .addColumn("run_at", "bigint", notNull)
          .addColumn("attempts", "integer", zero)
          .addColumn("max_attempts", "integer", (c) => c.notNull().defaultTo(5))
          .addColumn("locked_by", "text")
          .addColumn("locked_until", "bigint")
          .addColumn("last_error", "text", empty)
          .addColumn("created_at", "bigint", notNull)
          .addColumn("finished_at", "bigint")
          .execute();
        await s.createIndex("jobs_due").on("jobs").columns(["status", "run_at"]).execute();

        await s
          .createTable("throttle")
          .addColumn("key", "text", (c) => c.primaryKey())
          .addColumn("failures", "integer", notNull)
          .addColumn("last", "bigint", notNull)
          .execute();
        await s.createIndex("throttle_last").on("throttle").column("last").execute();
        await s.createIndex("email_tokens_user").on("email_tokens").columns(["user_id", "purpose"]).execute();
      },
    },
    "0005_user_slugs": {
      async up(db: Db) {
        // Profile URLs in the numbered and slug styles (ADR 0012): /u/42-alucard, /user/alucard.
        await db.schema.alterTable("users").addColumn("slug", "text", empty).execute();
        const rows = await sql<{
          id: number;
          username: string;
        }>`select id, username from users order by id`.execute(db);
        const taken = new Set<string>();
        for (const r of rows.rows) {
          const base = slugify(r.username, USER_SLUG_MAX) || `user-${r.id}`;
          const slug = taken.has(base) ? `${base}-${r.id}` : base;
          taken.add(slug);
          await sql`update users set slug = ${slug} where id = ${r.id}`.execute(db);
        }
        await db.schema.createIndex("users_slug").on("users").column("slug").unique().execute();
      },
    },
    "0006_listing_indexes": {
      async up(db: Db) {
        // Forum pages list topics announcements first, then stickies, then by last activity
        // (topics.listByNode). Indexing those exact expressions lets SQLite and Postgres walk
        // the index instead of sorting the whole forum on every page view (M1 slice 7).
        await sql`create index topics_node_listing on topics (node_id, visibility,
          (case type when 'announcement' then 0 when 'sticky' then 1 else 2 end),
          (coalesce(last_post_at, created_at)) desc, id desc)`.execute(db);
        // "Newest member" on the index page: local, active, latest first.
        await db.schema
          .createIndex("users_newest")
          .on("users")
          .columns(["origin", "status", "created_at", "id"])
          .execute();
      },
    },
    "0007_topics_by_author": {
      async up(db: Db) {
        // A profile's recent topics. (Who's online uses sessions_last_seen from 0003.)
        await db.schema
          .createIndex("topics_author")
          .on("topics")
          .columns(["author_id", "created_at"])
          .execute();
      },
    },
    "0008_post_subjects": {
      async up(db: Db) {
        // phpBB2's optional per-post subject (posts_text.post_subject), shown above the post.
        await db.schema.alterTable("posts").addColumn("subject", "text", empty).execute();
      },
    },
    "0009_polls": {
      async up(db: Db) {
        // phpBB2 polls (vote_desc, vote_results, vote_voters); one per topic.
        const s = db.schema;
        await withId(s.createTable("polls"), dialect)
          .addColumn("topic_id", "bigint", (c) => c.notNull().unique())
          .addColumn("question", "text", notNull)
          .addColumn("starts_at", "bigint", notNull)
          .addColumn("ends_at", "bigint")
          .addColumn("hide_results", "integer", zero)
          .addColumn("created_at", "bigint", notNull)
          .execute();
        await s
          .createTable("poll_options")
          .addColumn("poll_id", "bigint", (c) => c.notNull().references("polls.id").onDelete("cascade"))
          .addColumn("position", "integer", notNull)
          .addColumn("text", "text", notNull)
          .addColumn("votes", "integer", zero)
          .addPrimaryKeyConstraint("poll_options_pk", ["poll_id", "position"])
          .execute();
        await s
          .createTable("poll_voters")
          .addColumn("poll_id", "bigint", (c) => c.notNull().references("polls.id").onDelete("cascade"))
          .addColumn("user_id", "bigint", notNull)
          .addPrimaryKeyConstraint("poll_voters_pk", ["poll_id", "user_id"])
          .execute();
      },
    },
    "0010_bans": {
      async up(db: Db) {
        // phpBB2's banlist (user, IP with wildcards, e-mail with wildcards), with an optional expiry.
        await withId(db.schema.createTable("bans"), dialect)
          .addColumn("kind", "text", notNull)
          .addColumn("value", "text", notNull)
          .addColumn("reason", "text", empty)
          .addColumn("created_by", "bigint")
          .addColumn("created_at", "bigint", notNull)
          .addColumn("expires_at", "bigint")
          .execute();
        await db.schema.createIndex("bans_kind").on("bans").columns(["kind", "value"]).execute();
      },
    },
    "0011_messages_and_watches": {
      async up(db: Db) {
        // phpBB2's privmsgs (one row per message, each side deletes its own view), topics_watch,
        // and the two notification preferences (user_notify_pm, user_notify).
        await withId(db.schema.createTable("private_messages"), dialect)
          .addColumn("sender_id", "bigint")
          .addColumn("recipient_id", "bigint", notNull)
          .addColumn("subject", "text", notNull)
          .addColumn("source", "text", notNull)
          .addColumn("created_at", "bigint", notNull)
          .addColumn("read_at", "bigint")
          .addColumn("sender_deleted", "integer", zero)
          .addColumn("recipient_deleted", "integer", zero)
          .execute();
        await db.schema
          .createIndex("pm_inbox")
          .on("private_messages")
          .columns(["recipient_id", "recipient_deleted", "created_at"])
          .execute();
        await db.schema
          .createIndex("pm_sent")
          .on("private_messages")
          .columns(["sender_id", "sender_deleted", "created_at"])
          .execute();
        await db.schema
          .createTable("topic_watches")
          .addColumn("user_id", "bigint", notNull)
          .addColumn("topic_id", "bigint", notNull)
          .addColumn("notified", "integer", zero)
          .addPrimaryKeyConstraint("topic_watches_pk", ["user_id", "topic_id"])
          .execute();
        await db.schema
          .createIndex("topic_watches_topic")
          .on("topic_watches")
          .columns(["topic_id", "notified"])
          .execute();
        await db.schema
          .alterTable("users")
          .addColumn("notify_pm", "integer", (c) => c.notNull().defaultTo(1))
          .execute();
        await db.schema
          .alterTable("users")
          .addColumn("auto_watch", "integer", (c) => c.notNull().defaultTo(1))
          .execute();
      },
    },
    "0012_search": {
      async up(db: Db) {
        // The database's own full-text index (M2 slice 6). Text is folded before it gets here
        // (foldForSearch), so both engines index plain ASCII words. Metadata sits next to it for
        // filtering by forum and author without touching posts.
        await db.schema
          .createTable("search_meta")
          .addColumn("post_id", "bigint", (c) => c.primaryKey())
          .addColumn("topic_id", "bigint", notNull)
          .addColumn("node_id", "bigint", notNull)
          .addColumn("author_id", "bigint")
          .addColumn("created_at", "bigint", notNull)
          .execute();
        await db.schema
          .createIndex("search_meta_node")
          .on("search_meta")
          .columns(["node_id", "created_at"])
          .execute();
        if (dialect === "sqlite")
          await sql`create virtual table search_fts using fts5(title, body, content='', contentless_delete=1)`.execute(
            db,
          );
        else {
          await db.schema.alterTable("search_meta").addColumn("document", sql`tsvector`).execute();
          await sql`create index search_meta_document on search_meta using gin (document)`.execute(db);
        }
      },
    },
    "0013_invites": {
      async up(db: Db) {
        // Invite-only registration (M2 slice 7); only the codes' hashes are stored.
        await withId(db.schema.createTable("invites"), dialect)
          .addColumn("code_hash", "text", (c) => c.notNull().unique())
          .addColumn("created_by", "bigint")
          .addColumn("created_at", "bigint", notNull)
          .addColumn("expires_at", "bigint")
          .addColumn("uses_left", "integer", notNull)
          .addColumn("note", "text", empty)
          .execute();
      },
    },
    "0014_platform_services": {
      async up(db: Db) {
        // Platform services v0 (M2b slice 10, PLATFORM-SERVICES.md). JSON is stored as text on
        // both engines; expression indexes on document fields come with the tier-1 manifest.
        await db.schema
          .createTable("user_preferences")
          .addColumn("user_id", "bigint", notNull)
          .addColumn("key", "text", notNull)
          .addColumn("value", "text", notNull)
          .addPrimaryKeyConstraint("user_preferences_pk", ["user_id", "key"])
          .execute();
        // Entity fields: one typed side table per target. Scalars are mirrored into a typed
        // column so filterable/sortable fields can be indexed later without a data migration.
        for (const target of ["user", "forum", "topic", "post"]) {
          await db.schema
            .createTable(`field_values_${target}`)
            .addColumn("entity_id", "bigint", notNull)
            .addColumn("field", "text", notNull)
            .addColumn("v_text", "text")
            .addColumn("v_int", "bigint")
            .addColumn("v_num", dialect === "sqlite" ? "real" : "double precision")
            .addColumn("v_bool", "integer")
            .addColumn("v_json", "text", notNull)
            .addPrimaryKeyConstraint(`field_values_${target}_pk`, ["entity_id", "field"])
            .execute();
        }
        await db.schema
          .createTable("ext_docs")
          .addColumn("collection", "text", notNull)
          .addColumn("id", "text", notNull)
          .addColumn("scope", "bigint")
          .addColumn("author", "bigint")
          .addColumn("created", "bigint", notNull)
          .addColumn("updated", "bigint", notNull)
          .addColumn("state", "text", notNull)
          .addColumn("data", "text", notNull)
          .addPrimaryKeyConstraint("ext_docs_pk", ["collection", "id"])
          .execute();
        await db.schema
          .createIndex("ext_docs_scope")
          .on("ext_docs")
          .columns(["collection", "scope", "id"])
          .execute();
        await db.schema
          .createIndex("ext_docs_author")
          .on("ext_docs")
          .columns(["author", "collection", "created"])
          .execute();
        await db.schema
          .createTable("ext_counters")
          .addColumn("counter", "text", notNull)
          .addColumn("key", "text", notNull)
          .addColumn("period", "text", notNull)
          .addColumn("bucket", "text", notNull)
          .addColumn("value", "bigint", zero)
          .addPrimaryKeyConstraint("ext_counters_pk", ["counter", "key", "period", "bucket"])
          .execute();
      },
    },
    "0015_email_change": {
      async up(db: Db) {
        await db.schema.alterTable("email_tokens").addColumn("target_email", "text").execute();
      },
    },
    "0016_notification_digests": {
      async up(db: Db) {
        // Watched topics waiting for a member's daily digest (M2b slice 12).
        await db.schema
          .createTable("notification_digests")
          .addColumn("user_id", "bigint", notNull)
          .addColumn("topic_id", "bigint", notNull)
          .addColumn("since", "bigint", notNull)
          .addColumn("due_at", "bigint", notNull)
          .addPrimaryKeyConstraint("notification_digests_pk", ["user_id", "topic_id"])
          .execute();
        await db.schema
          .createIndex("notification_digests_due")
          .on("notification_digests")
          .columns(["due_at", "user_id"])
          .execute();
      },
    },
    "0017_meilisearch_sync": {
      async up(db: Db) {
        const schema = db.schema;
        await schema
          .createTable("search_sync")
          .addColumn("id", "integer", (c) => c.primaryKey())
          .addColumn("ready", "integer", zero)
          .addColumn("lease_until", "bigint", zero)
          .execute();
        await schema
          .createTable("search_dirty")
          .addColumn("post_id", "bigint", (c) => c.primaryKey())
          .addColumn("revision", "bigint", (c) => c.notNull().defaultTo(1))
          .execute();

        // Only boards that have started an external rebuild have a search_sync row.
        // Track persisted changes in the same transaction, including imports and erasure.
        const sync = sql`exists (select 1 from search_sync where id = 1)`;
        const bump = sql`on conflict (post_id) do update set revision = search_dirty.revision + 1`;
        const post = (row: "new" | "old") => sql`
          insert into search_dirty (post_id) select ${sql.ref(`${row}.id`)} where ${sync} ${bump}`;
        const topic = (row: "new" | "old") => sql`
          insert into search_dirty (post_id)
          select id from posts where topic_id = ${sql.ref(`${row}.id`)} and ${sync} order by id ${bump}`;
        const postColumns = sql`topic_id, author_id, source, subject, format, visibility, created_at`;
        const topicColumns = sql`node_id, visibility, title, first_post_id`;
        const changed = (columns: string[]) =>
          sql.join(
            columns.map((column) => {
              const old = sql.ref(`old.${column}`);
              const next = sql.ref(`new.${column}`);
              return dialect === "sqlite" ? sql`${old} is not ${next}` : sql`${old} is distinct from ${next}`;
            }),
            sql` or `,
          );
        const topicChanged = changed(["node_id", "visibility", "title", "first_post_id"]);
        if (dialect === "sqlite") {
          await sql`create trigger search_post_insert after insert on posts begin ${post("new")}; end`.execute(
            db,
          );
          await sql`create trigger search_post_update after update of ${postColumns} on posts begin ${post("new")}; end`.execute(
            db,
          );
          await sql`create trigger search_post_delete after delete on posts begin ${post("old")}; end`.execute(
            db,
          );
          await sql`create trigger search_topic_update after update of ${topicColumns} on topics when ${topicChanged} begin ${topic("new")}; end`.execute(
            db,
          );
          await sql`create trigger search_topic_delete after delete on topics begin ${topic("old")}; end`.execute(
            db,
          );
        } else {
          await sql`create function pm_search_dirty_post() returns trigger language plpgsql as $$
            begin
              if TG_OP = 'DELETE' then ${post("old")}; else ${post("new")}; end if;
              return null;
            end $$`.execute(db);
          await sql`create function pm_search_dirty_topic() returns trigger language plpgsql as $$
            begin
              if TG_OP = 'DELETE' then ${topic("old")};
              elsif ${topicChanged} then ${topic("new")};
              end if;
              return null;
            end $$`.execute(db);
          await sql`create trigger search_post_changed after insert or update of ${postColumns} or delete on posts
            for each row execute function pm_search_dirty_post()`.execute(db);
          await sql`create trigger search_topic_changed after update of ${topicColumns} or delete on topics
            for each row execute function pm_search_dirty_topic()`.execute(db);
        }
      },
    },
    "0018_posts_by_topic_author": {
      async up(db: Db) {
        await db.schema
          .createIndex("posts_topic_author_visibility")
          .on("posts")
          .columns(["topic_id", "author_id", "visibility"])
          .execute();
      },
    },
    "0018_search_index_state": {
      async up(db: Db) {
        await db.schema
          .createTable("search_index_state")
          .addColumn("id", "integer", (column) => column.primaryKey())
          .addColumn("applied_version", "text", (column) => column.notNull())
          .addColumn("job_id", "bigint")
          .execute();
        await sql`insert into search_index_state (id, applied_version) values (1, '[]')`.execute(db);
      },
    },
    "0019_rank_title_keys": {
      async up(db: Db) {
        // A default rank's title follows each reader's language (#130); null: the title as typed.
        await db.schema.alterTable("ranks").addColumn("title_key", "text").execute();
      },
    },
    "0020_member_email": {
      async up(db: Db) {
        // Members may e-mail them through the board (phpBB2 user_viewemail, #132); off by default.
        await db.schema
          .alterTable("users")
          .addColumn("allow_email", "integer", (c) => c.notNull().defaultTo(0))
          .execute();
      },
    },
    "0021_profile_fields": {
      // Profile fields defined by the board's admins (#150, ADR 0027). Their values are entity
      // fields (field_values_user). "From" and "Website" become the first two, ready-made, and
      // take over the users.location and users.website columns, which nothing reads any more.
      async up(db: Db) {
        await withId(db.schema.createTable("profile_fields"), dialect)
          .addColumn("key", "text", (c) => c.notNull().unique())
          .addColumn("title", "text", notNull)
          .addColumn("title_key", "text")
          .addColumn("help", "text", empty)
          .addColumn("type", "text", notNull)
          .addColumn("options", "text", (c) => c.notNull().defaultTo("[]"))
          .addColumn("min_value", "bigint")
          .addColumn("max_value", "bigint")
          .addColumn("required", "integer", zero)
          .addColumn("visibility", "text", notNull)
          .addColumn("editable", "text", notNull)
          .addColumn("placements", "text", (c) => c.notNull().defaultTo("[]"))
          .addColumn("position", "integer", zero)
          .execute();
        const ready = [
          ["custom.from", "From", "profile-field-from", "text", 100, '["profile","author","memberlist"]', 1],
          ["custom.website", "Website", "profile-field-website", "link", 200, '["profile"]', 2],
        ] as const;
        for (const [key, title, titleKey, type, max, placements, position] of ready)
          await sql`insert into profile_fields (key, title, title_key, type, max_value, visibility, editable, placements, position)
            values (${key}, ${title}, ${titleKey}, ${type}, ${max}, 'everyone', 'member', ${placements}, ${position})`.execute(
            db,
          );
        // Copy the values. phpBB2 put "http://" in front of a website without one, so this does too.
        for (let after = 0; ; ) {
          const { rows } = await sql<{ id: number; location: string; website: string }>`
            select id, location, website from users where id > ${after} and (location <> '' or website <> '')
            order by id limit 500`.execute(db);
          if (!rows.length) break;
          for (const r of rows) {
            const location = r.location.trim().slice(0, 100);
            let website = r.website.trim();
            if (website && !/^https?:\/\//i.test(website) && /^[^\s"'<>]+$/.test(website))
              website = `http://${website}`;
            const values: [string, string][] = [];
            if (location) values.push(["custom.from", location]);
            if (website && website.length <= 200 && /^https?:\/\/[^\s"'<>]+$/i.test(website))
              values.push(["custom.website", website]);
            for (const [field, value] of values)
              await sql`insert into field_values_user (entity_id, field, v_text, v_json)
                values (${r.id}, ${field}, ${value}, ${JSON.stringify(value)})`.execute(db);
          }
          after = Number(rows.at(-1)!.id);
        }
        // The columns stay (the schema only grows), but empty: personal data isn't kept twice.
        await sql`update users set location = '', website = '' where location <> '' or website <> ''`.execute(
          db,
        );
      },
    },
    "0022_profile_field_sort_indexes": {
      // The member list sorts by profile fields shown in it (#144). A sortable field gets a
      // partial index on its typed column (PLATFORM-SERVICES §5); the repository keeps them from
      // now on, this builds them for fields that already are. The rule is copied, not imported:
      // a migration stays what it was when it shipped.
      async up(db: Db) {
        const rows = await sql<{ id: number; key: string; type: string; placements: string }>`
          select id, key, type, placements from profile_fields`.execute(db);
        for (const f of rows.rows) {
          const column = ["text", "link", "select"].includes(f.type)
            ? "v_text"
            : f.type === "number"
              ? "v_int"
              : null;
          const shown = (JSON.parse(f.placements) as string[]).includes("memberlist");
          if (!column || !shown || !/^custom\.[a-zA-Z][a-zA-Z0-9]{0,63}$/.test(f.key)) continue;
          await sql`create index if not exists ${sql.id(`field_values_user_sort_${Number(f.id)}`)}
            on field_values_user (field, ${sql.id(column)}) where field = ${sql.lit(f.key)}`.execute(db);
        }
      },
    },
    "0023_poll_positions": {
      // An option's position is its permanent id (#137): polls-plus keys its own records by
      // poll and position (ADR 0004), so a removed option's position is never given to a new
      // one. The highest position a poll ever used is kept here.
      async up(db: Db) {
        await db.schema.alterTable("polls").addColumn("last_position", "integer", zero).execute();
        await sql`update polls set last_position = coalesce(
          (select max(position) from poll_options where poll_options.poll_id = polls.id), 0)`.execute(db);
      },
    },
    "0024_post_options": {
      // phpBB2's per-post switches (#140): enable_bbcode, enable_smilies and enable_sig. On for
      // every post there is, which is how they were shown until now.
      async up(db: Db) {
        for (const column of ["bbcode", "smilies", "signature"])
          await db.schema
            .alterTable("posts")
            .addColumn(column, "integer", (c) => c.notNull().defaultTo(1))
            .execute();
      },
    },
    "0025_group_kinds": {
      // A group's kind had no effect until now (#141). From here on anyone may walk into an open
      // group, and so into whatever it gives access to. Imported "open" groups were phpBB2's,
      // where a moderator approves each request: that is "closed" here. An administrator opens
      // a group on purpose, on the groups page.
      async up(db: Db) {
        await sql`update groups set kind = 'closed' where kind = 'open'`.execute(db);
      },
    },
    "0026_whos_online": {
      // Who's online (#142, ADR 0033). A session holds the last page its member opened, so the
      // page goes when the session does. Guests are one row per keyed hash of their address,
      // never the address; present = 0 marks an address whose visitor has signed in. The record
      // is one row that only rises.
      async up(db: Db) {
        await db.schema.alterTable("sessions").addColumn("place", "text", empty).execute();
        await db.schema.alterTable("sessions").addColumn("place_id", "bigint").execute();
        await db.schema.alterTable("sessions").addColumn("place_at", "bigint").execute();
        await db.schema
          .createTable("online_guests")
          .addColumn("id", "text", (c) => c.primaryKey())
          .addColumn("seen_at", "bigint", notNull)
          .addColumn("present", "integer", notNull)
          .execute();
        await db.schema.createIndex("online_guests_seen").on("online_guests").column("seen_at").execute();
        await db.schema
          .createTable("online_record")
          .addColumn("id", "integer", (c) => c.primaryKey())
          .addColumn("total", "integer", notNull)
          .addColumn("at", "bigint", notNull)
          .execute();
      },
    },
    "0027_minimum_age": {
      // Which minimum age the member confirmed at registration, and when (ADR 0027, #192). Null
      // for everyone already here: they were never asked.
      async up(db: Db) {
        await db.schema.alterTable("users").addColumn("confirmed_age", "integer").execute();
        await db.schema.alterTable("users").addColumn("age_confirmed_at", "bigint").execute();
      },
    },
    "0028_search_shortcuts": {
      // phpBB2's search shortcuts (#143): when each member's previous visit ended, and indexes
      // for one member's posts by date and for topics without a reply.
      async up(db: Db) {
        await db.schema.alterTable("users").addColumn("last_visit_at", "bigint").execute();
        await db.schema
          .createIndex("posts_author_time")
          .on("posts")
          .columns(["author_id", "created_at"])
          .execute();
        await db.schema.dropIndex("posts_author").execute();
        // The repository repeats this condition word for word, or SQLite wouldn't use the index.
        await sql`create index topics_unanswered on topics (last_post_at, id)
          where reply_count = 0 and moved_to_topic_id is null and visibility = 'core:public'`.execute(db);
      },
    },
    "0029_forum_pruning": {
      // Each forum's automatic pruning (#145). No row means off, so nothing is pruned on a board
      // that updates. A table and not a setting: the scheduler claims one forum's run by moving
      // its date on, which takes a conditional update of one row.
      async up(db: Db) {
        await db.schema
          .createTable("forum_pruning")
          .addColumn("node_id", "bigint", (c) => c.primaryKey().references("nodes.id").onDelete("cascade"))
          .addColumn("enabled", "integer", zero)
          .addColumn("days", "integer", notNull)
          .addColumn("every_days", "integer", notNull)
          .addColumn("next_run_at", "bigint")
          .execute();
      },
    },
    "0030_conversations": {
      // Private messages become conversations (#149, ADR 0035). Tables and columns are only added
      // and the old columns keep their meaning, so the previous release still runs. The grouping
      // happens in a table of its own first: altering private_messages locks it on Postgres, and
      // the previous release reads it for every page it serves.
      async up(db: Db) {
        const pg = dialect === "pg";
        await withId(db.schema.createTable("conversations"), dialect)
          .addColumn("subject", "text", notNull)
          .addColumn("starter_id", "bigint")
          .addColumn("other_id", "bigint", notNull)
          .addColumn("board", "integer", zero)
          .execute();
        await db.schema
          .createTable("conversation_sides")
          .addColumn("conversation_id", "bigint", (c) =>
            c.notNull().references("conversations.id").onDelete("cascade"),
          )
          .addColumn("user_id", "bigint", notNull)
          .addColumn("archived", "integer", zero)
          .addColumn("last_message_id", "bigint", notNull)
          .addColumn("last_at", "bigint", notNull)
          .addPrimaryKeyConstraint("conversation_sides_pk", ["conversation_id", "user_id"])
          .execute();

        await sql`create table pm_grouping as select id, sender_id, recipient_id, created_at,
          coalesce(${sql.raw(pg ? "least" : "min")}(sender_id, recipient_id), 0) as lo,
          case when sender_id is null then recipient_id
            else ${sql.raw(pg ? "greatest" : "max")}(sender_id, recipient_id) end as hi,
          0 as conversation_id from private_messages`.execute(db);
        // Postgres's least() skips nulls: a missing sender is 0, so that it is a pair of its own.
        await sql`update pm_grouping set lo = 0 where sender_id is null`.execute(db);
        await sql`create unique index pm_grouping_id on pm_grouping (id)`.execute(db);
        await sql`create index pm_grouping_pair on pm_grouping (lo, hi, created_at, id)`.execute(db);

        // The rule of planConversations (core), copied as it was when this shipped.
        const isReply = (subject: string) => /^re:/i.test(subject.trim());
        const key = (subject: string) =>
          subject
            .trim()
            .replace(/^(re:\s*)+/i, "")
            .trim()
            .toLowerCase();
        type Heading = {
          id: number;
          sender_id: number | null;
          recipient_id: number;
          subject: string;
          created_at: number;
          lo: number;
          hi: number;
        };
        let conversation = 0;
        let pair = "";
        let bySubject = new Map<string, number>();
        let byCopy = new Map<string, number>();
        for (let after = [-1, -1, -1, -1]; ; ) {
          const { rows } = await sql<Heading>`
            select g.id, g.sender_id, g.recipient_id, m.subject, g.created_at, g.lo, g.hi
            from pm_grouping g join private_messages m on m.id = g.id
            where (g.lo, g.hi, g.created_at, g.id) > (${sql.join(after)})
            order by g.lo, g.hi, g.created_at, g.id limit 500`.execute(db);
          if (!rows.length) break;
          const started: { id: number; m: Heading }[] = [];
          const found: [message: number, conversation: number][] = [];
          for (const m of rows) {
            if (pair !== `${m.lo} ${m.hi}`) {
              pair = `${m.lo} ${m.hi}`;
              bySubject = new Map();
              byCopy = new Map();
            }
            const copy = JSON.stringify([m.sender_id, m.created_at, m.subject]);
            let id =
              byCopy.get(copy) ??
              (isReply(m.subject) && m.sender_id !== null ? bySubject.get(key(m.subject)) : undefined);
            if (id === undefined) {
              id = ++conversation;
              started.push({ id, m });
              bySubject.set(key(m.subject), id);
            }
            byCopy.set(copy, id);
            found.push([m.id, id]);
          }
          if (started.length)
            await sql`insert into conversations (id, subject, starter_id, other_id, board) values ${sql.join(
              started.map(({ id, m }) => sql`(${id}, ${m.subject}, ${m.sender_id}, ${m.recipient_id}, 0)`),
            )}`.execute(db);
          await sql`update pm_grouping set conversation_id = case id ${sql.join(
            found.map(([m, id]) => sql`when ${sql.lit(m)} then ${sql.lit(id)}`),
            sql` `,
          )} end where id in (${sql.join(found.map(([m]) => sql.lit(m)))})`.execute(db);
          const last = rows.at(-1)!;
          after = [last.lo, last.hi, last.created_at, last.id];
        }

        await db.schema.alterTable("private_messages").addColumn("conversation_id", "bigint").execute();
        await db.schema.alterTable("private_messages").addColumn("edited_at", "bigint").execute();
        await sql`update private_messages set conversation_id = pm_grouping.conversation_id
          from pm_grouping where pm_grouping.id = private_messages.id`.execute(db);
        await sql`drop table pm_grouping`.execute(db);
        // Deleted unread: nobody will open it, so its author mustn't be able to change it.
        await sql`update private_messages set read_at = created_at
          where recipient_deleted = 1 and read_at is null`.execute(db);
        await sql`insert into conversation_sides (conversation_id, user_id, archived, last_message_id, last_at)
          select conversation_id, user_id, 0, id, created_at from (
            select v.*, row_number() over (
              partition by conversation_id, user_id order by created_at desc, id desc) as n
            from (
              select conversation_id, recipient_id as user_id, id, created_at from private_messages
                where recipient_deleted = 0 and conversation_id is not null
              union all
              select conversation_id, sender_id as user_id, id, created_at from private_messages
                where sender_deleted = 0 and sender_id is not null and conversation_id is not null
            ) v
          ) newest where n = 1`.execute(db);
        // The previous release deleted something while this ran.
        await sql`delete from conversations where not exists (
          select 1 from conversation_sides s where s.conversation_id = conversations.id)`.execute(db);

        await db.schema
          .createIndex("conversation_sides_list")
          .on("conversation_sides")
          .columns(["user_id", "archived", "last_at", "conversation_id"])
          .execute();
        await db.schema
          .createIndex("conversations_pair")
          .on("conversations")
          .columns(["starter_id", "other_id"])
          .execute();
        await db.schema
          .createIndex("pm_conversation")
          .on("private_messages")
          .columns(["conversation_id", "created_at", "id"])
          .execute();
        // The repository repeats these conditions word for word, or SQLite wouldn't use the indexes.
        await sql`create index pm_unread on private_messages (recipient_id, conversation_id)
          where read_at is null and recipient_deleted = 0`.execute(db);
        await sql`create index pm_ungrouped on private_messages (recipient_id, sender_id)
          where conversation_id is null`.execute(db);
        if (pg)
          await sql`select setval(pg_get_serial_sequence('conversations', 'id'),
            coalesce((select max(id) from conversations), 0) + 1, false)`.execute(db);
      },
    },
  };
}
