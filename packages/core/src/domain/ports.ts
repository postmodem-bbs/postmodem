// SPDX-License-Identifier: AGPL-3.0-or-later
// Repository ports: what the core needs from storage. Implemented once in @postmodem/db
// for SQLite and Postgres (ADR 0013). E-mail tokens arrive with mail (slice 4b).

import type { NewProfileField, ProfileField } from "./profile-field.ts";
import type {
  AuditEntry,
  Ban,
  Conversation,
  Effect,
  EmailTokenPurpose,
  Grant,
  Group,
  Id,
  Invite,
  Job,
  MarkupFormat,
  Membership,
  Millis,
  Node,
  NodeKind,
  Poll,
  Post,
  PostOptions,
  PrivateMessage,
  Rank,
  Role,
  Session,
  Smiley,
  Subject,
  Topic,
  TopicType,
  User,
  UserStatus,
  VisibilityState,
} from "./types.ts";

export interface PageRequest {
  page: number; // 1-based
  perPage: number;
}
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  perPage: number;
  pages: number;
}

/** `id` may be given to keep a legacy id (importer); otherwise it's assigned. */
type WithOptionalId<T> = Omit<T, "id"> & { id?: Id };

export interface NewNode {
  id?: Id;
  parentId: Id | null;
  kind: NodeKind;
  title: string;
  slug?: string;
  description?: string;
  linkUrl?: string | null;
  position?: number;
  locked?: boolean;
  createdAt?: Millis;
}

export interface NodeRepository {
  create(input: NewNode): Promise<Node>;
  get(id: Id): Promise<Node | undefined>;
  bySlug(slug: string): Promise<Node | undefined>;
  /** Direct children ordered by position, then id. `null` = top level. */
  children(parentId: Id | null): Promise<Node[]>;
  /** Whole tree, ordered so that every node follows its parent (depth-first by position). */
  tree(): Promise<Node[]>;
  /** Node and all descendants. */
  subtree(id: Id): Promise<Node[]>;
  /** Re-parents a node with its whole subtree; refuses cycles. */
  move(id: Id, newParentId: Id | null, position?: number): Promise<Node>;
  update(
    id: Id,
    patch: Partial<Pick<Node, "title" | "description" | "position" | "locked" | "linkUrl">>,
  ): Promise<Node>;
  /** Recomputes topic/post counts and last post from public content (fixes stale legacy counters). */
  recount(id: Id): Promise<Node>;
  /** Deletes a node with no children and no topics (of any visibility); false otherwise. */
  removeEmpty(id: Id): Promise<boolean>;
  /** A new public post in the node (and a new topic, if `topic`): counts and last post, no recount. */
  notePost(id: Id, post: { id: Id; topic: boolean }): Promise<void>;
}

export interface NewTopic {
  id?: Id;
  nodeId: Id;
  title: string;
  slug?: string;
  authorId: Id | null;
  authorName?: string;
  type?: TopicType;
  locked?: boolean;
  movedToTopicId?: Id | null;
  viewCount?: number;
  visibility?: VisibilityState;
  createdAt?: Millis;
}

export interface TopicRepository {
  create(input: NewTopic): Promise<Topic>;
  get(id: Id, options?: { forUpdate?: boolean }): Promise<Topic | undefined>;
  getMany(ids: Id[]): Promise<Map<Id, Topic>>;
  bySlug(slug: string): Promise<Topic | undefined>;
  /** Changes the title and slug; the old slug keeps resolving through slug_history. */
  rename(id: Id, title: string): Promise<Topic>;
  setType(id: Id, type: TopicType): Promise<void>;
  setVisibility(id: Id, visibility: VisibilityState): Promise<void>;
  setLocked(id: Id, locked: boolean): Promise<void>;
  /** Turns the topic into a "moved" shadow of another (its old links then lead there). */
  markMoved(id: Id, targetId: Id): Promise<void>;
  /** Moves the topic and its posts to another node (counters: recount both nodes). */
  moveTo(id: Id, nodeId: Id): Promise<void>;
  /** A new public post in the topic: reply count, first/last post and activity, without a recount. */
  notePost(id: Id, post: { id: Id; createdAt: Millis; first: boolean }): Promise<void>;
  /** Announcements, then stickies, then the rest; each by most recent activity. */
  listByNode(nodeId: Id, page: PageRequest, opts?: { visibility?: VisibilityState[] }): Promise<Page<Topic>>;
  /** Public topics a user started in the given nodes, newest first (profiles). */
  recentByAuthor(authorId: Id, nodeIds: Id[], limit: number): Promise<Topic[]>;
  /** Public topics nobody has answered in the given nodes, the latest activity first (#143). */
  unanswered(nodeIds: Id[], limit: number): Promise<Topic[]>;
  /** Public topics with a public post at or after `since`, the latest activity first (#143). */
  activeSince(nodeIds: Id[], since: Millis, limit: number): Promise<Topic[]>;
  /** Recomputes reply count, first/last post and last activity from posts. */
  recount(id: Id): Promise<Topic>;
  /**
   * Bulk insert with explicit ids (importers). Slugs are `<title-slug>-<id>`; counters stay
   * zero until `recount`.
   */
  insertMany(rows: (NewTopic & { id: Id })[]): Promise<void>;
  addViews(id: Id, n: number): Promise<void>;
  /** What pruning would take (#145), oldest activity first; `posts` counts their public posts. */
  prunable(which: PrunableTopics, page: PageRequest): Promise<Page<Topic> & { posts: number }>;
  /** Up to `limit` of the same topics by id, locked until the transaction ends (Postgres). */
  takePrunable(which: PrunableTopics, limit: number): Promise<Topic[]>;
}

