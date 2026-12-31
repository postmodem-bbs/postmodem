// SPDX-License-Identifier: AGPL-3.0-or-later
// Imports the generated Przemo fixture (tools/fixtures) and checks the result against the
// fixture's manifest: every planted quirk must be found, nothing invented. Needs the fixture
// database: PM_TEST_MYSQL_URL=mysql://przemo:przemo@127.0.0.1:3306/przemo (CI runs one) and
// PM_TEST_FIXTURE_MANIFEST pointing at its manifest.json.
import { readFileSync } from "node:fs";
import {
  authenticate,
  coreRegistry,
  evaluate,
  GUEST,
  loadSnapshot,
  previewPrune,
  type Repositories,
  scheduleDuePruning,
  startSession,
  viewerFor,
} from "@postmodem/core";
import { type Database, transactionPreferenceStore } from "@postmodem/db";
import { openTestDatabase, testEngines } from "@postmodem/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { anonymise, type ImportReport, importLoginSecuritySettings, importPrzemo } from "./przemo.ts";
import { type LegacySource, openMysqlSource } from "./source.ts";

const URL = process.env.PM_TEST_MYSQL_URL;
const MANIFEST = process.env.PM_TEST_FIXTURE_MANIFEST;

describe.each(testEngines())("Przemo trash destinations (%s)", (engine) => {
  it("imports only valid forum destinations and rolls back a dry run", async () => {
    const db = await openTestDatabase(engine);
    try {
      await db.migrate();
      const forums = [
        { forum_id: 1, forum_name: "Source", cat_id: 1, forum_trash: 0 },
        { forum_id: 2, forum_name: "Destination", cat_id: 1, forum_trash: 1 },
        { forum_id: 3, forum_name: "Invalid destination", cat_id: 1, forum_trash: 100 },
      ];
      const empty = async () => [];
      const source: LegacySource = {
        prefix: "phpbb_",
        tables: async () => ["phpbb_categories", "phpbb_forums"],
        columns: async (table) => (table === "forums" ? Object.keys(forums[0]!) : []),
        all: async (table) =>
          table === "forums" ? forums : table === "categories" ? [{ cat_id: 1, cat_title: "Test" }] : [],
        batch: empty,
        query: empty,
        close: async () => {},
      };
      const r = db.repos;
      const field = () => r.fields.load("forum", [1, 2, 3], ["trash-bin.destination"]);
      expect((await importPrzemo(r, source, { dryRun: true })).counts["trash-bin"]?.imported).toBe(1);
      expect(await field()).toEqual(new Map());
      const result = await importPrzemo(r, source);
      expect(result.counts["trash-bin"]).toEqual({ read: 2, imported: 1, skipped: 1 });
      expect(result.notImported.columns.forums ?? []).not.toContain("forum_trash");
      expect(await field()).toEqual(
        new Map([
          [1, { "trash-bin.destination": 2 }],
          [3, { "trash-bin.destination": 2 }],
        ]),
      );
      expect((await importPrzemo(r, source)).resumed).toBe(true);
      expect(await field()).toEqual(
        new Map([
          [1, { "trash-bin.destination": 2 }],
          [3, { "trash-bin.destination": 2 }],
        ]),
      );
    } finally {
      await db.close();
    }
  });
});

