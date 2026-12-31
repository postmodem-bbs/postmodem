// SPDX-License-Identifier: AGPL-3.0-or-later
// phpBB2 "modified by Przemo" (1.12.x) → Postmodem (M1 slice 6, ADR 0018).
//
// Ids are kept for users, forums, topics and posts, so phpBB2's own URLs keep working.
// Categories get new node ids (they share the node table with forums) and are mapped through
// legacy_ids. Each step commits with its checkpoint, so an interrupted import resumes where
// it stopped. Unsupported Przemo data is listed in the report as
// "not imported" for its package to take over (PACKAGES §0).
import { createHash } from "node:crypto";
import {
  allowBbcode,
  allowSmilies,
  attachSignature,
  CENSOR_REPLACEMENT_MAX,
  CENSOR_WORDS_MAX,
  type CensorWord,
  censorKey,
  type GroupKind,
  hideOnline,
  type Id,
  legacyScheme,
  PASSWORD_MIN,
  type PreferenceDef,
  type PreferenceStore,
  type ProfileField,
  type Repositories,
  readCensorWord,
  type UserStatus,
  validPruneDays,
} from "@postmodem/core";
import {
  decodeEntities,
  fromPhpbb2SmileyCode,
  fromPhpbb2Storage,
  type Node as MarkupNode,
  parse,
} from "@postmodem/markup";
import { decodeLegacy, type LegacyCharset } from "./charset.ts";
import {
  type AccessRow,
  AUTH_FIELDS,
  type AuthField,
  PACKAGE_AUTH_FIELDS,
  planForumGrants,
  roleName,
  roleSignature,
} from "./permissions.ts";
import { type FieldPlan, planProfileFields, stripTags } from "./profile-fields.ts";
import { PRZEMO_CONFIG } from "./przemo-additions.ts";
import type { LegacySource, Row } from "./source.ts";
import { classifyUnread, type UnreadByOrigin } from "./unread.ts";

function hasHide(nodes: MarkupNode[]): boolean {
  return nodes.some((node) => node.type === "tag" && (node.name === "hide" || hasHide(node.children)));
}

export const SOURCE = "przemo";

export interface ImportOptions {
  /** Decode everything as this charset instead of detecting it per value. */
  charset?: Exclude<LegacyCharset, "ascii">;
  batchSize?: number;
  /** Read and map everything, write nothing (one rolled-back transaction). */
  dryRun?: boolean;
  ipLogging?: {
    earliest: number;
    now: number;
    record(tx: Repositories, entry: { userId: Id; ip: string; at: number; kind: "legacy" }): Promise<void>;
  };
  log?: (message: string, fields?: Record<string, unknown>) => void;
  /** Where members' preferences go (#134): the preferences service's store, in the transaction. */
  preferences?: (tx: Repositories) => PreferenceStore;
}

export type IssueKind =
  | "orphan-post"
  | "orphan-topic"
  | "dangling-poster"
  | "guest-poster"
  | "moved-shadow-topic"
  | "stale-counters"
  | "charset-repaired"
  | "duplicate-email"
  | "renamed-user"
  | "unknown-password-hash"
  | "duplicate-smiley"
  | "flattened-category"
  | "missing-parent"
  | "remote-avatar-dropped"
  | "orphan-poll"
  | "orphan-message"
  | "unusable-censor-word"
  | "invalid-trash-forum"
  | "invalid-pruning"
  | "pruning-switched-off"
  | "unusable-field-value"
  | "custom-field-left-out"
  | "unusable-choices"
  | "unusable-limits";

export interface ImportReport {
  source: { kind: "przemo"; prefix: string; tables: number };
  dryRun: boolean;
  resumed: boolean;
  counts: Record<string, { read: number; imported: number; skipped: number }>;
  /** How post texts and titles were decoded. */
  charsets: Record<LegacyCharset, number>;
  /** Per kind: how many, and the first ids (never content). */
  issues: Partial<
    Record<IssueKind, { count: number; examples: { table: string; id: number; note: string }[] }>
  >;
  /** The profile fields the import made from old columns (#133), as they are now. */
  profileFields: ImportedField[];
  /** What the core didn't read: for packages, or for nobody (PACKAGES §0). */
  notImported: {
    tables: string[];
    columns: Record<string, string[]>;
    config: string[];
    authColumns: Record<string, string>;
    /** The same, by origin: Przemo additions, stock leftovers, other mods' data (unread.ts). */
    byOrigin?: UnreadByOrigin;
  };
  /** Board settings to apply (the caller owns the settings service). */
  settings: {
    boardName?: string;
    boardDescription?: string;
    defaultLocale?: "en" | "pl";
    avatars?: AvatarSettings;
    signatures?: SignatureSettings;
    /** phpBB2's max_poll_options (#137), brought into Postmodem's range. */
    maxPollOptions?: number;
    /** phpBB2's word censor (#138). */
    censorWords?: CensorWord[];
    loginSecurity?: {
      maxFailures?: number;
      blockMinutes?: number;
      minPasswordLength?: number;
      requireLettersAndNumbers?: boolean;
    };
  };
  /**
   * Image files the board needs from the old installation, as paths relative to its root,
   * each with where it goes under the new board's uploads directory. The importer reads only
   * the database; the caller copies the files (postmodem import … --files <dir>).
   */
  files: { from: string; to: string }[];
  /**
   * Przemo's on/off feature switches as the old board had them ("0"/"1" values of the config
   * keys its uninstaller lists): nothing personal, so the anonymised bundle keeps them, and they
   * show which features real boards used (ADR 0019).
   */
  featureSwitches: Record<string, "0" | "1">;
  durationMs: number;
}

export interface ImportedField {
  id: Id;
  key: string;
  /** The old column; ":hidden" marks the values their members didn't show (ADR 0037). */
  source: string;
  title: string;
  type: ProfileField["type"];
  visibility: ProfileField["visibility"];
  /** Values this run saved. */
  values: number;
  /** The old board required it. Here an administrator switches that on, if they want it. */
  requiredBefore: boolean;
}