/**
 * Public topics of type "normal" in the forum itself, without a poll, whose last post is older than
 * `before` (#145).
 */
export interface PrunableTopics {
  nodeId: Id;
  before: Millis;
  /** Only topics last changed (`updatedAt`) before this moment: when the admin's list was made. */
  unchangedSince?: Millis;
}

export interface NewPost extends Partial<PostOptions> {
  id?: Id;
  topicId: Id;
  authorId: Id | null;
  authorName?: string;
  subject?: string;
  source: string;
  format: MarkupFormat;
  visibility?: VisibilityState;
  createdAt?: Millis;
  editedAt?: Millis | null;
  editCount?: number;
}

export interface PostRepository {
  create(input: NewPost): Promise<Post>;
  get(id: Id): Promise<Post | undefined>;
  getMany(ids: Id[], options?: { forUpdate?: boolean }): Promise<Map<Id, Post>>;
  /** Oldest first, as a classic board reads. */
  listByTopic(topicId: Id, page: PageRequest, opts?: { visibility?: VisibilityState[] }): Promise<Page<Post>>;
  /** 0-based position of a post within its topic (for `?p=` permalinks to the right page). */
  positionInTopic(postId: Id): Promise<number | undefined>;
  /** Public posts in a topic from `since` on, not by `exceptAuthor`: the first one and how many. */
  newSince(topicId: Id, since: Millis, exceptAuthor: Id): Promise<{ first: Id | null; count: number }>;
  /** With `of`, only while the post still has the text and switches the HTML was made from. */
  setRendered(
    id: Id,
    html: string,
    renderVersion: number,
    of?: Pick<Post, "source" | "bbcode" | "smilies">,
  ): Promise<void>;
  hasReply(topicId: Id, authorId: Id, firstPostId: Id): Promise<boolean>;
  /** New text (and subject); the cached HTML is dropped so the next read renders it again. */
  edit(
    id: Id,
    patch: {
      source: string;
      subject?: string;
      editedAt: Millis | null;
      editCount: number;
    } & Partial<PostOptions>,
  ): Promise<Post>;
  setVisibility(id: Id, visibility: VisibilityState): Promise<void>;
  /** Moves posts into another topic (split, merge); counters: recount both topics. */
  moveTo(postIds: Id[], topicId: Id): Promise<void>;
  /** A member's posts by id, after `afterId` (data export, account deletion). */
  byAuthor(authorId: Id, afterId: Id, limit: number): Promise<Post[]>;
  /** Posts and topics of a deleted member keep their place, credited to `name` (phpBB2). */
  anonymiseAuthor(authorId: Id, name: string): Promise<void>;
  /** Posts by id, after `afterId` (bulk jobs such as rebuilding the search index). */
  batchAfter(afterId: Id, limit: number): Promise<Post[]>;
  /** Every post of a topic, any visibility, oldest first (moderation). */
  allInTopic(topicId: Id): Promise<Post[]>;
  /** When the user last posted (flood interval). */
  lastByAuthor(authorId: Id): Promise<Millis | undefined>;
  /** What a list of posts is ordered by, without their texts (#143). */
  headings(ids: Id[]): Promise<{ id: Id; subject: string; author: string }[]>;
  /** The topic's latest public posts, newest first (the topic review under the reply form). */
  latestInTopic(topicId: Id, limit: number): Promise<Post[]>;
  /** Bulk insert with explicit ids and node (importers); no per-row lookups. */
  insertMany(rows: (NewPost & { id: Id; nodeId: Id })[]): Promise<void>;
}