describe.each(testEngines())("phpBB2's forum pruning (%s)", (engine) => {
  const forums = [1, 2, 3, 4, 5].map((id) => ({
    forum_id: id,
    forum_name: `F${id}`,
    cat_id: 1,
    prune_enable: id === 2 ? 0 : 1,
    prune_next: 1_100_000_000,
  }));
  const rows = [
    { prune_id: 1, forum_id: 1, prune_days: 30, prune_freq: 7 },
    { prune_id: 2, forum_id: 2, prune_days: "90", prune_freq: 1 },
    { prune_id: 3, forum_id: 3, prune_days: 30, prune_freq: 0 },
    { prune_id: 4, forum_id: 4, prune_days: 65_000, prune_freq: 7 },
    { prune_id: 5, forum_id: 1, prune_days: 1, prune_freq: 1 },
    { prune_id: 6, forum_id: 99, prune_days: 30, prune_freq: 7 },
  ];
  const source = (opts: { table?: boolean; board?: string } = {}): LegacySource => {
    const { table = true, board = "1" } = opts;
    return {
      prefix: "phpbb_",
      tables: async () => [
        "phpbb_categories",
        "phpbb_forums",
        "phpbb_config",
        ...(table ? ["phpbb_forum_prune"] : []),
      ],
      columns: async (name) =>
        name === "forums" ? Object.keys(forums[0]!) : name === "forum_prune" ? Object.keys(rows[0]!) : [],
      all: async (name) => {
        if (name === "forums") return forums;
        if (name === "categories") return [{ cat_id: 1, cat_title: "C" }];
        if (name === "config") return [{ config_name: "prune_enable", config_value: board }];
        // Reading a table that isn't there fails, as MySQL would.
        if (name === "forum_prune") return table ? rows : Promise.reject(new Error("no such table"));
        return [];
      },
      batch: async () => [],
      query: async () => [],
      close: async () => {},
    };
  };

  it("brings the numbers, switched off, and reports where it was on", async () => {
    const db = await openTestDatabase(engine);
    try {
      await db.migrate();
      const r = db.repos;
      const off = { enabled: false, nextRunAt: null };
      const rules = [
        { nodeId: 1, days: 30, everyDays: 7, ...off },
        { nodeId: 2, days: 90, everyDays: 1, ...off },
      ];
      const dry = await importPrzemo(r, source(), { dryRun: true });
      expect(dry.counts.pruning).toEqual({ read: 6, imported: 2, skipped: 4 });
      expect(await r.pruning.all()).toEqual([]);

      const report = await importPrzemo(r, source());
      expect(report.counts.pruning).toEqual({ read: 6, imported: 2, skipped: 4 });
      expect(await r.pruning.all()).toEqual(rules);
      expect(report.issues["pruning-switched-off"]).toEqual({
        count: 1,
        examples: [{ table: "forums", id: 1, note: "30 days, every 7" }],
      });
      expect(report.issues["invalid-pruning"]?.examples.map((e) => e.id)).toEqual([3, 4, 5, 6]);
      expect(report.notImported.config).not.toContain("prune_enable");
      expect(report.notImported.tables).not.toContain("phpbb_forum_prune");
      expect(report.notImported.columns.phpbb_forums).toEqual(["prune_next"]);
      // However long ago the old board meant to run: the first start prunes nothing.
      expect(await r.pruning.due(Number.MAX_SAFE_INTEGER)).toEqual([]);
      expect(await scheduleDuePruning(r)).toBe(0);

      // Resuming doesn't undo what an administrator changed since.
      await r.pruning.save({ ...rules[0]!, days: 60 });
      expect((await importPrzemo(r, source())).counts.pruning).toBeUndefined();
      expect((await r.pruning.get(1))?.days).toBe(60);
    } finally {
      await db.close();
    }
  });

  it("says when it was off for the whole board, and manages without the table", async () => {
    for (const [opts, note] of [
      [{ board: "0" }, "30 days, every 7; it was off board-wide"],
      [{ table: false }, undefined],
    ] as const) {
      const db = await openTestDatabase(engine);
      try {
        await db.migrate();
        const report = await importPrzemo(db.repos, source(opts));
        expect(report.issues["pruning-switched-off"]?.examples[0]?.note).toBe(note);
        expect((await db.repos.pruning.all()).length).toBe(note ? 2 : 0);
      } finally {
        await db.close();
      }
    }
  });
});

it("imports Przemo hide tags using the post's own BBCode UID", async () => {
  const db = await openTestDatabase("sqlite");
  try {
    await db.migrate();
    const source: LegacySource = {
      prefix: "phpbb_",
      tables: async () => [
        "phpbb_categories",
        "phpbb_forums",
        "phpbb_topics",
        "phpbb_posts",
        "phpbb_posts_text",
      ],
      columns: async () => [],
      all: async (table) => {
        if (table === "forums") return [{ forum_id: 1, forum_name: "Source", cat_id: 1 }];
        if (table === "categories") return [{ cat_id: 1, cat_title: "Legacy" }];
        return [];
      },
      batch: async (table, _key, after) => {
        if (after) return [];
        if (table === "topics") return [{ topic_id: 1, forum_id: 1, topic_title: "Imported" }];
        if (table === "posts") return [{ post_id: 1, topic_id: 1, enable_bbcode: 1 }];
        return [];
      },
      query: async (sql) =>
        sql.includes("{p}posts_text")
          ? [
              {
                post_id: 1,
                bbcode_uid: "abc123",
                post_text:
                  "public [hide:abc123]hidden &amp; sound[/hide:abc123] [hide:def123]literal[/hide:def123]",
              },
            ]
          : [],
      close: async () => {},
    };
    const report = await importPrzemo(db.repos, source);
    expect(report.counts["hide-until-reply"]).toEqual({ read: 1, imported: 1, skipped: 0 });
    expect((await db.repos.posts.get(1))?.source).toBe(
      "public [hide]hidden & sound[/hide] [hide:def123]literal[/hide:def123]",
    );
  } finally {
    await db.close();
  }
});

