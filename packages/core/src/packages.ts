// SPDX-License-Identifier: AGPL-3.0-or-later
// The package runtime, v0 (M2 slice 3; PACKAGES.md, ADR 0003, ADR 0019). A package declares
// what it adds (capabilities with default role grants, settings, migrations) and, when set
// up, how it takes part (events, listing decorations, slots). Packages are installed with
// the image; which ones are *enabled* is a board setting, read on every call, so enabling or
// disabling one applies to a running board within seconds. This is the first-party API: the
// SDK that third parties build on is frozen in M4, shaped by these packages.

import { enabledExtensionsSetting, enabledPackagesSetting, THEME_IDS } from "./core-settings.ts";
import type { Permissions } from "./domain/core-permissions.ts";
import type { ContentHooks } from "./domain/hooks.ts";
import type { CapabilityDef, Viewer } from "./domain/permissions.ts";
import type { Repositories, SearchDocument, SearchFilter } from "./domain/ports.ts";
import type {
  Effect,
  Id,
  Millis,
  Node,
  Poll,
  Post,
  PrivateMessage,
  Session,
  Topic,
  User,
} from "./domain/types.ts";
import type { Logger } from "./log.ts";
import type { ChannelDef, Channels } from "./platform/channels.ts";
import type { CollectionDef, Collections } from "./platform/collections.ts";
import type { CounterDef, Counters } from "./platform/counters.ts";
import type { FieldDef, Fields } from "./platform/fields.ts";
import type { PreferenceDef } from "./platform/preferences.ts";
import type { SettingDef, Settings } from "./settings.ts";

export type PackageKey = string;

/** Extension point #9 and the content lifecycle, as events after the fact. */
export interface BoardEvents {
  "auth.signedIn": { actor: User; now: Millis };
  "topic.created": { topic: Topic; post: Post; actor: User };
  "post.created": { topic: Topic; post: Post; actor: User };
  "post.edited": { topic: Topic; post: Post; actor: User };
  "post.deleted": { topic: Topic; post: Post; actor: User; topicDeleted: boolean };
  /** A member voted in a topic's poll (#137); which option isn't said, as the core doesn't keep it. */
  "poll.voted": { topic: Topic; poll: Poll; actor: User };
  /** A private message went out (ADR 0035): ids only, never the text. */
  "message.sent": { messageId: Id; conversationId: Id; senderId: Id; recipientId: Id };
  "topic.viewed": { topic: Topic; viewer: Viewer; lastPostAt: number | null };
  "moderation.action": { action: string; topicId: Id; actor: User; reason: string };
}
export type BoardEvent = keyof BoardEvents;

/** Extension point #2: what a package adds to a row of a topic or forum list. */
export interface Decoration {
  /** Small labels next to the title; `label` is a message id. */
  badges?: { key: string; label: string }[];
  /** CSS classes on the row, from the package's namespace (e.g. `pm-unread`). */
  classes?: string[];
}

/**
 * Slots: places in the core pages where packages add something. Contributions are data, not
 * markup (the core renders them), so a package can't break a page's accessibility or CSP.
 */
export type SlotName =
  | "topic.afterPosts"
  | "post.actions"
  | "message.actions"
  | "header.badges"
  | "forum.tools";
export type SlotItem =
  | { kind: "link"; key: string; label: string; href: string; count?: number }
  | {
      kind: "form";
      key: string;
      heading: string;
      action: string;
      fields: {
        name: string;
        label: string;
        /** "editor" is the core's post editor (#228), for the text of a post. */
        type: "editor" | "textarea" | "text" | "hidden";
        value?: string;
        required?: boolean;
      }[];
      submit: string;
    };
export interface SlotArgs {
  viewer: Viewer;
  perms: Permissions;
  user: User | null;
  topic?: Topic;
  node?: Node;
  post?: Post;
  /** "message.actions": a private message the viewer has just read, or wrote. */
  message?: PrivateMessage;
}