export interface NewUser {
  id?: Id;
  username: string;
  email: string | null;
  origin?: string;
  status?: UserStatus;
  createdAt?: Millis;
  lastSeenAt?: Millis | null;
  postCount?: number;
  rankId?: Id | null;
  signatureSource?: string;
  signatureFormat?: MarkupFormat;
  avatar?: string | null;
  locale?: string | null;
  timezone?: string | null;
  rulesVersion?: number | null;
  rulesAcceptedAt?: Millis | null;
  confirmedAge?: number | null;
  ageConfirmedAt?: Millis | null;
  notifyPm?: boolean;
  allowEmail?: boolean;
  autoWatch?: boolean;
}

export interface UserRepository {
  create(input: NewUser): Promise<User>;
  /** How many members use this avatar: an uploaded file goes only when none do (#131). */
  countWithAvatar(avatar: string): Promise<number>;
  /** Takes this avatar away from every member who uses it (a deleted gallery image). */
  clearAvatar(avatar: string): Promise<number>;
  get(id: Id, options?: { forUpdate: boolean }): Promise<User | undefined>;
  getMany(ids: Id[]): Promise<Map<Id, User>>;
  byUsername(username: string): Promise<User | undefined>;
  /** The local users with these names (in any case), by `nameKey()`. */
  byUsernames(usernames: string[]): Promise<Map<string, User>>;
  /** Active local members whose names start so (by `nameKey()`), the most active first. */
  named(start: string, limit: number): Promise<User[]>;
  bySlug(slug: string): Promise<User | undefined>;
  /** A local user whose name looks the same (same `skeleton()`), if any. */
  lookalike(username: string): Promise<User | undefined>;
  byEmail(email: string): Promise<User | undefined>;
  update(id: Id, patch: Partial<Omit<User, "id" | "usernameKey" | "createdAt">>): Promise<User>;
  /**
   * Records that the member opened a page or signed in. After more than `gap` ms away this starts a new visit, and
   * `lastVisitAt` becomes the end of the one before. One statement, so devices and replicas can't
   * move it twice. Returns both times as they are now; undefined if there is no such member.
   */
  seen(id: Id, now: Millis, gap: Millis): Promise<Pick<User, "lastSeenAt" | "lastVisitAt"> | undefined>;
  adjustPostCount(id: Id, by: number): Promise<void>;
  /**
   * Active local members for the member list, in one of its orders or by a sortable profile
   * field (#144, `sortColumn`): members without a value come last either way.
   */
  list(q: {
    sort: "joined" | "username" | "posts" | MemberFieldSort;
    order: "asc" | "desc";
    page: PageRequest;
  }): Promise<Page<User>>;
  count(): Promise<number>;
  newest(): Promise<User | undefined>;
}

/** A member-list order by a profile field: its key and the typed column holding its values. */
export interface MemberFieldSort {
  field: string;
  column: "vText" | "vInt";
}

export type PasswordScheme = "argon2id" | "phpbb2-md5" | "phpass";
export interface Credential {
  userId: Id;
  scheme: PasswordScheme;
  hash: string;
  updatedAt: Millis;
}
export interface CredentialRepository {
  get(userId: Id): Promise<Credential | undefined>;
  set(userId: Id, scheme: PasswordScheme, hash: string): Promise<void>;
  /** Deletes the password; the user can only get in again through a password reset. */
  remove(userId: Id): Promise<void>;
  /**
   * Users still on a legacy hash (phpBB2 MD5, phpass) who haven't signed in since `before`
   * (imported accounts that never signed in count as never seen).
   */
  legacyUnusedSince(before: Millis): Promise<{ userId: Id; scheme: PasswordScheme }[]>;
}

export interface SessionRepository {
  create(session: Session): Promise<void>;
  get(id: string): Promise<Session | undefined>;
  /** Slides the idle window: records activity and the new expiry. */
  touch(id: string, lastSeenAt: Millis, expiresAt: Millis): Promise<void>;
  remove(id: string): Promise<void>;
  /** Signs a user out everywhere (optionally keeping one session). Returns how many ended. */
  removeForUser(userId: Id, keep?: string): Promise<number>;
  listForUser(userId: Id): Promise<Session[]>;
  /** Users with an unexpired session used since `since` (who's online), most recent first. */
  activeUserIds(since: Millis, now: Millis): Promise<Id[]>;
  purgeExpired(now: Millis): Promise<number>;
}

/** What who's online says a member is looking at (ADR 0033). Anything not listed is "other". */
export const PLACES = [
  "index",
  "forum",
  "topic",
  "search",
  "members",
  "groups",
  "faq",
  "profile",
  "online",
  "other",
] as const;
/** `id` is set for a forum and a topic only. */
export type Place = { kind: (typeof PLACES)[number]; id: Id | null };