it("imports private messages as conversations, also after an interruption (ADR 0035)", async () => {
  const db = await openTestDatabase("sqlite");
  try {
    await db.migrate();
    const m = (id: number, type: number, from: number, to: number, subject: string, at: number) => ({
      privmsgs_id: id,
      privmsgs_type: type,
      privmsgs_subject: subject,
      privmsgs_from_userid: from,
      privmsgs_to_userid: to,
      privmsgs_date: at,
    });
    const messages = [
      m(1, 0, 2, 3, "Zlot", 100), // read by 3 …
      m(2, 2, 2, 3, "Zlot", 100), // … and 2's sent copy
      m(3, 1, 3, 2, "Re: Zlot", 200), // not seen yet
      m(4, 3, 2, 3, "Saved", 300), // saved by the recipient
      m(5, 4, 2, 3, "Saved", 300), // and by the sender
      m(6, 5, 3, 2, "Re: Changed subject", 400), // no such conversation
      m(7, 0, 99, 3, "From nobody", 500),
      m(8, 0, 2, 99, "To nobody", 600),
      m(9, 0, 2, 3, "Zlot", 700), // the same subject, not a reply
      m(10, 3, 2, 3, "Re: Zlot", 800), // saved, but its conversation has more
    ];
    const users = [2, 3].map((id) => ({
      user_id: id,
      username: `user${id}`,
      user_active: 1,
      user_regdate: 1,
    }));
    let fail = true;
    const source: LegacySource = {
      prefix: "phpbb_",
      tables: async () => ["users", "privmsgs", "privmsgs_text", "attachments"].map((t) => `phpbb_${t}`),
      columns: async (t) => (t === "attachments" ? ["attach_id", "privmsgs_id"] : []),
      all: async () => [],
      batch: async (table, key, after, limit) =>
        (table === "users" ? users : table === "privmsgs" ? messages : [])
          .filter((r) => Number((r as Record<string, unknown>)[key]) > after)
          .slice(0, limit),
      query: async (sql, params = []) => {
        if (sql.includes("privmsgs_type IN")) {
          if (fail) throw new Error("connection lost");
          return messages.filter((x) => params.includes(x.privmsgs_type));
        }
        if (sql.includes("{p}attachments")) return [{ n: 2 }];
        if (sql.includes("{p}privmsgs_text"))
          return (params as number[]).map((id) => ({ privmsgs_text_id: id, privmsgs_text: `text ${id}` }));
        return [];
      },
      close: async () => {},
    };
    const r = db.repos;
    await expect(importPrzemo(r, source, { batchSize: 4 })).rejects.toThrow("connection lost");
    fail = false;
    const report = await importPrzemo(r, source, { batchSize: 4 });
    expect(report.resumed).toBe(true);
    expect(report.counts.conversations).toMatchObject({ imported: 5 });
    expect(report.issues["unmatched-reply"]?.count).toBe(1);
    expect(report.issues["message-attachment"]?.count).toBe(2);
    const ids = async (user: number, archived: boolean) =>
      (await r.messages.list(user, archived, { page: 1, perPage: 50 })).items.map((c) => c.last?.id);
    // 3 has saved all they have of "Saved"; of the second "Zlot" only the reply.
    expect(await ids(3, false)).toEqual([10, 7, 6, 3]);
    expect(await ids(3, true)).toEqual([4]);
    expect(await ids(2, false)).toEqual([6, 3]);
    expect(await ids(2, true)).toEqual([5]);
    const zlot = (await r.messages.get(1, 3))!.conversationId;
    expect((await r.messages.get(2, 2))!.conversationId).toBe(zlot);
    expect((await r.messages.get(3, 2))!.conversationId).toBe(zlot);
    // Each sees their own copy only, and the unread one can still be changed.
    expect(await r.messages.get(2, 3)).toBeUndefined();
    expect(await r.messages.get(1, 2)).toBeUndefined();
    expect(await r.messages.edit(3, 3, { source: "x", editedAt: 1 })).toBe(true);
    expect(await r.messages.edit(2, 2, { source: "x", editedAt: 1 })).toBe(false);
    expect(await r.messages.conversation((await r.messages.get(7, 3))!.conversationId!, 3)).toMatchObject({
      starterId: null,
      board: false,
    });
    expect(await r.messages.get(8, 2)).toBeUndefined();
  } finally {
    await db.close();
  }
});