export interface PackageContext {
  repos: Repositories;
  /** The query builder (Kysely, snake_case), for the package's own tables. Typed by the package. */
  db: unknown;
  settings: Settings;
  log: Logger;
  isEnabled(key: PackageKey): boolean;
  /** Platform services (PLATFORM-SERVICES.md): the package's own declarations live here. */
  fields: Fields;
  collections: Collections;
  channels: Channels;
  counters: Counters;
}

export interface LoginAttempt {
  /** Normalized identifier, including when there is no matching account. */
  identifier: string;
  ip: string;
  now: number;
}

export type PackagePasswordPolicy = (
  password: string,
  user: Pick<User, "username" | "email">,
) => string | undefined;

export interface PackageAuth {
  /** Milliseconds to wait before retrying. */
  beforeLogin?(attempt: LoginAttempt): Promise<number> | number;
  afterLoginFailure?(attempt: LoginAttempt): Promise<void> | void;
  afterLoginSuccess?(attempt: LoginAttempt): Promise<void> | void;
  passwordPolicy?: PackagePasswordPolicy;
  /** Synchronous check over the existing session and request metadata. */
  validateSession?(session: Session, ip: string): boolean;
}

export interface RenderReader {
  topic: Topic;
  node: Node;
  perms: Permissions;
}

export interface RenderHole {
  tag: string;
  key: string;
  /** Evaluate reader facts once for all occurrences of the hole on the topic page. */
  reveal(reader: RenderReader): boolean | Promise<boolean>;
}

export interface RequestContext {
  via: "web" | "api" | "federation" | "cli" | "job";
  locale: string;
  timezone: string | null;
  ip?: string;
  userAgent?: string;
  sessionId?: string;
}

export type PersonalRequestField = "ip" | "userAgent" | "sessionId";

export interface PackageSearch {
  /** Bump when a package changes an indexed field or exclusion. */
  version: number;
  omitTags?: readonly string[];
  /** Public text fields, batched over already-visible documents. Core sanitizes them before indexing. */
  fields?(
    documents: readonly SearchDocument[],
    tx: Repositories,
  ): Promise<ReadonlyMap<Id, { title?: string; body?: string }>>;
  filters?(params: URLSearchParams): readonly SearchFilter[];
}

export interface PackageRuntime {
  /** EP #13: account export and erasure, including while the package is disabled. */
  privacy?: {
    export(userId: Id): Promise<unknown>;
    erase(userId: Id, tx: Repositories): Promise<void>;
  };
  search?: PackageSearch;
  renderHoles?: readonly RenderHole[];
  auth?: PackageAuth;
  /** Extension points #3 (lifecycle) and #5 (access) on the posting commands. */
  content?: ContentHooks;
  on?: {
    [E in BoardEvent]?: (event: BoardEvents[E], request?: RequestContext) => Promise<void> | void;
  };
  decorateTopics?(viewer: Viewer, topics: Topic[]): Promise<Map<Id, Decoration>>;
  decorateForums?(viewer: Viewer, nodes: Node[]): Promise<Map<Id, Decoration>>;
  slots?: { [S in SlotName]?: (args: SlotArgs) => Promise<SlotItem[]> | SlotItem[] };
  /**
   * The per-post slot for a whole page of posts at once (batch-first: one query per page,
   * not per post). Items are added after the per-post `slots["post.actions"]` ones.
   */
  postActions?(args: Omit<SlotArgs, "post">, posts: Post[]): Promise<Map<Id, SlotItem[]>>;
  /** Scheduled housekeeping (retention); returns how many rows it removed. */
  housekeeping?(now: Millis): Promise<number>;
}