/** Who's online: the last page of each session, guests as keyed hashes, the record (ADR 0033). */
export interface OnlineRepository {
  /** Members, hidden members and guests seen since; the same numbers for every viewer. */
  summary(
    since: Millis,
    now: Millis,
  ): Promise<{
    /** Without the hidden ones. */
    members: number;
    hidden: number;
    guests: number;
    record: { total: number; at: Millis } | null;
  }>;
  /**
   * Those this viewer may see named, most recent first: hidden members only for `seeHidden`, or
   * as the viewer's own row. `total` counts them all, whatever the offset.
   */
  members(q: {
    since: Millis;
    now: Millis;
    viewer: Id | null;
    seeHidden: boolean;
    offset: number;
    limit: number;
  }): Promise<{
    total: number;
    items: { user: { id: Id; slug: string; username: string }; hidden: boolean; seenAt: Millis }[];
  }>;
  /** The last page each member opened, on any session: one touched in the background says nothing. */
  places(userIds: Id[], since: Millis, now: Millis): Promise<Map<Id, Place>>;
  /** The last page of each of a member's sessions that has one, by session id (data export). */
  lastPages(userId: Id): Promise<Map<string, { place: Place; at: Millis }>>;
  /** Never brings an ended session back, nor replaces a newer place. */
  saveMembers(rows: { sessionId: string; place: Place; at: Millis }[]): Promise<void>;
  /** `present: false` once the visitor signed in. The later event wins, in any order. */
  saveGuests(rows: { id: string; at: Millis; present: boolean }[]): Promise<void>;
  /** Atomic: changes nothing unless the total is higher. */
  raiseRecord(total: number, at: Millis): Promise<void>;
  /** Deletes guests and clears places last seen before this time. Returns how many. */
  forget(before: Millis): Promise<number>;
}

export interface JobRepository {
  enqueue(type: string, payload: unknown, opts?: { runAt?: Millis; maxAttempts?: number }): Promise<Id>;
  /**
   * Atomically takes the oldest due job of these types (or one whose lease ran out) for
   * `workerId` until `now + leaseMs`. Safe with many workers on SQLite and Postgres.
   */
  claim(types: string[], workerId: string, now: Millis, leaseMs: number): Promise<Job | undefined>;
  /** Marks a job done and drops its payload (payloads may hold one-time links). */
  complete(id: Id, now: Millis): Promise<void>;
  /** Records a failed attempt: retried at `retryAt`, or failed for good (payload dropped) when null. */
  fail(id: Id, error: string, now: Millis, retryAt: Millis | null): Promise<void>;
  get(id: Id): Promise<Job | undefined>;
  /** Removes done/failed jobs finished before this time. */
  purgeFinished(before: Millis): Promise<number>;
}

export interface EmailTokenRepository {
  create(t: {
    userId: Id;
    purpose: EmailTokenPurpose;
    tokenHash: string;
    targetEmail?: string;
    expiresAt: Millis;
    createdAt: Millis;
  }): Promise<void>;
  /** The user a live (unused, unexpired) token belongs to, without using it. */
  peek(
    tokenHash: string,
    purpose: EmailTokenPurpose,
    now: Millis,
  ): Promise<{ userId: Id; targetEmail: string | null } | undefined>;
  /** Uses a live token exactly once; concurrent attempts get undefined. */
  consume(tokenHash: string, purpose: EmailTokenPurpose, now: Millis): Promise<Id | undefined>;
  /** Invalidates every live token of this purpose for the user (e.g. after a reset). */
  revoke(userId: Id, purpose: EmailTokenPurpose, now: Millis): Promise<void>;
  /** When the user's newest token of this purpose was issued, for resend limits. */
  lastIssued(userId: Id, purpose: EmailTokenPurpose): Promise<Millis | undefined>;
  purgeExpired(now: Millis): Promise<number>;
}

/** Shared store for core/auth Throttle, so every replica sees the same counts. */
export interface ThrottleRepository {
  get(key: string): Promise<{ failures: number; last: Millis } | undefined>;
  put(key: string, failures: number, last: Millis): Promise<void>;
  increment(key: string, now: Millis, windowMs: Millis): Promise<void>;
  remove(key: string): Promise<void>;
  purge(before: Millis): Promise<number>;
}