it("brings the online record, not on a dry run, and never lowers one (#142)", async () => {
  const db = await openTestDatabase("sqlite");
  try {
    await db.migrate();
    const board = (users: string, date: string): LegacySource => ({
      prefix: "phpbb_",
      tables: async () => ["phpbb_config"],
      columns: async () => [],
      all: async (table) =>
        table === "config"
          ? [
              { config_name: "record_online_users", config_value: users },
              { config_name: "record_online_date", config_value: date },
              { config_name: "board_email", config_value: "x" },
            ]
          : [],
      batch: async () => [],
      query: async () => [],
      close: async () => {},
    });
    const record = async () => (await db.repos.online.summary(0, 1)).record;
    const bad = await importPrzemo(db.repos, board("many", "-1"));
    expect(bad.notImported.config).toEqual(["board_email"]);
    expect(await record()).toBeNull();
    await importPrzemo(db.repos, board("214", "1142085600"), { dryRun: true });
    expect(await record()).toBeNull();
    const report = await importPrzemo(db.repos, board("214", "1142085600"));
    expect(report.notImported.config).toEqual(["board_email"]);
    expect(await record()).toEqual({ total: 214, at: 1_142_085_600_000 });
    await importPrzemo(db.repos, board("100", "1142085601"));
    expect(await record()).toEqual({ total: 214, at: 1_142_085_600_000 });
  } finally {
    await db.close();
  }
});

it("carries the per-post switches over (#140)", async () => {
  const db = await openTestDatabase("sqlite");
  try {
    await db.migrate();
    const posts = [
      { post_id: 1, topic_id: 1, enable_bbcode: 0, enable_smilies: 1, enable_sig: 1 },
      { post_id: 2, topic_id: 1, enable_bbcode: 1, enable_smilies: "0", enable_sig: 0 },
      // An old dump without the columns.
      { post_id: 3, topic_id: 1 },
    ];
    const source: LegacySource = {
      prefix: "phpbb_",
      tables: async () => [
        "phpbb_categories",
        "phpbb_forums",
        "phpbb_topics",
        "phpbb_posts",
        "phpbb_posts_text",
      ],
      columns: async () => [],
      all: async (table) => {
        if (table === "forums") return [{ forum_id: 1, forum_name: "Source", cat_id: 1 }];
        if (table === "categories") return [{ cat_id: 1, cat_title: "Legacy" }];
        return [];
      },
      batch: async (table, _key, after) => {
        if (after) return [];
        if (table === "topics") return [{ topic_id: 1, forum_id: 1, topic_title: "Imported" }];
        return table === "posts" ? posts : [];
      },
      query: async (sql) =>
        sql.includes("{p}posts_text")
          ? posts.map((p) => ({ post_id: p.post_id, bbcode_uid: "", post_text: "[hide]x[/hide]" }))
          : [],
      close: async () => {},
    };
    const report = await importPrzemo(db.repos, source);
    const got = await db.repos.posts.getMany([1, 2, 3]);
    const on = { bbcode: true, smilies: true, signature: true };
    expect(got.get(1)).toMatchObject({ ...on, bbcode: false });
    expect(got.get(2)).toMatchObject({ ...on, smilies: false, signature: false });
    expect(got.get(3)).toMatchObject(on);
    // With BBCode off, [hide] never hid anything.
    expect(report.counts["hide-until-reply"]?.imported).toBe(2);
  } finally {
    await db.close();
  }
});