// Columns the core reads, per table; everything else lands in notImported.
const USED: Record<string, string[]> = {
  users: [
    "user_id",
    "username",
    "user_password",
    "user_email",
    "user_active",
    "user_actkey",
    "user_level",
    "user_regdate",
    "user_lastvisit",
    "user_posts",
    "user_rank",
    "user_from",
    "user_website",
    "user_sig",
    "user_sig_bbcode_uid",
    "user_lang",
    "user_avatar",
    "user_avatar_type",
    "user_notify",
    "user_notify_pm",
    "user_viewemail",
    "user_allow_viewonline",
    "user_attachsig",
    "user_allowbbcode",
    "user_allowsmile",
  ],
  groups: [
    "group_id",
    "group_type",
    "group_name",
    "group_description",
    "group_moderator",
    "group_single_user",
  ],
  user_group: ["group_id", "user_id", "user_pending"],
  ranks: ["rank_id", "rank_title", "rank_min", "rank_special", "rank_image"],
  smilies: ["smilies_id", "code", "smile_url", "emoticon"],
  words: ["word_id", "word", "replacement"],
  categories: ["cat_id", "cat_title", "cat_order", "cat_main_type", "cat_main", "cat_desc"],
  forums: [
    "forum_id",
    "cat_id",
    "forum_name",
    "forum_desc",
    "forum_status",
    "forum_order",
    "forum_posts",
    "forum_topics",
    "forum_link",
    "forum_trash",
    "prune_enable",
    ...AUTH_FIELDS,
  ],
  // prune_next stays unread: it dates the next run of a schedule that comes over switched off.
  forum_prune: ["prune_id", "forum_id", "prune_days", "prune_freq"],
  auth_access: ["group_id", "forum_id", "auth_mod", ...AUTH_FIELDS],
  topics: [
    "topic_id",
    "forum_id",
    "topic_title",
    "topic_poster",
    "topic_time",
    "topic_views",
    "topic_status",
    "topic_type",
    "topic_moved_id",
  ],
  posts: [
    "post_id",
    "topic_id",
    "poster_id",
    "post_time",
    "post_username",
    "enable_bbcode",
    "enable_smilies",
    "enable_sig",
    "post_edit_time",
    "post_edit_count",
  ],
  posts_text: ["post_id", "bbcode_uid", "post_subject", "post_text"],
  config: ["config_name", "config_value"],
  vote_desc: ["vote_id", "topic_id", "vote_text", "vote_start", "vote_length", "vote_hide"],
  vote_results: ["vote_id", "vote_option_id", "vote_option_text", "vote_result"],
  vote_voters: ["vote_id", "vote_user_id"],
  privmsgs: [
    "privmsgs_id",
    "privmsgs_type",
    "privmsgs_subject",
    "privmsgs_from_userid",
    "privmsgs_to_userid",
    "privmsgs_date",
  ],
  privmsgs_text: ["privmsgs_text_id", "privmsgs_bbcode_uid", "privmsgs_text"],
  topics_watch: ["topic_id", "user_id"],
  banlist: ["ban_userid"],
};
/** phpBB2's avatar settings and where they go (#131), with the range Postmodem accepts. */
const AVATAR_CONFIG = [
  ["allow_avatar_upload", "upload", "flag"],
  ["allow_avatar_remote", "remote", "flag"],
  ["allow_avatar_local", "gallery", "flag"],
  ["avatar_filesize", "maxBytes", [1024, 1024 * 1024]],
  ["avatar_max_width", "maxWidth", [16, 2048]],
  ["avatar_max_height", "maxHeight", [16, 2048]],
] as const;

const CONFIG_USED = [
  "sitename",
  "site_desc",
  "default_lang",
  ...AVATAR_CONFIG.map(([key]) => key),
  "allow_sig",
  "max_sig_chars",
  "max_poll_options",
  "record_online_users",
  "record_online_date",
  "avatar_path",
  "avatar_gallery_path",
  // The board's own switch for automatic pruning (#145); there is none here, each forum has one.
  "prune_enable",
];

type AvatarSettings = {
  upload?: boolean;
  remote?: boolean;
  gallery?: boolean;
  maxBytes?: number;
  maxWidth?: number;
  maxHeight?: number;
};

/** The board's avatar settings. Numbers outside Postmodem's range are brought into it. */
export function importAvatarSettings(config: ReadonlyMap<string, unknown>): AvatarSettings | undefined {
  const out: AvatarSettings = {};
  for (const [source, target, range] of AVATAR_CONFIG) {
    const value = String(config.get(source) ?? "").trim();
    if (!/^\d+$/.test(value)) continue;
    if (range === "flag") (out as Record<string, boolean>)[target] = value === "1";
    else (out as Record<string, number>)[target] = Math.min(range[1], Math.max(range[0], Number(value)));
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * phpBB2's member preferences (#134) that differ from Postmodem's defaults. A column the old
 * board didn't have, or left empty, keeps the default.
 */
export function legacyPreferences(row: Record<string, unknown>): [PreferenceDef<boolean>, boolean][] {
  const flag = (column: string) => {
    const v = String(row[column] ?? "").trim();
    return v === "1" ? true : v === "0" ? false : undefined;
  };
  const visible = flag("user_allow_viewonline");
  const values: [PreferenceDef<boolean>, boolean | undefined][] = [
    [hideOnline, visible === undefined ? undefined : !visible],
    [attachSignature, flag("user_attachsig")],
    [allowBbcode, flag("user_allowbbcode")],
    [allowSmilies, flag("user_allowsmile")],
  ];
  return values.flatMap(([def, value]) =>
    value === undefined || value === def.default ? [] : [[def, value] as [PreferenceDef<boolean>, boolean]],
  );
}

type SignatureSettings = { allow?: boolean; maxLength?: number };

/** phpBB2's allow_sig and max_sig_chars (#135); a limit outside Postmodem's range is brought into it. */
export function importSignatureSettings(config: ReadonlyMap<string, unknown>): SignatureSettings | undefined {
  const out: SignatureSettings = {};
  const allow = String(config.get("allow_sig") ?? "").trim();
  if (allow === "0" || allow === "1") out.allow = allow === "1";
  const max = String(config.get("max_sig_chars") ?? "").trim();
  if (/^\d+$/.test(max)) out.maxLength = Math.min(5000, Math.max(1, Number(max)));
  return Object.keys(out).length ? out : undefined;
}

/** phpBB2's max_poll_options (#137); a limit outside Postmodem's range (2–100) is brought into it. */
export function importMaxPollOptions(config: ReadonlyMap<string, unknown>): number | undefined {
  const max = String(config.get("max_poll_options") ?? "").trim();
  return /^\d+$/.test(max) ? Math.min(100, Math.max(2, Number(max))) : undefined;
}

/**
 * phpBB2's "most users ever online" (#142): record_online_users and record_online_date (seconds,
 * UTC). A new phpBB2 board has 0 in both; anything that can't be a record is no record.
 */
export function importOnlineRecord(
  config: ReadonlyMap<string, unknown>,
  now: number,
): { total: number; at: number } | undefined {
  const [total, seconds] = ["record_online_users", "record_online_date"].map((key) => {
    const value = String(config.get(key) ?? "").trim();
    return /^\d{1,10}$/.test(value) ? Number(value) : 0;
  }) as [number, number];
  const at = seconds * 1000;
  return total >= 1 && total <= 1_000_000 && at > 0 && at <= now ? { total, at } : undefined;
}

/**
 * One row of phpBB2's word censor (#138). Its replacement could hold HTML, which phpBB2 itself
 * dropped in titles (strip_tags); here it is plain text everywhere. A word is never left
 * uncensored because of its replacement: one with no text left becomes asterisks.
 */
export function importCensorWord(word: string, replacement: string): CensorWord | null {
  const text = decodeEntities(stripTags(replacement)).replace(/\s+/g, " ").trim();
  const entry = readCensorWord(decodeEntities(word), text.slice(0, CENSOR_REPLACEMENT_MAX) || "****");
  return "problem" in entry ? null : entry;
}

/** Map only board configuration. Historical lockouts and per-user IP choices stay in the report. */
export function importLoginSecuritySettings(config: ReadonlyMap<string, unknown>) {
  const settings: NonNullable<ImportReport["settings"]["loginSecurity"]> = {};
  const used = new Set<string>();
  const keys = [
    ["max_login_error", "maxFailures", 0, 100],
    ["block_time", "blockMinutes", 0, 1440],
    ["min_password_len", "minPasswordLength", PASSWORD_MIN, 128],
  ] as const;
  for (const [source, target, min, max] of keys) {
    const value = String(config.get(source) ?? "").trim();
    if (!/^\d+$/.test(value)) continue;
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number > max) continue;
    settings[target] = Math.max(min, number);
    used.add(source);
  }
  const mixed = String(config.get("force_complex_password") ?? "");
  if (mixed === "0" || mixed === "1") {
    settings.requireLettersAndNumbers = mixed === "1";
    used.add("force_complex_password");
  }
  if (["0", "1"].includes(String(config.get("password_not_login") ?? ""))) used.add("password_not_login"); // Always enforced by the core password floor.
  return { settings: Object.keys(settings).length ? settings : undefined, used };
}

const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);
const bytes = (v: unknown) => (Buffer.isBuffer(v) ? v : v == null ? null : Buffer.from(String(v), "latin1"));
const ms = (seconds: unknown) => (num(seconds) > 0 ? num(seconds) * 1000 : null);
const LOCALES: Record<string, "en" | "pl"> = { polish: "pl", english: "en" };
const TOPIC_TYPES: Record<number, string> = {
  0: "normal",
  1: "sticky",
  2: "announcement",
  3: "announcement",
};
/**
 * phpBB2's group types. Its "open" group took requests, which a moderator approved: that is
 * "closed" here (#141). As "open", anyone could join it and read the forums it unlocks.
 */