export interface GroupRepository {
  create(
    input: WithOptionalId<Omit<Group, "nameKey" | "createdAt">> & { createdAt?: Millis },
  ): Promise<Group>;
  get(id: Id): Promise<Group | undefined>;
  byName(name: string): Promise<Group | undefined>;
  /** Every group, by name. */
  all(): Promise<Group[]>;
  addMember(m: Membership): Promise<void>;
  /** Adds someone who isn't in the group in any way yet; false if they are. */
  addNew(m: Membership): Promise<boolean>;
  /** Accepts a request; false if there is none (any more). */
  approve(groupId: Id, userId: Id): Promise<boolean>;
  /** With `only`, just while the membership is still like that. False if nothing was removed. */
  removeMember(groupId: Id, userId: Id, only?: Pick<Membership, "role" | "pending">): Promise<boolean>;
  membership(groupId: Id, userId: Id): Promise<Membership | undefined>;
  /** A member's groups, requests included. */
  membershipsOf(userId: Id): Promise<Membership[]>;
  /** How many members and requests each group has; groups with neither are left out. */
  counts(): Promise<Map<Id, { members: number; pending: number }>>;
  /** Members or requests by name, one page at a time. */
  roster(
    groupId: Id,
    of: { pending: boolean; role?: Membership["role"] },
    page: PageRequest,
  ): Promise<Page<{ user: User; role: Membership["role"] }>>;
  update(id: Id, patch: Partial<Pick<Group, "kind" | "description">>): Promise<void>;
  members(groupId: Id): Promise<Membership[]>;
  /** Approved memberships only. */
  groupsOf(userId: Id): Promise<Id[]>;
  removeAllFor(userId: Id): Promise<void>;
}

export interface RoleRepository {
  /** Create or replace a role by key (capabilities replaced wholesale). */
  upsert(role: {
    key: string;
    name: string;
    builtin: boolean;
    capabilities: Record<string, Effect>;
  }): Promise<Role>;
  byKey(key: string): Promise<Role | undefined>;
  get(id: Id): Promise<Role | undefined>;
  all(): Promise<Role[]>;
}

export interface GrantRepository {
  create(roleId: Id, subject: Subject, nodeId: Id | null): Promise<Grant>;
  remove(id: Id): Promise<void>;
  /** Grants scoped to any of these nodes (pass null for board-wide grants). */
  forScopes(nodeIds: (Id | null)[]): Promise<Grant[]>;
  all(): Promise<Grant[]>;
}

export interface LegacyIdRepository {
  set(source: string, kind: string, legacyId: string, newId: Id): Promise<void>;
  get(source: string, kind: string, legacyId: string): Promise<Id | undefined>;
  /** Every mapping of one kind, from any source (small kinds only, e.g. categories). */
  list(kind: string): Promise<{ source: string; legacyId: string; newId: Id }[]>;
}

export interface SlugHistoryRepository {
  record(kind: "node" | "topic" | "user", slug: string, entityId: Id): Promise<void>;
  resolve(kind: "node" | "topic" | "user", slug: string): Promise<Id | undefined>;
}

export interface AuditLog {
  append(entry: Omit<AuditEntry, "id" | "at"> & { at?: Millis }): Promise<void>;
  recent(limit: number): Promise<AuditEntry[]>;
}

export interface RankRepository {
  create(rank: WithOptionalId<Rank>): Promise<Rank>;
  all(): Promise<Rank[]>;
  get(id: Id): Promise<Rank | undefined>;
  update(id: Id, patch: Partial<Omit<Rank, "id">>): Promise<Rank | undefined>;
  /** Deletes the rank; members it was given to fall back to their post-count rank. */
  delete(id: Id): Promise<void>;
  /** How many members were given each special rank. */
  memberCounts(): Promise<Map<Id, number>>;
}

export interface SmileyRepository {
  /** Refuses a code that is already taken. */
  create(smiley: WithOptionalId<Smiley>): Promise<Smiley>;
  /** In the order the board shows them. */
  all(): Promise<Smiley[]>;
  update(id: Id, patch: Partial<Omit<Smiley, "id">>): Promise<void>;
  delete(id: Id): Promise<void>;
  deleteAll(): Promise<void>;
}