it("imports phpBB2's word censor as a board setting (#138)", async () => {
  const db = await openTestDatabase("sqlite");
  try {
    await db.migrate();
    const words = [
      { word_id: 1, word: "spam*", replacement: "ham" },
      { word_id: 2, word: "SPAM*", replacement: "eggs" },
      { word_id: 3, word: "*", replacement: "x" },
    ];
    const source: LegacySource = {
      prefix: "phpbb_",
      tables: async () => ["phpbb_words"],
      columns: async (table) => (table === "words" ? Object.keys(words[0]!) : []),
      all: async (table) => (table === "words" ? words : []),
      batch: async () => [],
      query: async () => [],
      close: async () => {},
    };
    const report = await importPrzemo(db.repos, source);
    expect(report.settings.censorWords).toEqual([{ word: "spam*", replacement: "ham" }]);
    expect(report.counts.words).toEqual({ read: 3, imported: 1, skipped: 2 });
    expect(report.issues["unusable-censor-word"]?.examples.map((e) => e.id)).toEqual([2, 3]);
    expect(report.notImported.tables).not.toContain("phpbb_words");
    // The anonymised bundle says how many words there were, not which.
    expect(JSON.stringify(anonymise(report))).not.toContain("spam");
  } finally {
    await db.close();
  }
});

interface Manifest {
  counts: Record<string, number>;
  accounts: { userId: number; username: string; password: string; level: string }[];
  forums: { id: number; access: "public" | "registered" | "private" | "moderators" }[];
  quirks: { kind: string; table: string; id: number }[];
}