export interface PackageDefinition {
  /** kebab-case, matching PACKAGES.md (e.g. `unread-tracking`). */
  key: PackageKey;
  name: string;
  description: string;
  /** PACKAGES.md: 1 add-on, 2 module. */
  tier: 1 | 2;
  version: string;
  /** Capabilities with their default effect per built-in role (merged into those roles). */
  capabilities?: (CapabilityDef & { roles?: Record<string, Effect> })[];
  settings?: SettingDef<unknown>[];
  /** EP-1a private topic states: excluded from ordinary reads, counts, and search. */
  privateTopicStates?: readonly string[];
  personalData?: { purpose: string } & (
    | { reads?: never; retentionDays?: never }
    | { reads: readonly PersonalRequestField[]; retentionDays: number }
  );
  /** Platform services (M2b slice 10), keys prefixed with the package key. */
  preferences?: PreferenceDef<unknown>[];
  fields?: FieldDef<unknown>[];
  // biome-ignore lint/suspicious/noExplicitAny: each collection has its own document type
  collections?: CollectionDef<any>[];
  channels?: ChannelDef[];
  counters?: CounterDef[];
  /**
   * Kysely migrations (real snake_case names, table names prefixed `pm_`), run for every
   * installed package, enabled or not, so enabling one later needs no migration step.
   */
  migrations?(dialect: "sqlite" | "pg"): Record<string, { up(db: never): Promise<void> }>;
  setup?(ctx: PackageContext): PackageRuntime | Promise<PackageRuntime>;
}

/** Distribution profiles (PACKAGES.md §5, ADR 0019). */
export const PROFILES = {
  vanilla: [] as PackageKey[],
  essentials: [
    "quick-reply",
    "reports",
    "unread-tracking",
    "revisions",
    "edit-policy",
    "login-security",
    "hide-until-reply",
  ] as PackageKey[],
  przemo: [
    "quick-reply",
    "reports",
    "unread-tracking",
    "revisions",
    "edit-policy",
    "login-security",
    "trash-bin",
    "hide-until-reply",
    "ip-logging",
  ] as PackageKey[],
} as const;
export type ProfileName = keyof typeof PROFILES;

export type ExtensionKind = "package" | "theme";

/**
 * An extension's id in the enabled list: its kind and key, e.g. `theme:modern` (ADR 0026), and
 * for one from the data volume the digest of the files an admin enabled (ADR 0028).
 */
export const extensionId = (kind: ExtensionKind, key: string, digest?: string) =>
  `${kind}:${key}${digest ? `@${digest}` : ""}`;

/** True while no admin has switched an extension: packages follow the profile (ADR 0019). */
export function followsProfile(settings: Settings): boolean {
  return settings.get(enabledExtensionsSetting) === null && settings.get(enabledPackagesSetting) === null;
}

/**
 * The enabled extensions, as ids (ADR 0026): the board's list once an admin has switched one,
 * else the profile's packages and every built-in theme. A board that only has the package list
 * from before #186 keeps it, with every built-in theme on.
 */
export function enabledExtensions(settings: Settings, profile: ProfileName): Set<string> {
  const list = settings.get(enabledExtensionsSetting);
  if (list) return new Set(list);
  return new Set([
    ...(settings.get(enabledPackagesSetting) ?? PROFILES[profile]).map((key) => extensionId("package", key)),
    ...THEME_IDS.map((id) => extensionId("theme", id)),
  ]);
}

/** The installed packages that are enabled. */
export function enabledPackages(installed: PackageDefinition[], enabled: Set<string>): Set<PackageKey> {
  return new Set(installed.map((p) => p.key).filter((key) => enabled.has(extensionId("package", key))));
}

/** Capability grants packages add to the built-in roles, by role key. */
export function packageRoleGrants(installed: PackageDefinition[]): Record<string, Record<string, Effect>> {
  const out: Record<string, Record<string, Effect>> = {};
  for (const p of installed)
    for (const c of p.capabilities ?? [])
      for (const [role, effect] of Object.entries(c.roles ?? {})) {
        out[role] ??= {};
        out[role][c.key] = effect;
      }
  return out;
}