export interface PollRepository {
  /** One poll per topic; `id` may keep the legacy vote_id. */
  create(poll: Omit<Poll, "id" | "voterCount"> & { id?: Id }): Promise<Poll>;
  forTopic(topicId: Id): Promise<Poll | undefined>;
  /** Who voted (so nobody votes twice); ignores repeats. The importer brings phpBB2's voters. */
  addVoters(pollId: Id, userIds: Id[]): Promise<void>;
  /** Which of these topics have a poll (phpBB2's "Poll:" in topic lists). */
  topicsWithPolls(topicIds: Id[]): Promise<Set<Id>>;
  hasVoted(pollId: Id, userId: Id): Promise<boolean>;
  /**
   * One vote: records the voter and counts the option, together. False, and nothing counted,
   * when the member had already voted or the option doesn't exist (vanilla phpBB2 doesn't
   * keep who chose which option).
   */
  castVote(pollId: Id, userId: Id, position: number): Promise<boolean>;
  /**
   * Changes the question, the end and the options. Options with a `position` keep it (and their
   * votes); those without get a new one, never used before in this poll; options left out are
   * removed with their votes. Positions are never renumbered (#137).
   */
  update(
    pollId: Id,
    change: { question: string; endsAt: Millis | null; options: { position?: number; text: string }[] },
  ): Promise<void>;
  setEnd(pollId: Id, endsAt: Millis | null): Promise<void>;
  /** Deletes the poll with its options and voters. */
  remove(pollId: Id): Promise<void>;
}

export interface BanRepository {
  create(ban: Omit<Ban, "id" | "createdAt"> & { createdAt?: Millis }): Promise<Ban>;
  remove(id: Id): Promise<void>;
  /** Unexpired bans, newest first. */
  active(now: Millis): Promise<Ban[]>;
}

/** A conversation as one member's list shows it. */
export interface ConversationRow {
  conversation: Conversation;
  archived: boolean;
  /** The latest message this member sees. null only until the start-up job has repaired the row. */
  last: PrivateMessage | null;
  lastAt: Millis;
  /** Messages they haven't read. */
  unread: number;
  /** Where the list leads: their first unread message, else the latest. */
  openAt: Id | null;
  /** The newest message id they see: archiving and deleting go no further than this. */
  upTo: Id;
}

/** A conversation as a page showed it: messages that came after `upTo` aren't touched. */
export interface ShownConversation {
  id: Id;
  upTo: Id;
}

/**
 * Private conversations (ADR 0035). Everything takes the member asking and answers only from what
 * they still see. What changes a conversation locks it and brings both sides in line, in one
 * transaction; lock order: members by id, then conversations by id.
 */
export interface PrivateMessageRepository {
  /** A new conversation with its first message. */
  start(m: {
    starterId: Id | null;
    otherId: Id;
    board?: boolean;
    subject: string;
    source: string;
    createdAt: Millis;
    readAt?: Millis | null;
  }): Promise<{ conversation: Conversation; message: PrivateMessage }>;
  /** Another message; `first`: the recipient had nothing unread here. Back to both inboxes. */
  reply(m: {
    conversationId: Id;
    senderId: Id;
    recipientId: Id;
    source: string;
    createdAt: Millis;
    readAt?: Millis | null;
  }): Promise<{ message: PrivateMessage; first: boolean }>;
  /** The conversation, if the member sees anything of it. `lock`: until the transaction ends. */
  conversation(id: Id, userId: Id, options?: { lock?: boolean }): Promise<Conversation | undefined>;
  /** A message the member still sees. */
  get(id: Id, userId: Id): Promise<PrivateMessage | undefined>;
  /** That message and up to `before` earlier ones they see, oldest first. */
  context(id: Id, userId: Id, before: number): Promise<PrivateMessage[]>;
  isArchived(id: Id, userId: Id): Promise<boolean>;
  list(userId: Id, archived: boolean, page: PageRequest): Promise<Page<ConversationRow>>;
  /** 0-based position of a message among those the member sees in its conversation. */
  position(message: PrivateMessage, userId: Id): Promise<number>;
  /**
   * A page of a conversation, oldest first. Marks what the member receives on it as read *first*
   * and returns only messages so marked: nobody reads a text that changes afterwards. `fresh`:
   * the ones this call marked.
   */
  open(
    conversationId: Id,
    userId: Id,
    page: PageRequest,
    now: Millis,
  ): Promise<Page<PrivateMessage> & { fresh: Set<Id>; upTo: Id }>;
  /**
   * New text, only while the recipient hasn't read it: false when too late. The subject changes
   * with it only while this is the conversation's one message.
   */
  edit(
    id: Id,
    senderId: Id,
    change: { source: string; subject?: string; editedAt: Millis },
  ): Promise<boolean>;
  /** Whether the author's edit form offers the subject: nothing else is in the conversation. */
  isOnly(id: Id): Promise<boolean>;
  /** Takes an unread message back for both. "gone": the conversation went with it. */
  withdraw(id: Id, senderId: Id): Promise<"withdrawn" | "gone" | false>;
  /** Returns the ids that changed; one with a newer message isn't archived. */
  setArchived(userId: Id, shown: ShownConversation[], archived: boolean): Promise<Id[]>;
  /**
   * Deletes the member's copies, which counts as reading them. Returns the conversations it
   * deleted from; `kept`: those still there because of a newer message.
   */
  deleteFor(userId: Id, shown: ShownConversation[], now: Millis): Promise<{ deleted: Id[]; kept: Id[] }>;
  /** Every copy the member has (account deletion). */
  eraseFor(userId: Id, now: Millis): Promise<void>;
  /** Conversations in the inbox with something unread: the header, on every page. */
  unreadCount(userId: Id): Promise<number>;
  /** Every message the member still sees, oldest first (data export). */
  allFor(userId: Id): Promise<PrivateMessage[]>;
  /** The conversations the member has archived (data export). */
  archivedIds(userId: Id): Promise<Set<Id>>;
  /** Bulk insert with explicit ids and no conversation yet: `group` gives them one (importers). */
  insertMany(rows: (Omit<PrivateMessage, "conversationId" | "editedAt"> & { id: Id })[]): Promise<void>;
  /**
   * Gives messages without a conversation one, by the rule in conversations.ts, for up to `pairs`
   * pairs of members: imported ones, and what the previous release writes during a rolling update.
   * `unmatched`: replies that found no conversation and started their own.
   */
  group(pairs: number): Promise<{ messages: number; conversations: number; unmatched: number }>;
  /** Is there anything for `group`? */
  ungrouped(): Promise<boolean>;
  /** Brings in line what the previous release deleted; returns how many conversations changed. */
  repair(now: Millis): Promise<number>;
  /** Archives each member's conversations in which all they see is in `saved` (importers). */
  archiveSaved(saved: ReadonlySet<Id>): Promise<number>;
}