describe.skipIf(!URL || !MANIFEST).each(testEngines())("Przemo fixture import (%s)", (engine) => {
  let db: Database;
  let r: Repositories;
  let report: ImportReport;
  const manifest = MANIFEST ? (JSON.parse(readFileSync(MANIFEST, "utf8")) as Manifest) : undefined!;
  const planted = (kind: string) =>
    manifest.quirks
      .filter((q) => q.kind === kind)
      .map((q) => q.id)
      .sort((a, b) => a - b);

  beforeAll(async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    r = db.repos;
    const source = await openMysqlSource(URL!);
    try {
      report = await importPrzemo(r, source, { batchSize: 250 });
    } finally {
      await source.close();
    }
  }, 120_000);
  afterAll(() => db?.close());

  it("imports every user, topic and post, skipping only the orphan", async () => {
    // Przemo's install data adds the Admin account and a handful of topics and posts.
    expect(report.counts.users?.imported).toBe(manifest.counts.users! + 1);
    expect(report.counts.posts?.skipped).toBe(1);
    expect(report.counts.posts!.imported + report.counts.posts!.skipped).toBe(report.counts.posts!.read);
    expect(report.counts.topics?.skipped ?? 0).toBe(0);
  });

  it("finds exactly the planted quirks", () => {
    const found = (kind: string) => report.issues[kind as keyof typeof report.issues]?.count ?? 0;
    expect(found("dangling-poster")).toBe(planted("dangling-poster").length);
    expect(found("guest-poster")).toBe(planted("anonymous-poster").length);
    expect(found("orphan-post")).toBe(planted("orphan-post").length);
    expect(found("moved-shadow-topic")).toBe(planted("moved-shadow-topic").length);
    expect(found("stale-counters")).toBe(planted("stale-counters").length);
    expect(found("charset-repaired")).toBe(
      planted("cp1250-in-latin2").length + planted("utf8-in-latin2").length,
    );
  });

  it("closes phpBB2's open groups, where a moderator let people in (#141)", async () => {
    const kind = async (name: string) => (await r.groups.byName(name))?.kind;
    expect(await kind("Klub Retro")).toBe("closed");
    expect(await kind("Moderatorzy")).toBe("closed");
    expect(await kind("Ukryta ekipa")).toBe("hidden");
  });

  it("repairs Windows-1250 and UTF-8 text and undoes phpBB2's escaping", async () => {
    const pangram = "Zażółć gęślą jaźń. Pchnąć w tę łódź jeża lub ośm skrzyń fig.";
    const ids = [...planted("cp1250-in-latin2"), ...planted("utf8-in-latin2")];
    const posts = await r.posts.getMany(ids);
    for (const id of ids) expect(posts.get(id)?.source.startsWith(pangram), `post ${id}`).toBe(true);
    for (const id of planted("html-entities")) {
      const p = await r.posts.get(id);
      expect(p?.source, `post ${id}`).toContain('Cena: 100 € "okazja" „cudzysłów” & <b>nie HTML</b>');
    }
    expect((await r.users.byUsername("Łukasz Żółć"))?.username).toBe("Łukasz Żółć");
  });

  it("keeps ids, so phpBB2 links still point at the same things", async () => {
    const [orphan] = planted("orphan-post");
    expect(await r.posts.get(orphan!)).toBeUndefined();
    const [shadow] = planted("moved-shadow-topic");
    expect((await r.topics.get(shadow!))?.movedToTopicId).toBeGreaterThan(0);
    for (const f of manifest.forums) expect((await r.nodes.get(f.id))?.kind, `forum ${f.id}`).toBe("forum");
  });

  it("imports polls with their options and lists the image files to copy", async () => {
    // Przemo's install data ships one poll, on topic 5.
    const poll = await r.polls.forTopic(5);
    expect(poll).toMatchObject({
      id: 1,
      question: "Czy podoba Ci się to Forum?",
      endsAt: null,
      hideResults: false,
    });
    expect(poll?.options.map((o) => o.text)).toEqual(["Tak", "Nie"]);
    expect(report.counts.polls).toEqual({ read: 1, imported: 1, skipped: 0 });
    expect(report.files).toContainEqual({
      from: "images/smiles/icon_smile.gif",
      to: "smilies/icon_smile.gif",
    });
    expect(report.notImported.byOrigin?.unknown).toEqual({ tables: [], columns: {} });
    // Przemo's feature switches survive anonymisation: values only "0"/"1".
    expect(Object.keys(report.featureSwitches).length).toBeGreaterThan(20);
    expect(Object.values(report.featureSwitches).every((v) => v === "0" || v === "1")).toBe(true);
    expect(anonymise(report).featureSwitches).toEqual(report.featureSwitches);
  });

  it("signs legacy users in with their old passwords and upgrades the hash", async () => {
    for (const a of manifest.accounts.slice(0, 3)) {
      const result = await authenticate(r, a.username, a.password);
      expect(result.ok, a.username).toBe(true);
      expect((await r.credentials.get(a.userId))?.scheme).toBe("argon2id");
    }
  });

  it("carries phpBB2's forum access over", async () => {
    const snapshot = await loadSnapshot(r);
    const registry = coreRegistry();
    const member = manifest.accounts.find((a) => a.level === "user")!;
    const admin = manifest.accounts.find((a) => a.level === "admin")!;
    const memberViewer = await viewerFor(r, member.userId);
    const adminViewer = await viewerFor(r, admin.userId);
    for (const f of manifest.forums) {
      const node = (await r.nodes.get(f.id))!;
      const can = (v: Parameters<typeof evaluate>[2], cap: string) =>
        evaluate(registry, snapshot, v, cap, node.id, node.path).allowed;
      const expected = {
        public: { guest: true, member: true },
        registered: { guest: false, member: true },
        private: { guest: false, member: false },
        moderators: { guest: false, member: false },
      }[f.access];
      expect(can(GUEST, "node.read"), `guest reads forum ${f.id} (${f.access})`).toBe(expected.guest);
      expect(can(memberViewer, "node.read"), `member reads forum ${f.id} (${f.access})`).toBe(
        expected.member,
      );
      expect(can(adminViewer, "node.read"), `admin reads forum ${f.id}`).toBe(true);
    }
  });

  it("leaves every old topic for pruning by hand to list (#145)", async () => {
    // A list leaves out what changed after it was made; importing comes before any list.
    await new Promise((done) => setTimeout(done, 5));
    const days = 1;
    const before = Date.now() - days * 86_400_000;
    let listed = 0;
    for (const { id: nodeId } of manifest.forums) {
      const page = { page: 1, perPage: 1 };
      const { total } = await previewPrune(r, { nodeId, days, before, page });
      expect(total).toBe((await r.topics.prunable({ nodeId, before }, page)).total);
      listed += total;
    }
    expect(listed).toBeGreaterThan(0);
  });

  it("is resumable: running again imports nothing twice", async () => {
    const source = await openMysqlSource(URL!);
    try {
      const again = await importPrzemo(r, source, { batchSize: 250 });
      expect(again.resumed).toBe(true);
      expect(again.counts.posts).toBeUndefined();
      expect(again.counts.users).toBeUndefined();
    } finally {
      await source.close();
    }
  });
});

it("maps supported legacy login settings and keeps the core password floor", () => {
  const config = new Map([
    ["max_login_error", "8"],
    ["block_time", "40"],
    ["min_password_len", "3"],
    ["force_complex_password", "1"],
    ["password_not_login", "0"],
  ]);
  expect(importLoginSecuritySettings(config)).toEqual({
    settings: { maxFailures: 8, blockMinutes: 40, minPasswordLength: 10, requireLettersAndNumbers: true },
    used: new Set(config.keys()),
  });
  expect(importLoginSecuritySettings(new Map([["block_time", "unknown"]]))).toEqual({
    settings: undefined,
    used: new Set(),
  });
});