const GROUP_KINDS: Record<number, GroupKind> = { 0: "closed", 1: "closed", 2: "hidden" };
const DONE = Number.MAX_SAFE_INTEGER;

class Rollback extends Error {}

/**
 * phpBB2's avatar (user_avatar_type 1 upload, 2 remote URL, 3 gallery) as Postmodem stores it:
 * `upload/<file>` or `gallery/<path>` under the uploads' avatars directory, or an https URL.
 * Paths that could leave that directory, and plain-http URLs, give no avatar.
 */
export function legacyAvatar(type: number, value: string): string | null {
  if (!value) return null;
  if (type === 2) return /^https:\/\/[^\s"'<>]+$/i.test(value) ? value : null;
  const kind = type === 1 ? "upload" : type === 3 ? "gallery" : null;
  if (!kind || !safeRelativePath(value)) return null;
  return `${kind}/${value}`;
}

/**
 * phpBB2's rank image (a path from the board's root, e.g. `images/ranks/star.gif`) as
 * Postmodem stores it: the same path under the uploads' ranks directory, or an https URL.
 * Paths that could leave the directory, and plain-http URLs, give no image.
 */
export function legacyRankImage(value: string): string | null {
  if (!value) return null;
  if (/^https?:\/\//i.test(value)) return /^https:\/\/[^\s"'<>]+$/i.test(value) ? value : null;
  return safeRelativePath(value) ? value : null;
}

/** A relative path with no "..", no absolute start, no backslashes or control characters. */
export function safeRelativePath(path: string): boolean {
  return (
    path.length > 0 &&
    path.length < 256 &&
    ![...path].some((ch) => ch === "\\" || ch.charCodeAt(0) < 32) &&
    !path.startsWith("/") &&
    path.split("/").every((seg) => seg !== "" && seg !== "." && seg !== "..")
  );
}

/**
 * Who still sees a phpBB2 private message, by privmsgs_type: 1 new and 5 unread are one row
 * both sides see (the recipient's inbox, the sender's outbox); 0 read and 3 saved-in are the
 * recipient's copy (phpBB2 gave the sender a separate 2 "sent" copy once it was read); 2 sent
 * and 4 saved-out are the sender's.
 */
export function legacyMessageView(
  type: number,
): { sender: boolean; recipient: boolean; read: boolean } | null {
  switch (type) {
    case 1:
    case 5:
      return { sender: true, recipient: true, read: false };
    case 0:
    case 3:
      return { sender: false, recipient: true, read: true };
    case 2:
    case 4:
      return { sender: true, recipient: false, read: true };
    default:
      return null;
  }
}

/** A post's own subject, or "" when it only repeats the topic title ("Re: …" included). */
export function postSubject(subject: string, topicTitle: string): string {
  const key = (v: string) =>
    v
      .replace(/^(re:\s*)+/i, "")
      .trim()
      .toLowerCase();
  return !subject || key(subject) === key(topicTitle) ? "" : subject;
}

export async function importPrzemo(
  repos: Repositories,
  source: LegacySource,
  opts: ImportOptions = {},
): Promise<ImportReport> {
  const started = Date.now();
  const batchSize = opts.batchSize ?? 500;
  const log = opts.log ?? (() => {});
  const report: ImportReport = {
    source: { kind: "przemo", prefix: source.prefix, tables: 0 },
    dryRun: !!opts.dryRun,
    resumed: false,
    counts: {},
    charsets: { ascii: 0, latin2: 0, cp1250: 0, utf8: 0 },
    issues: {},
    profileFields: [],
    notImported: { tables: [], columns: {}, config: [], authColumns: { ...PACKAGE_AUTH_FIELDS } },
    settings: {},
    files: [],
    featureSwitches: {},
    durationMs: 0,
  };
  const count = (entity: string, field: "read" | "imported" | "skipped", n = 1) => {
    report.counts[entity] ??= { read: 0, imported: 0, skipped: 0 };
    report.counts[entity][field] += n;
  };
  const issue = (kind: IssueKind, table: string, id: number, note: string) => {
    report.issues[kind] ??= { count: 0, examples: [] };
    const i = report.issues[kind];
    i.count++;
    if (i.examples.length < 20) i.examples.push({ table, id, note });
  };
  const text = (v: unknown, table?: string, id?: number) => {
    const d = decodeLegacy(bytes(v), opts.charset);
    report.charsets[d.charset]++;
    if (table && id !== undefined && (d.charset === "cp1250" || d.charset === "utf8"))
      issue("charset-repaired", table, id, `stored as ${d.charset}, not latin2`);
    return d.text;
  };
  /** Titles, names: decoded bytes, then phpBB2's htmlspecialchars undone once. */
  const plain = (v: unknown, table?: string, id?: number) => decodeEntities(text(v, table, id)).trim();

  const run = async (r: Repositories) => {
    // ── where are we? ────────────────────────────────────────────────────────
    const checkpoint = (step: string) => r.legacyIds.get(SOURCE, "checkpoint", step);
    const setCheckpoint = (rr: Repositories, step: string, at: number) =>
      rr.legacyIds.set(SOURCE, "checkpoint", step, at);
    const startedBefore = (await checkpoint("users")) !== undefined;
    report.resumed = startedBefore;
    if (!startedBefore && ((await r.nodes.tree()).length || (await r.users.count())))
      throw new Error(
        "the board already has forums or users; import into a fresh board (before `postmodem init`), or resume an earlier import",
      );

    const tables = await source.tables();
    report.source.tables = tables.length;
    const has = (t: string) => tables.includes(`${source.prefix}${t}`);

    // ── small reference tables, read once ────────────────────────────────────
    const configRows = has("config") ? await source.all("config") : [];
    const config = new Map(configRows.map((row) => [plain(row.config_name), row.config_value]));
    const loginSecurity = importLoginSecuritySettings(
      new Map([...config].map(([key, value]) => [key, plain(value)])),
    );
    report.settings = {
      loginSecurity: loginSecurity.settings,
      boardName: config.has("sitename") ? plain(config.get("sitename")) || undefined : undefined,
      boardDescription: config.has("site_desc") ? plain(config.get("site_desc")) : undefined,
      defaultLocale: LOCALES[plain(config.get("default_lang"))],
      avatars: importAvatarSettings(new Map([...config].map(([key, value]) => [key, plain(value)]))),
      signatures: importSignatureSettings(new Map([...config].map(([key, value]) => [key, plain(value)]))),
      maxPollOptions: importMaxPollOptions(new Map([...config].map(([key, value]) => [key, plain(value)]))),
    };
    const online = importOnlineRecord(
      new Map([...config].map(([key, value]) => [key, plain(value)])),
      started,
    );
    if (online) await r.online.raiseRecord(online.total, online.at);
    const oldFields = planProfileFields({
      columns: has("users") ? await source.columns("users") : [],
      config: new Map([...config].map(([key, value]) => [key, plain(value)])),
      custom: has("profile_fields")
        ? { columns: await source.columns("profile_fields"), rows: await source.all("profile_fields") }
        : { columns: [], rows: [] },
      locale: report.settings.defaultLocale ?? "en",
      text,
    });
    report.notImported.config = [...config.keys()]
      .filter(
        (k) => !CONFIG_USED.includes(k) && !loginSecurity.used.has(k) && !oldFields.usedConfig.includes(k),
      )
      .sort();
    for (const k of [...config.keys()].sort()) {
      const v = plain(config.get(k));
      if (PRZEMO_CONFIG.includes(k) && (v === "0" || v === "1")) report.featureSwitches[k] = v;
    }

    const words: CensorWord[] = [];
    const censored = new Set<string>();
    for (const row of has("words") ? await source.all("words", "word_id") : []) {
      count("words", "read");
      const entry = importCensorWord(text(row.word), text(row.replacement));
      const problem = !entry
        ? "no letters or digits in it, or too long"
        : censored.has(censorKey(entry.word))
          ? "same word as an earlier entry"
          : words.length >= CENSOR_WORDS_MAX
            ? `more than ${CENSOR_WORDS_MAX} words`
            : null;
      if (!entry || problem) {
        count("words", "skipped");
        issue("unusable-censor-word", "words", num(row.word_id), problem ?? "");
        continue;
      }
      censored.add(censorKey(entry.word));
      words.push(entry);
      count("words", "imported");
    }
    if (words.length) report.settings.censorWords = words;

    const userGroups = await source.all("user_group");
    const groupRows = await source.all("groups", "group_id");
    const singleUserGroups = new Set(
      groupRows.filter((g) => num(g.group_single_user) === 1).map((g) => num(g.group_id)),
    );
    const personalGroups = new Map<Id, Id>();
    for (const ug of userGroups)
      if (singleUserGroups.has(num(ug.group_id)) && num(ug.user_id) > 0)
        personalGroups.set(num(ug.group_id), num(ug.user_id));
    const banned = new Set(
      (has("banlist") ? await source.all("banlist") : []).map((b) => num(b.ban_userid)).filter((u) => u > 0),
    );

    // ── ranks & smilies ──────────────────────────────────────────────────────
    if ((await checkpoint("ranks")) !== DONE)
      await r.transaction(async (tx) => {
        for (const row of await source.all("ranks", "rank_id")) {
          count("ranks", "read");
          const special = num(row.rank_special) === 1;
          await tx.ranks.create({
            id: num(row.rank_id),
            title: plain(row.rank_title),
            titleKey: null,
            minPosts: special ? null : num(row.rank_min),
            special,
            image: legacyRankImage(plain(row.rank_image)),
          });
          count("ranks", "imported");
        }
        const seen = new Set<string>();
        for (const [i, row] of (await source.all("smilies", "smilies_id")).entries()) {
          count("smilies", "read");
          const code = fromPhpbb2SmileyCode(text(row.code));
          if (seen.has(code)) {
            count("smilies", "skipped");
            issue("duplicate-smiley", "smilies", num(row.smilies_id), "same code as an earlier smiley");
            continue;
          }
          seen.add(code);
          await tx.smilies.create({
            id: num(row.smilies_id),
            code,
            image: plain(row.smile_url),
            emotion: plain(row.emoticon),
            position: i,
          });
          count("smilies", "imported");
        }
        await setCheckpoint(tx, "ranks", DONE);
      });
    const rankIds = new Set((await r.ranks.all()).map((rk) => rk.id));

    // ── users ────────────────────────────────────────────────────────────────
    // An old column becomes a field with its first usable value, in that batch's transaction and
    // mapped in legacy_ids: columns without data make none, and a resumed import makes no second.
    const madeFields = new Map<string, { field: ProfileField | null; values: number }>();
    const madeField = async (tx: Repositories, plan: FieldPlan, create: boolean) => {
      const known = madeFields.get(plan.source);
      if (known) return known;
      const id = await tx.legacyIds.get(SOURCE, "profile-field", plan.source);
      if (id === undefined && !create) return undefined;
      let field: ProfileField | null;
      if (id === undefined) {
        field = await tx.profileFields.create(plan.def);
        await tx.legacyIds.set(SOURCE, "profile-field", plan.source, field.id);
      }
      // One an administrator deleted since stays deleted.
      else field = (await tx.profileFields.get(id)) ?? null;
      const made = { field, values: 0 };
      madeFields.set(plan.source, made);
      return made;
    };
    const importFields = async (tx: Repositories, userId: Id, row: Row) => {
      for (const plan of oldFields.plans) {
        const read = plan.read(row);
        if (!read) continue;
        count("profile-fields", "read");
        const made = "value" in read ? await madeField(tx, plan, true) : undefined;
        if (!("value" in read) || !made?.field) {
          count("profile-fields", "skipped");
          const note = "problem" in read ? read.problem : "the field was deleted";
          issue("unusable-field-value", "users", userId, `${plan.source}: ${note}`);
          continue;
        }
        await tx.fields.save("user", userId, made.field.key, read.value);
        made.values++;
        count("profile-fields", "imported");
      }
    };
    const emailsSeen = new Set<string>();
    for (let after = (await checkpoint("users")) ?? -1; after !== DONE; ) {
      const batch = await source.batch("users", "user_id", after, batchSize, "user_id > 0");
      await r.transaction(async (tx) => {
        for (const row of batch) {
          count("users", "read");
          const id = num(row.user_id);
          let username = plain(row.username, "users", id) || `user ${id}`;
          if (await tx.users.byUsername(username)) {
            const renamed = `${username.slice(0, 18)} (${id})`;
            issue("renamed-user", "users", id, "username collides with another after normalisation");
            username = renamed;
          }
          let email: string | null = plain(row.user_email) || null;
          const emailKey = email?.toLowerCase();
          if (emailKey && (emailsSeen.has(emailKey) || (await tx.users.byEmail(email!)))) {
            issue(
              "duplicate-email",
              "users",
              id,
              "e-mail address already used by an earlier account; left empty",
            );
            email = null;
          }
          if (emailKey && email) emailsSeen.add(emailKey);
          // Not active: waiting for its activation link if it has a key, else switched off by
          // an admin (phpBB2's admin_users), which only an admin switches back on (#136).
          const status: UserStatus = banned.has(id)
            ? "banned"
            : num(row.user_active) === 1
              ? "active"
              : plain(row.user_actkey)
                ? "pending"
                : "inactive";
          const rank = num(row.user_rank);
          await tx.users.create({
            id,
            username,
            email,
            status,
            createdAt: ms(row.user_regdate) ?? Date.now(),
            lastSeenAt: ms(row.user_lastvisit),
            postCount: num(row.user_posts),
            rankId: rankIds.has(rank) ? rank : null,
            signatureSource: fromPhpbb2Storage(text(row.user_sig), plain(row.user_sig_bbcode_uid)),
            locale: LOCALES[plain(row.user_lang)] ?? null,
            avatar: legacyAvatar(num(row.user_avatar_type), plain(row.user_avatar)),
            notifyPm: num(row.user_notify_pm) !== 0,
            allowEmail: num(row.user_viewemail) === 1,
            autoWatch: num(row.user_notify) === 1,
          });
          // phpBB2's location and website go to the ready-made profile fields (#150).
          const from = plain(row.user_from).slice(0, 100);
          if (from) await tx.fields.save("user", id, "custom.from", from);
          const website = legacyWebsite(plain(row.user_website));
          if (website) await tx.fields.save("user", id, "custom.website", website);
          await importFields(tx, id, row);
          if (opts.preferences) {
            const store = opts.preferences(tx);
            for (const [def, value] of legacyPreferences(row)) await store.save(id, def.key, value);
          }
          if (num(row.user_avatar_type) === 2 && !legacyAvatar(2, plain(row.user_avatar)))
            issue("remote-avatar-dropped", "users", id, "remote avatar without https; not shown");
          const stored = plain(row.user_password);
          const scheme = legacyScheme(stored);
          if (scheme) await tx.credentials.set(id, scheme, stored);
          else issue("unknown-password-hash", "users", id, "no usable password hash; the user must reset it");
          count("users", "imported");
        }
        after = batch.length < batchSize ? DONE : num(batch.at(-1)!.user_id);
        await setCheckpoint(tx, "users", after);
      });
      log("users", { imported: report.counts.users?.imported ?? 0 });
    }
    for (const p of oldFields.problems) issue(p.kind, "profile_fields", p.id, p.note);
    for (const plan of oldFields.plans) {
      const made = await madeField(r, plan, false);
      if (!made?.field) continue;
      const { id, key, title, type, visibility } = made.field;
      const { source: from, requiredBefore } = plan;
      report.profileFields.push({
        id,
        key,
        source: from,
        title,
        type,
        visibility,
        values: made.values,
        requiredBefore,
      });
    }

    // ── groups, memberships, the administrators group ────────────────────────
    const adminGroupKey = await r.legacyIds.get(SOURCE, "group", "administrators");
    let adminGroupId = adminGroupKey ?? null;
    if ((await checkpoint("groups")) !== DONE)
      await r.transaction(async (tx) => {
        let maxId = 0;
        for (const g of groupRows) {
          maxId = Math.max(maxId, num(g.group_id));
          if (singleUserGroups.has(num(g.group_id))) continue;
          count("groups", "read");
          await tx.groups.create({
            id: num(g.group_id),
            name: plain(g.group_name, "groups", num(g.group_id)) || `group ${num(g.group_id)}`,
            description: plain(g.group_description),
            kind: GROUP_KINDS[num(g.group_type)] ?? "closed",
          });
          count("groups", "imported");
        }
        const known = new Set((await tx.users.getMany(userGroups.map((ug) => num(ug.user_id)))).keys());
        const leaders = new Map(groupRows.map((g) => [num(g.group_id), num(g.group_moderator)]));
        for (const ug of userGroups) {
          const groupId = num(ug.group_id);
          if (singleUserGroups.has(groupId)) continue;
          count("memberships", "read");
          if (!known.has(num(ug.user_id))) {
            count("memberships", "skipped");
            continue;
          }
          await tx.groups.addMember({
            groupId,
            userId: num(ug.user_id),
            role: leaders.get(groupId) === num(ug.user_id) ? "moderator" : "member",
            pending: num(ug.user_pending) === 1,
          });
          count("memberships", "imported");
        }
        // phpBB2 admins (user_level 1) bypassed forum permissions; a group carries that over.
        const admins = await source.query(
          "SELECT user_id FROM {p}users WHERE user_level = 1 AND user_id > 0",
        );
        adminGroupId = maxId + 1;
        await tx.groups.create({
          id: adminGroupId,
          name: "Administratorzy (import)",
          description: "phpBB2 administrators: full rights on every forum.",
          kind: "hidden",
        });
        for (const a of admins)
          await tx.groups.addMember({
            groupId: adminGroupId,
            userId: num(a.user_id),
            role: "member",
            pending: false,
          });
        await tx.legacyIds.set(SOURCE, "group", "administrators", adminGroupId);
        const adminRole = await tx.roles.byKey("core:admin");
        if (adminRole) await tx.grants.create(adminRole.id, { type: "group", id: adminGroupId }, null);
        await setCheckpoint(tx, "groups", DONE);
      });

    // The package owns the sink. Commit each batch with its checkpoint for safe resume.
    const ipLogging = opts.ipLogging;
    if (ipLogging) {
      const importAddresses = async (
        table: "users" | "logs",
        key: string,
        userKey: string,
        timeKey: string,
      ) => {
        const step = `ip-logging:${table}`;
        for (let after = (await checkpoint(step)) ?? 0; after !== DONE; ) {
          const batch = await source.batch(table, key, after, batchSize);
          await r.transaction(async (tx) => {
            const users = await tx.users.getMany(
              batch.map((row) => num(row[userKey])).filter((id) => id > 0),
            );
            for (const row of batch) {
              const encoded = plain(row.user_ip);
              if (!encoded || /^0+$/.test(encoded)) continue;
              count("ip-logging", "read");
              const at = ms(row[timeKey]);
              const userId = num(row[userKey]);
              if (
                !at ||
                at < ipLogging.earliest ||
                at > ipLogging.now ||
                !users.has(userId) ||
                !/^[\da-f]{8}$/i.test(encoded)
              ) {
                count("ip-logging", "skipped");
                continue;
              }
              const ip = encoded
                .match(/../g)!
                .map((octet) => Number.parseInt(octet, 16))
                .join(".");
              await ipLogging.record(tx, { userId, ip, at, kind: "legacy" });
              count("ip-logging", "imported");
            }
            after = batch.length < batchSize ? DONE : num(batch.at(-1)![key]);
            await setCheckpoint(tx, step, after);
          });
        }
      };
      await importAddresses("users", "user_id", "user_id", "user_lastvisit");
      if (has("logs")) await importAddresses("logs", "id_log", "user_id", "time");
    }

    // ── categories & forums → nodes, with permissions ────────────────────────
    const categories = await source.all("categories", "cat_id");
    const forums = await source.all("forums", "forum_id");
    if ((await checkpoint("nodes")) !== DONE)
      await r.transaction(async (tx) => {
        const forumIds = new Set(forums.map((f) => num(f.forum_id)));
        let nextCategoryNode = Math.max(0, ...forumIds) + 1;
        const catById = new Map(categories.map((c) => [num(c.cat_id), c]));
        // Przemo nests a category under a forum to hold its sub-forums; Postmodem nests the
        // forums directly, so such a category maps onto its forum.
        const catNode = new Map<number, Id | null>();
        const resolving = new Set<number>();
        const created = new Set<Id>();
        const ensureForum = async (forumId: number): Promise<Id | null> => {
          if (created.has(forumId)) return forumId;
          const f = forums.find((x) => num(x.forum_id) === forumId);
          if (!f) return null;
          const parent = await ensureCategory(num(f.cat_id));
          if (parent === undefined)
            issue("missing-parent", "forums", forumId, `category ${num(f.cat_id)} does not exist`);
          count("forums", "read");
          const link = plain(f.forum_link);
          await tx.nodes.create({
            id: forumId,
            parentId: parent ?? null,
            kind: link ? "link" : "forum",
            linkUrl: link || null,
            title: plain(f.forum_name, "forums", forumId) || `forum ${forumId}`,
            description: plain(f.forum_desc),
            position: num(f.forum_order),
            locked: num(f.forum_status) === 1,
          });
          created.add(forumId);
          count("forums", "imported");
          return forumId;
        };
        const ensureCategory = async (catId: number): Promise<Id | null | undefined> => {
          if (catNode.has(catId)) return catNode.get(catId);
          const c = catById.get(catId);
          if (!c || resolving.has(catId)) return undefined;
          resolving.add(catId);
          const type = plain(c.cat_main_type);
          const main = num(c.cat_main);
          let id: Id | null;
          if (type === "f" && main > 0 && forumIds.has(main)) {
            id = await ensureForum(main);
            issue(
              "flattened-category",
              "categories",
              catId,
              `sub-forum category of forum ${main}; its forums now sit in that forum`,
            );
          } else {
            const parent = type === "c" && main > 0 ? ((await ensureCategory(main)) ?? null) : null;
            count("categories", "read");
            id = nextCategoryNode++;
            await tx.nodes.create({
              id,
              parentId: parent,
              kind: "category",
              title: plain(c.cat_title, "categories", catId) || `category ${catId}`,
              description: plain(c.cat_desc),
              position: num(c.cat_order),
            });
            count("categories", "imported");
          }
          catNode.set(catId, id);
          await tx.legacyIds.set(SOURCE, "category", String(catId), id ?? 0);
          return id;
        };
        for (const c of categories) await ensureCategory(num(c.cat_id));
        for (const f of forums) await ensureForum(num(f.forum_id));

        // Permissions, one self-contained set of grants per forum.
        const access: AccessRow[] = (await source.all("auth_access")).map((a) => ({
          groupId: num(a.group_id),
          forumId: num(a.forum_id),
          mod: num(a.auth_mod) === 1,
          flags: Object.fromEntries(AUTH_FIELDS.map((f) => [f, num(a[f]) === 1])) as Record<
            AuthField,
            boolean
          >,
        }));
        const knownGroups = new Set(groupRows.map((g) => num(g.group_id)));
        const roleIds = new Map<string, Id>();
        for (const f of forums) {
          const forumId = num(f.forum_id);
          if (!created.has(forumId)) continue;
          const levels = Object.fromEntries(AUTH_FIELDS.map((k) => [k, num(f[k])])) as Record<
            AuthField,
            number
          >;
          const rows = access.filter(
            (a) =>
              knownGroups.has(a.groupId) &&
              !(singleUserGroups.has(a.groupId) && !personalGroups.has(a.groupId)),
          );
          for (const g of planForumGrants({ forumId, levels }, rows, personalGroups, adminGroupId)) {
            const sig = roleSignature(g.capabilities);
            let roleId = roleIds.get(sig);
            if (roleId === undefined) {
              const key = `import:przemo-${createHash("sha256").update(sig).digest("hex").slice(0, 10)}`;
              roleId = (
                await tx.roles.upsert({
                  key,
                  name: roleName(g.capabilities),
                  builtin: false,
                  capabilities: g.capabilities,
                })
              ).id;
              roleIds.set(sig, roleId);
            }
            await tx.grants.create(roleId, g.subject, g.nodeId);
            count("grants", "imported");
          }
        }
        await setCheckpoint(tx, "nodes", DONE);
      });

    if ((await checkpoint("trash-bin")) !== DONE)
      await r.transaction(async (tx) => {
        const forumIds = new Set(
          (await tx.nodes.tree()).filter((node) => node.kind === "forum").map((node) => node.id),
        );
        // Przemo marks the board's trash forum with 1; source forums hold no destination ID.
        const markers = forums.filter((forum) => num(forum.forum_trash) !== 0);
        const valid = markers.filter(
          (forum) => num(forum.forum_trash) === 1 && forumIds.has(num(forum.forum_id)),
        );
        for (const marker of markers) {
          count("trash-bin", "read");
          if (valid.length === 1 && marker === valid[0]) {
            count("trash-bin", "imported");
          } else {
            count("trash-bin", "skipped");
            issue("invalid-trash-forum", "forums", num(marker.forum_id), "invalid or ambiguous trash marker");
          }
        }
        if (valid.length === 1) {
          const destination = num(valid[0]!.forum_id);
          for (const id of forumIds)
            if (id !== destination) await tx.fields.save("forum", id, "trash-bin.destination", destination);
        }
        await setCheckpoint(tx, "trash-bin", DONE);
      });

    // ── automatic pruning (#145) ─────────────────────────────────────────────
    // The numbers come over, always switched off: a first start must not delete anything. The
    // report lists the forums where the old board pruned, for an administrator to switch on.
    if (has("forum_prune") && (await checkpoint("pruning")) !== DONE)
      await r.transaction(async (tx) => {
        const pruned = new Set(
          forums.filter((forum) => num(forum.prune_enable) === 1).map((forum) => num(forum.forum_id)),
        );
        const boardOff = plain(config.get("prune_enable")) === "0";
        const seen = new Set<number>();
        for (const row of await source.all("forum_prune", "prune_id")) {
          count("pruning", "read");
          const forumId = num(row.forum_id);
          const days = num(row.prune_days);
          const everyDays = num(row.prune_freq);
          const problem =
            (await tx.nodes.get(forumId))?.kind !== "forum"
              ? `forum ${forumId} isn't a forum here`
              : seen.has(forumId)
                ? `forum ${forumId} has an earlier row`
                : // phpBB2 never pruned with a 0. Too large isn't cut down: that would delete more.
                  !validPruneDays(days) || !validPruneDays(everyDays)
                  ? `forum ${forumId}: ${days} days, every ${everyDays}`
                  : null;
          if (problem) {
            count("pruning", "skipped");
            issue("invalid-pruning", "forum_prune", num(row.prune_id), problem);
            continue;
          }
          seen.add(forumId);
          await tx.pruning.save({ nodeId: forumId, enabled: false, days, everyDays, nextRunAt: null });
          count("pruning", "imported");
          if (pruned.has(forumId))
            issue(
              "pruning-switched-off",
              "forums",
              forumId,
              `${days} days, every ${everyDays}${boardOff ? "; it was off board-wide" : ""}`,
            );
        }
        await setCheckpoint(tx, "pruning", DONE);
      });

    // ── topics ───────────────────────────────────────────────────────────────
    const nodeIds = new Set((await r.nodes.tree()).map((n) => n.id));
    for (let after = (await checkpoint("topics")) ?? 0; after !== DONE; ) {
      const batch = await source.batch("topics", "topic_id", after, batchSize);
      await r.transaction(async (tx) => {
        const authors = await tx.users.getMany(batch.map((t) => num(t.topic_poster)).filter((u) => u > 0));
        const rows = [];
        for (const t of batch) {
          count("topics", "read");
          const id = num(t.topic_id);
          if (!nodeIds.has(num(t.forum_id))) {
            count("topics", "skipped");
            issue("orphan-topic", "topics", id, `forum ${num(t.forum_id)} does not exist`);
            continue;
          }
          const moved = num(t.topic_status) === 2 && num(t.topic_moved_id) > 0;
          if (moved) issue("moved-shadow-topic", "topics", id, `points at topic ${num(t.topic_moved_id)}`);
          const poster = num(t.topic_poster);
          rows.push({
            id,
            nodeId: num(t.forum_id),
            title: plain(t.topic_title, "topics", id) || `topic ${id}`,
            authorId: authors.has(poster) ? poster : null,
            type: TOPIC_TYPES[num(t.topic_type)] ?? "normal",
            locked: num(t.topic_status) === 1,
            movedToTopicId: moved ? num(t.topic_moved_id) : null,
            viewCount: num(t.topic_views),
            createdAt: ms(t.topic_time) ?? Date.now(),
          });
          count("topics", "imported");
        }
        await tx.topics.insertMany(rows);
        after = batch.length < batchSize ? DONE : num(batch.at(-1)!.topic_id);
        await setCheckpoint(tx, "topics", after);
      });
      log("topics", { imported: report.counts.topics?.imported ?? 0 });
    }

    // ── posts ────────────────────────────────────────────────────────────────
    for (let after = (await checkpoint("posts")) ?? 0; after !== DONE; ) {
      const batch = await source.batch("posts", "post_id", after, batchSize);
      await r.transaction(async (tx) => {
        const ids = batch.map((p) => num(p.post_id));
        const texts = ids.length
          ? new Map(
              (
                await source.query(
                  `SELECT * FROM {p}posts_text WHERE post_id IN (${ids.map(() => "?").join(",")})`,
                  ids,
                )
              ).map((row) => [num(row.post_id), row] as const),
            )
          : new Map<number, Row>();
        const topics = await tx.topics.getMany(batch.map((p) => num(p.topic_id)));
        const authors = await tx.users.getMany(batch.map((p) => num(p.poster_id)).filter((u) => u > 0));
        const rows = [];
        for (const p of batch) {
          count("posts", "read");
          const id = num(p.post_id);
          const topic = topics.get(num(p.topic_id));
          if (!topic) {
            count("posts", "skipped");
            issue("orphan-post", "posts", id, `topic ${num(p.topic_id)} does not exist`);
            continue;
          }
          const poster = num(p.poster_id);
          let authorId: Id | null = null;
          if (authors.has(poster)) authorId = poster;
          else if (poster > 0) issue("dangling-poster", "posts", id, `user ${poster} does not exist`);
          else issue("guest-poster", "posts", id, "posted as a guest");
          // phpBB2's per-post switches (#140); a dump without the column had them on.
          const on = (v: unknown) => v === undefined || v === null || num(v) !== 0;
          const bbcode = on(p.enable_bbcode);
          const t = texts.get(id);
          const body = fromPhpbb2Storage(text(t?.post_text, "posts_text", id), plain(t?.bbcode_uid));
          if (bbcode && /\[hide(?:[=\]])/i.test(body) && hasHide(parse(body))) {
            count("hide-until-reply", "read");
            count("hide-until-reply", "imported");
          }
          rows.push({
            id,
            topicId: topic.id,
            nodeId: topic.nodeId,
            authorId,
            authorName: authorId === null ? plain(p.post_username) : "",
            subject: postSubject(plain(t?.post_subject, "posts_text", id), topic.title),
            source: body,
            format: "bbcode-phpbb2",
            createdAt: ms(p.post_time) ?? Date.now(),
            editedAt: ms(p.post_edit_time),
            editCount: num(p.post_edit_count),
            bbcode,
            smilies: on(p.enable_smilies),
            signature: on(p.enable_sig),
          });
          count("posts", "imported");
        }
        await tx.posts.insertMany(rows);
        after = batch.length < batchSize ? DONE : num(batch.at(-1)!.post_id);
        await setCheckpoint(tx, "posts", after);
      });
      log("posts", { imported: report.counts.posts?.imported ?? 0 });
    }

    // ── polls (vanilla phpBB2; small, so one transaction) ────────────────────
    if ((await checkpoint("polls")) !== DONE && has("vote_desc")) {
      const results = has("vote_results") ? await source.all("vote_results") : [];
      const voters = has("vote_voters") ? await source.all("vote_voters") : [];
      await r.transaction(async (tx) => {
        for (const v of await source.all("vote_desc")) {
          count("polls", "read");
          const id = num(v.vote_id);
          const topicId = num(v.topic_id);
          if (!(await tx.topics.get(topicId)) || (await tx.polls.forTopic(topicId))) {
            count("polls", "skipped");
            issue("orphan-poll", "vote_desc", id, `no topic ${topicId}, or it already has a poll`);
            continue;
          }
          const startsAt = ms(v.vote_start) ?? Date.now();
          await tx.polls.create({
            id,
            topicId,
            question: plain(v.vote_text, "vote_desc", id),
            startsAt,
            endsAt: num(v.vote_length) > 0 ? startsAt + num(v.vote_length) * 1000 : null,
            hideResults: num(v.vote_hide) === 1,
            options: results
              .filter((o) => num(o.vote_id) === id)
              .map((o) => ({
                position: num(o.vote_option_id),
                text: plain(o.vote_option_text, "vote_results", id),
                votes: num(o.vote_result),
              })),
          });
          const people = voters.filter((x) => num(x.vote_id) === id).map((x) => num(x.vote_user_id));
          const known = await tx.users.getMany(people.filter((u) => u > 0));
          await tx.polls.addVoters(id, [...known.keys()]);
          count("polls", "imported");
        }
        await setCheckpoint(tx, "polls", DONE);
      });
    }

    // ── private messages (vanilla phpBB2), in batches ────────────────────────
    if (has("privmsgs"))
      for (let after = (await checkpoint("messages")) ?? 0; after !== DONE; ) {
        const batch = await source.batch("privmsgs", "privmsgs_id", after, batchSize);
        await r.transaction(async (tx) => {
          const ids = batch.map((m) => num(m.privmsgs_id));
          const texts =
            ids.length && has("privmsgs_text")
              ? new Map(
                  (
                    await source.query(
                      `SELECT * FROM {p}privmsgs_text WHERE privmsgs_text_id IN (${ids.map(() => "?").join(",")})`,
                      ids,
                    )
                  ).map((t) => [num(t.privmsgs_text_id), t] as const),
                )
              : new Map<number, Row>();
          const people = await tx.users.getMany(
            batch
              .flatMap((m) => [num(m.privmsgs_from_userid), num(m.privmsgs_to_userid)])
              .filter((u) => u > 0),
          );
          for (const m of batch) {
            count("messages", "read");
            const id = num(m.privmsgs_id);
            const view = legacyMessageView(num(m.privmsgs_type));
            const to = num(m.privmsgs_to_userid);
            const from = num(m.privmsgs_from_userid);
            if (!view || !people.has(to)) {
              count("messages", "skipped");
              issue(
                "orphan-message",
                "privmsgs",
                id,
                view ? `recipient ${to} does not exist` : "unknown message type",
              );
              continue;
            }
            const at = ms(m.privmsgs_date) ?? Date.now();
            const t = texts.get(id);
            await tx.messages.create({
              id,
              senderId: people.has(from) ? from : null,
              recipientId: to,
              subject: plain(m.privmsgs_subject, "privmsgs", id) || "(no subject)",
              source: fromPhpbb2Storage(
                text(t?.privmsgs_text, "privmsgs_text", id),
                plain(t?.privmsgs_bbcode_uid),
              ),
              createdAt: at,
              readAt: view.read ? at : null,
              senderDeleted: !view.sender,
              recipientDeleted: !view.recipient,
            });
            count("messages", "imported");
          }
          after = batch.length < batchSize ? DONE : num(batch.at(-1)!.privmsgs_id);
          await setCheckpoint(tx, "messages", after);
        });
      }

    // ── topic watching (vanilla topics_watch) ────────────────────────────────
    if ((await checkpoint("watches")) !== DONE && has("topics_watch")) {
      const rows = await source.all("topics_watch");
      await r.transaction(async (tx) => {
        const people = await tx.users.getMany(rows.map((w) => num(w.user_id)));
        const topics = await tx.topics.getMany(rows.map((w) => num(w.topic_id)));
        for (const w of rows) {
          count("watches", "read");
          if (!people.has(num(w.user_id)) || !topics.has(num(w.topic_id))) {
            count("watches", "skipped");
            continue;
          }
          await tx.watches.watch(num(w.user_id), num(w.topic_id));
          count("watches", "imported");
        }
        await setCheckpoint(tx, "watches", DONE);
      });
    }

    // ── counters: recomputed, and stale legacy ones reported ─────────────────
    if ((await checkpoint("counters")) !== DONE) {
      for (let after = 0; ; ) {
        const batch = await source.batch("topics", "topic_id", after, batchSize);
        if (!batch.length) break;
        await r.transaction(async (tx) => {
          for (const t of batch)
            if (await tx.topics.get(num(t.topic_id))) await tx.topics.recount(num(t.topic_id));
        });
        after = num(batch.at(-1)!.topic_id);
      }
      await r.transaction(async (tx) => {
        for (const f of forums) {
          const id = num(f.forum_id);
          if (!nodeIds.has(id)) continue;
          const n = await tx.nodes.recount(id);
          if (n.postCount !== num(f.forum_posts) || n.topicCount !== num(f.forum_topics))
            issue(
              "stale-counters",
              "forums",
              id,
              `phpBB2 said ${num(f.forum_topics)} topics/${num(f.forum_posts)} posts, recounted ${n.topicCount}/${n.postCount}`,
            );
        }
        await setCheckpoint(tx, "counters", DONE);
      });
    }

    // ── what the core didn't read ────────────────────────────────────────────
    for (const t of tables) {
      const name = t.slice(source.prefix.length);
      if (t.startsWith(source.prefix) && name === "profile_fields" && oldFields.usedTable) continue;
      const known = ipLogging && name === "logs" ? ["id_log", "user_id", "user_ip", "time"] : USED[name];
      const used = name === "users" && known ? [...known, ...oldFields.usedColumns] : known;
      if (!t.startsWith(source.prefix) || !used) {
        report.notImported.tables.push(t);
        continue;
      }
      const unused = (await source.columns(name)).filter(
        (column) => !used.includes(column) && !(ipLogging && name === "users" && column === "user_ip"),
      );
      if (unused.length) report.notImported.columns[t] = unused;
    }
    report.notImported.tables.sort();
    report.notImported.byOrigin = classifyUnread(report.notImported, source.prefix);

    // ── files the new board needs (copied by the caller) ─────────────────────
    const dir = (key: string, fallback: string) => (plain(config.get(key)) || fallback).replace(/\/+$/, "");
    const smileDir = dir("smilies_path", "images/smiles");
    for (const s of await source.query("SELECT DISTINCT smile_url FROM {p}smilies"))
      if (safeRelativePath(plain(s.smile_url)))
        report.files.push({ from: `${smileDir}/${plain(s.smile_url)}`, to: `smilies/${plain(s.smile_url)}` });
    for (const rk of await source.query("SELECT DISTINCT rank_image FROM {p}ranks WHERE rank_image <> ''")) {
      const stored = legacyRankImage(plain(rk.rank_image));
      if (stored && !stored.startsWith("https://"))
        report.files.push({ from: stored, to: `ranks/${stored}` });
    }
    const avatarDirs: Record<number, string> = {
      1: dir("avatar_path", "images/avatars"),
      3: dir("avatar_gallery_path", "images/avatars/gallery"),
    };
    for (const u of await source.query(
      "SELECT DISTINCT user_avatar, user_avatar_type FROM {p}users WHERE user_avatar_type IN (1, 3) AND user_avatar <> ''",
    )) {
      const stored = legacyAvatar(num(u.user_avatar_type), plain(u.user_avatar));
      if (stored)
        report.files.push({
          from: `${avatarDirs[num(u.user_avatar_type)]}/${plain(u.user_avatar)}`,
          to: `avatars/${stored}`,
        });
    }
  };

  try {
    if (opts.dryRun)
      await repos
        .transaction(async (tx) => {
          await run(tx);
          throw new Rollback();
        })
        .catch((e) => {
          if (!(e instanceof Rollback)) throw e;
        });
    else await run(repos);
  } finally {
    report.durationMs = Date.now() - started;
  }
  return report;
}

/** The report without anything that could identify the board or its people. */
export function anonymise(report: ImportReport): ImportReport {
  // File names can be personal (avatars named after people); only their number stays.
  return {
    ...report,
    settings: {},
    files: report.files.map(() => ({ from: "", to: "" })),
    // An administrator typed the names; the old column says which field it is.
    profileFields: report.profileFields.map((f) => ({ ...f, title: "" })),
  };
}

/** A short human summary for the CLI. */
export function summarise(report: ImportReport): string {
  const lines = [
    `${report.dryRun ? "DRY RUN (nothing written)" : "Imported"} from ${report.source.tables} tables (${report.source.prefix}*) in ${(report.durationMs / 1000).toFixed(1)} s${report.resumed ? ", resumed" : ""}`,
    "",
    ...Object.entries(report.counts).map(
      ([k, c]) =>
        `  ${k.padEnd(14)} ${String(c.imported).padStart(8)} imported${c.skipped ? `, ${c.skipped} skipped` : ""}`,
    ),
    "",
    ...fieldLines(report.profileFields),
    `Text encodings: ${Object.entries(report.charsets)
      .filter(([, n]) => n)
      .map(([k, n]) => `${k} ${n}`)
      .join(", ")}`,
    "",
    "Issues:",
    ...(Object.entries(report.issues).length
      ? Object.entries(report.issues).map(([k, v]) => `  ${k.padEnd(22)} ${v!.count}`)
      : ["  none"]),
    "",
    `Not imported: ${report.notImported.tables.length} tables, ${Object.values(report.notImported.columns).flat().length} columns, ${report.notImported.config.length} config keys (details in the JSON report)`,
    ...originLines(report.notImported.byOrigin),
  ];
  return lines.join("\n");
}

function fieldLines(fields: ImportedField[]): string[] {
  if (!fields.length) return [];
  const seenBy = {
    everyone: "everyone",
    members: "members",
    staff: "the member and staff",
    self: "the member and administrators",
  };
  return [
    "Profile fields made from the old board's (Admin → Profile fields):",
    ...fields.map(
      (f) =>
        `  ${f.title} (${f.source}): ${f.values} values, seen by ${seenBy[f.visibility]}${f.requiredBefore ? "; required on the old board, not here" : ""}`,
    ),
    "",
  ];
}

function originLines(o: UnreadByOrigin | undefined): string[] {
  if (!o) return [];
  const cols = (c: Record<string, string[]>) => Object.values(c).flat().length;
  const lines = [
    `  Przemo features (imported with their packages in the Beta phase, before 1.0): ${o.przemo.tables.length} tables, ${cols(o.przemo.columns)} columns, ${o.przemo.config.length} config keys`,
    `  stock phpBB2/Przemo data nothing needs: ${o.stock.tables.length} tables, ${cols(o.stock.columns)} columns`,
  ];
  if (o.unknown.tables.length || cols(o.unknown.columns))
    lines.push(
      `  NOT from Przemo (another mod's; nothing will import it): ${[
        ...o.unknown.tables,
        ...Object.entries(o.unknown.columns).flatMap(([t, cs]) => cs.map((c) => `${t}.${c}`)),
      ].join(", ")}`,
    );
  else lines.push("  nothing from other mods");
  return lines;
}

/** phpBB2 put "http://" in front of a website without one; what still isn't a link is left out. */
export function legacyWebsite(raw: string): string | null {
  let website = raw.trim();
  if (website && !/^https?:\/\//i.test(website) && /^[^\s"'<>]+$/.test(website))
    website = `http://${website}`;
  return website && website.length <= 200 && /^https?:\/\/[^\s"'<>]+$/i.test(website) ? website : null;
}