/** phpBB2's topics_watch: who gets an e-mail on a reply, once until they visit again. */
export interface WatchRepository {
  watch(userId: Id, topicId: Id): Promise<void>;
  unwatch(userId: Id, topicId: Id): Promise<void>;
  isWatching(userId: Id, topicId: Id): Promise<boolean>;
  /** Watchers not yet notified since their last visit; marks them notified. */
  takeWatchersToNotify(topicId: Id, except: Id): Promise<Id[]>;
  /** The member read the topic: the next reply notifies them again. */
  visited(userId: Id, topicId: Id): Promise<void>;
  topicsOf(userId: Id): Promise<Id[]>;
  removeAllFor(userId: Id): Promise<void>;
}

/** A watched topic with replies a member on daily e-mail hasn't been told about yet. */
export interface DigestEntry {
  userId: Id;
  topicId: Id;
  /** When the first reply they haven't heard about was posted. */
  since: Millis;
  /** When their next digest goes out. */
  dueAt: Millis;
}

/** Daily digests (M2b slice 12): one entry per member and topic until the digest or a visit. */
export interface DigestRepository {
  /** Records a topic for the member's digest; an entry already waiting keeps its time and due date. */
  add(entry: DigestEntry): Promise<void>;
  /** The member read the topic: it leaves their digest. */
  forget(userId: Id, topicId: Id): Promise<void>;
  /** Takes (and removes) every entry of up to `members` members whose digest is due. */
  takeDue(now: Millis, members: number): Promise<DigestEntry[]>;
  removeAllFor(userId: Id): Promise<void>;
}

/** One post as the search index sees it (text already folded, see foldForSearch). */
export interface SearchDocument {
  postId: Id;
  topicId: Id;
  nodeId: Id;
  authorId: Id | null;
  createdAt: Millis;
  title: string;
  body: string;
}

/** Provider-neutral conditions, ANDed with the core's access and visibility checks. */
export interface SearchFilter {
  field: "authorId" | "topicId" | "postId" | "createdAt";
  op: "eq" | "gte" | "lte";
  value: number;
}

/** What a search looks for. With no terms it is one author's posts; with neither, nothing. */
export interface SearchQuery {
  /** Folded words of [a-z0-9] only (see searchTerms); each matches as a prefix. */
  terms: string[];
  /** Whether a post needs every term (the default) or one of them. */
  match?: "all" | "any";
  /** The forums to look in: nothing outside them is found or counted. */
  nodeIds: Id[];
  authorId?: Id | null;
  /** Only posts written at or after this. */
  since?: Millis;
  filters?: readonly SearchFilter[];
}
export interface SearchHit {
  postId: Id;
  topicId: Id;
  nodeId: Id;
  createdAt: Millis;
}