it("imports members' preferences into the preferences store (#134)", async () => {
  const db = await openTestDatabase("sqlite");
  try {
    await db.migrate();
    const empty = async () => [];
    const source: LegacySource = {
      prefix: "phpbb_",
      tables: async () => ["phpbb_users"],
      columns: empty,
      all: empty,
      batch: async (table, _key, after) =>
        table === "users" && after < 0
          ? [
              { user_id: 5, username: "hidden", user_active: 1, user_allow_viewonline: 0, user_attachsig: 0 },
              {
                user_id: 6,
                username: "visible",
                user_active: 1,
                user_allow_viewonline: 1,
                user_attachsig: 1,
              },
            ]
          : [],
      query: empty,
      close: async () => {},
    };
    // In the import's own transaction, as the CLI does.
    await importPrzemo(db.repos, source, { preferences: transactionPreferenceStore });
    expect(await db.platform.preferences.load(5)).toEqual({
      "core.hideOnline": true,
      "core.attachSignature": false,
    });
    expect(await db.platform.preferences.load(6)).toEqual({});
  } finally {
    await db.close();
  }
});

it("imports accounts an admin switched off as inactive, not banned (#136)", async () => {
  const db = await openTestDatabase("sqlite");
  try {
    await db.migrate();
    const empty = async () => [];
    const source: LegacySource = {
      prefix: "phpbb_",
      tables: async () => ["phpbb_users"],
      columns: empty,
      all: empty,
      batch: async (table, _key, after) =>
        table === "users" && after < 0
          ? [
              { user_id: 5, username: "on", user_active: 1 },
              { user_id: 6, username: "waiting", user_active: 0, user_actkey: "abc123" },
              { user_id: 7, username: "off", user_active: 0, user_actkey: "" },
            ]
          : [],
      query: empty,
      close: async () => {},
    };
    await importPrzemo(db.repos, source);
    const status = async (id: number) => (await db.repos.users.get(id))?.status;
    expect([await status(5), await status(6), await status(7)]).toEqual(["active", "pending", "inactive"]);
  } finally {
    await db.close();
  }
});

it("imports recent Przemo IPs for known accounts and resumes without duplicate records", async () => {
  const db = await openTestDatabase("sqlite");
  try {
    await db.migrate();
    const now = 1_700_000_000_000;
    const seconds = now / 1000;
    const empty = async () => [];
    const source = {
      prefix: "phpbb_",
      tables: async () => ["phpbb_users", "phpbb_logs"],
      columns: async (table: string) =>
        table === "users" ? ["user_ip"] : ["id_log", "user_ip", "user_id", "time", "mode"],
      all: empty,
      batch: async (table: string, _key: string, after: number) => {
        if (after > 0) return [];
        if (table === "users")
          return [
            { user_id: 5, username: "member", user_ip: "c0000201", user_lastvisit: seconds, user_active: 1 },
          ];
        if (table === "logs")
          return [
            { id_log: 1, user_id: 5, user_ip: "c0000202", time: seconds - 60 },
            { id_log: 2, user_id: 55, user_ip: "c0000203", time: seconds - 60 },
            { id_log: 3, user_id: 5, user_ip: "c0000204", time: seconds - 86400 },
          ];
        return [];
      },
      query: empty,
      close: async () => {},
    };
    const entries: string[] = [];
    const opts = {
      ipLogging: {
        now,
        earliest: now - 3600_000,
        record: async (_tx: Repositories, entry: { ip: string }) => {
          entries.push(entry.ip);
        },
      },
    };
    const report = await importPrzemo(db.repos, source, opts);
    expect(report.counts["ip-logging"]).toEqual({ read: 4, imported: 2, skipped: 2 });
    expect(report.notImported.columns.phpbb_logs).toEqual(["mode"]);
    expect(entries).toEqual(["192.0.2.1", "192.0.2.2"]);
    await importPrzemo(db.repos, source, opts);
    expect(entries).toHaveLength(2);
    // Their first "new posts" here starts where their last visit to the old board ended (#143).
    await startSession(db.repos, 5, { userAgent: "", ip: "" }, now + 90 * 86_400_000);
    expect((await db.repos.users.get(5))?.lastVisitAt).toBe(now);
  } finally {
    await db.close();
  }
});