/** Search provider (registry #7): the database's full-text index until another is installed. */
export interface SearchRepository {
  /** Adds or replaces documents. */
  index(docs: SearchDocument[]): Promise<void>;
  remove(postIds: Id[]): Promise<void>;
  clear(): Promise<void>;
  /** The member is gone: their posts stay searchable, but no longer by author. */
  forgetAuthor(authorId: Id): Promise<void>;
  /**
   * The newest matching public posts, newest first: at most SEARCH_RESULTS_MAX + 1, the last
   * one saying that there are more. Showing and ordering them is the caller's job (ADR 0034).
   */
  query(q: SearchQuery): Promise<SearchHit[]>;
  /** Atomically queue one rebuild when the configured package search schema has changed. */
  scheduleRebuild(version: string): Promise<boolean>;
  finishRebuild(version: string): Promise<void>;
}

export interface InviteRepository {
  create(i: Omit<Invite, "id" | "createdAt"> & { createdAt?: Millis }): Promise<Invite>;
  /** A usable invite (uses left, not expired) by its code's hash. */
  usable(codeHash: string, now: Millis): Promise<Invite | undefined>;
  /** Takes one use; false if none was left (someone else got there first). */
  consume(id: Id): Promise<boolean>;
  list(): Promise<Invite[]>;
  remove(id: Id): Promise<void>;
}

export type FieldTarget = "user" | "forum" | "topic" | "post";

/** Port: the side tables (implemented in @postmodem/db). */
export interface FieldStore {
  /** Values of these fields for these entities: entity id → field key → value. */
  load(target: FieldTarget, ids: Id[], keys: string[]): Promise<Map<Id, Record<string, unknown>>>;
  save(target: FieldTarget, id: Id, key: string, value: unknown): Promise<void>;
  remove(target: FieldTarget, id: Id, key: string): Promise<void>;
  /** Every value of an entity (it was deleted). */
  removeEntity(target: FieldTarget, id: Id): Promise<void>;
  /** Every value of a field (its definition was deleted). */
  removeField(target: FieldTarget, key: string): Promise<void>;
}

/** The board's own profile fields (#150): their definitions, in order. */
export interface ProfileFieldRepository {
  all(): Promise<ProfileField[]>;
  get(id: Id): Promise<ProfileField | undefined>;
  /**
   * Adds a field at the end; its key is `custom.f<id>` unless one is given. Create, update and
   * delete keep the sort index of a field the member list can sort by (`sortColumn`, #144).
   */
  create(field: NewProfileField): Promise<ProfileField>;
  update(id: Id, patch: Partial<Omit<ProfileField, "id" | "key">>): Promise<ProfileField | undefined>;
  delete(id: Id): Promise<void>;
}

/** A forum's automatic pruning (#145). A forum without one is never pruned on a schedule. */
export interface PruningRule {
  nodeId: Id;
  enabled: boolean;
  /** Topics without a reply for this many days go. */
  days: number;
  everyDays: number;
  /** null exactly while it's off. */
  nextRunAt: Millis | null;
}

export interface PruningRepository {
  get(nodeId: Id, options?: { forUpdate?: boolean }): Promise<PruningRule | undefined>;
  all(): Promise<PruningRule[]>;
  /** Creates or replaces the forum's rule. */
  save(rule: PruningRule): Promise<void>;
  /** Enabled rules whose next run is due. */
  due(now: Millis): Promise<PruningRule[]>;
  /** Moves the next run on, only if it is still `from` and enabled; false: someone else did. */
  advance(nodeId: Id, from: Millis, to: Millis): Promise<boolean>;
}

export interface Repositories {
  fields: FieldStore;
  profileFields: ProfileFieldRepository;
  nodes: NodeRepository;
  topics: TopicRepository;
  posts: PostRepository;
  users: UserRepository;
  credentials: CredentialRepository;
  sessions: SessionRepository;
  online: OnlineRepository;
  emailTokens: EmailTokenRepository;
  jobs: JobRepository;
  throttle: ThrottleRepository;
  groups: GroupRepository;
  roles: RoleRepository;
  grants: GrantRepository;
  legacyIds: LegacyIdRepository;
  slugs: SlugHistoryRepository;
  audit: AuditLog;
  ranks: RankRepository;
  smilies: SmileyRepository;
  polls: PollRepository;
  bans: BanRepository;
  messages: PrivateMessageRepository;
  watches: WatchRepository;
  digests: DigestRepository;
  search: SearchRepository;
  invites: InviteRepository;
  pruning: PruningRepository;
  /** Runs fn atomically; the repositories passed in are bound to the transaction. */
  transaction<T>(fn: (repos: Repositories) => Promise<T>): Promise<T>;
  /**
   * The query builder these repositories use (inside a transaction: bound to it), with real
   * snake_case names. For packages' own tables in in-transaction hooks; typed by the package.
   */
  raw: unknown;
}
