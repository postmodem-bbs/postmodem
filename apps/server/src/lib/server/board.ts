// SPDX-License-Identifier: AGPL-3.0-or-later
// Read models for the board pages. Every lookup is batched (getMany), never per row.
// Permission-aware (ADR 0015): forums without node.view are invisible (and 404), forums with
// node.view but not node.read are listed but closed (403), and nothing from an unreadable
// forum (last-post titles, counts) leaks through a readable one.
import {
  boardAdmins,
  type ContentHooks,
  type Decoration,
  type Id,
  may,
  mayPoll,
  moderates,
  type Node,
  type Permissions,
  type Poll,
  type Post,
  packageDenial,
  pollEnded,
  type Rank,
  type Repositories,
  resolveRank,
  type Topic,
} from "@postmodem/core";
import { messageIds, type SupportedLocale, translator } from "@postmodem/i18n";
import { excerpt } from "@postmodem/markup";
import { normaliseStart, POSTS_PER_PAGE, TOPICS_PER_PAGE } from "../pagination.ts";
import type { NodeRef, TopicRef, UserRef } from "../urls.ts";
import { ONLINE_WINDOW_MS } from "./online.ts";

export { POSTS_PER_PAGE, TOPICS_PER_PAGE };

/** Category numbers for classic `index.php?c=` links (see links.ts). */
export type ClassicIds = ReadonlyMap<Id, Id | null>;

export const nodeRef = (n: Node, classic?: ClassicIds): NodeRef => ({
  id: n.id,
  slug: n.slug,
  kind: n.kind,
  ...(n.kind === "category" ? { classicId: classic ? (classic.get(n.id) ?? null) : n.id } : {}),
});
export const topicRef = (t: Topic): TopicRef => ({ id: t.id, slug: t.slug });

export interface LastPost {
  postId: Id;
  topic: TopicRef;
  topicTitle: string;
  at: number;
  author: string; // "" = guest without a name
}
/** What packages add to list rows (extension point #2), from the package host. */
export interface Decorate {
  topics?(topics: Topic[]): Promise<Map<Id, Decoration[]>>;
  forums?(nodes: Node[]): Promise<Map<Id, Decoration[]>>;
}

/** Badges and classes from every decoration of a row, flattened for the templates. */
function flatten(d: Decoration[] | undefined): {
  badges: { key: string; label: string }[];
  classes: string[];
} {
  return {
    badges: (d ?? []).flatMap((x) => x.badges ?? []),
    classes: (d ?? []).flatMap((x) => x.classes ?? []),
  };
}

export interface ForumRow {
  id: Id;
  ref: NodeRef;
  title: string;
  extras: ReturnType<typeof flatten>;
  description: string;
  locked: boolean;
  /** Listed (node.view) but not readable (node.read): counts shown, last post withheld. */
  restricted: boolean;
  topicCount: number;
  postCount: number;
  subforums: { id: Id; ref: NodeRef; title: string }[];
  lastPost: LastPost | null;
}
export interface Crumb {
  id: Id;
  ref: NodeRef;
  title: string;
}

/** 404 when the viewer may not even know the forum exists, 403 when they may see but not read it. */
export type Access = "ok" | 403 | 404;
/** Returned instead of a page when access is refused (a named type, so `"denied" in x` narrows). */
export interface Denied {
  denied: 403 | 404;
}
const deny = (status: 403 | 404): Denied => ({ denied: status });
export function access(perms: Permissions, node: Node): Access {
  if (!perms.can("node.view", node)) return 404;
  return perms.can("node.read", node) ? "ok" : 403;
}

/** Nodes the viewer can see, with every ancestor also visible (a tree, not scattered nodes). */
export function visibleTree(perms: Permissions, all: Node[]): Node[] {
  const byId = new Map(all.map((n) => [n.id, n]));
  const ok = (n: Node): boolean =>
    perms.can("node.view", n) && (n.parentId === null || (byId.has(n.parentId) && ok(byId.get(n.parentId)!)));
  return all.filter(ok);
}

/** The word censor (#138): titles, subjects and polls are plain text the renderer doesn't see. */
export type Censor = (text: string) => string;
const uncensored: Censor = (text) => text;

async function lastPosts(
  repos: Repositories,
  postIds: (Id | null)[],
  readable: (nodeId: Id) => boolean,
  censor: Censor,
): Promise<Map<Id, LastPost>> {
  const posts = await repos.posts.getMany(postIds.filter((x): x is Id => x !== null));
  const topics = await repos.topics.getMany([...posts.values()].map((p) => p.topicId));
  // A parent forum's last post may live in a sub-forum the viewer cannot read.
  for (const [id, p] of posts) {
    const topic = topics.get(p.topicId);
    if (p.visibility !== "core:public" || topic?.visibility !== "core:public" || !readable(topic.nodeId))
      posts.delete(id);
  }
  const users = await repos.users.getMany(
    [...posts.values()].flatMap((p) => (p.authorId ? [p.authorId] : [])),
  );
  const out = new Map<Id, LastPost>();
  for (const p of posts.values()) {
    out.set(p.id, {
      postId: p.id,
      topic: topicRef(topics.get(p.topicId)!),
      topicTitle: censor(topics.get(p.topicId)?.title ?? ""),
      at: p.createdAt,
      author: (p.authorId && users.get(p.authorId)?.username) || p.authorName,
    });
  }
  return out;
}

async function forumRows(
  repos: Repositories,
  perms: Permissions,
  forums: Node[],
  all: Node[],
  decorate: Decorate | undefined,
  censor: Censor,
): Promise<ForumRow[]> {
  const decorations =
    (await decorate?.forums?.(forums.filter((f) => perms.can("node.read", f)))) ?? new Map();
  const byId = new Map(all.map((n) => [n.id, n]));
  const readable = (id: Id) => {
    const n = byId.get(id);
    return !!n && perms.can("node.read", n);
  };
  const last = await lastPosts(
    repos,
    forums.map((f) => (readable(f.id) ? f.lastPostId : null)),
    readable,
    censor,
  );
  return forums.map((f) => ({
    id: f.id,
    ref: nodeRef(f),
    title: f.title,
    extras: flatten(decorations.get(f.id)),
    description: f.description,
    locked: f.locked,
    restricted: !readable(f.id),
    topicCount: f.topicCount,
    postCount: f.postCount,
    subforums: all
      .filter((n) => n.parentId === f.id && n.kind !== "category")
      .map((n) => ({ id: n.id, ref: nodeRef(n), title: n.title })),
    lastPost: f.lastPostId ? (last.get(f.lastPostId) ?? null) : null,
  }));
}

/**
 * The board index, or (phpBB2's `index.php?c=`) one category of it. Returns null when the
 * category doesn't exist or the viewer may not see it.
 */
export async function loadIndex(
  repos: Repositories,
  perms: Permissions,
  opts: {
    categoryId?: Id;
    classic?: ClassicIds;
    decorate?: Decorate;
    censor?: Censor;
  } = {},
) {
  const tree = await repos.nodes.tree();
  const all = visibleTree(perms, tree);
  const root = opts.categoryId === undefined ? undefined : all.find((n) => n.id === opts.categoryId);
  if (opts.categoryId !== undefined && root?.kind !== "category") return null;
  const top = root ? [root] : all.filter((n) => n.parentId === null);
  // Top-level forums without a category are shown in an untitled group, as phpBB2 did.
  const groups: { id: Id; ref: NodeRef | null; title: string; nodes: Node[] }[] = [];
  const loose = top.filter((n) => n.kind !== "category");
  if (loose.length) groups.push({ id: 0, ref: null, title: "", nodes: loose });
  // Every category gets its own section, nested ones too (Przemo allowed categories inside
  // categories), titled with their trail: "Ogólne › Sondy".
  const byParent = (id: Id) => all.filter((n) => n.parentId === id);
  const walk = (cat: Node, trail: string[]) => {
    const title = [...trail, cat.title];
    groups.push({
      id: cat.id,
      ref: nodeRef(cat, opts.classic),
      title: title.join(" › "),
      nodes: byParent(cat.id).filter((n) => n.kind !== "category"),
    });
    for (const sub of byParent(cat.id).filter((n) => n.kind === "category")) walk(sub, title);
  };
  const trail = root ? await crumbs(repos, root, opts.classic) : [];
  for (const cat of top.filter((n) => n.kind === "category"))
    walk(
      cat,
      trail.slice(0, -1).map((c) => c.title),
    );
  const categories = await Promise.all(
    groups
      .filter((g) => g.nodes.length)
      .map(async (g) => ({
        id: g.id,
        ref: g.ref,
        title: g.title,
        forums: await forumRows(repos, perms, g.nodes, all, opts.decorate, opts.censor ?? uncensored),
      })),
  );
  const readable = all.filter((n) => perms.can("node.read", n));
  const newest = await repos.users.newest();
  return {
    category: root
      ? { ...nodeRef(root, opts.classic), title: root.title, description: root.description }
      : null,
    breadcrumbs: trail.slice(0, -1),
    categories,
    stats: {
      posts: readable.reduce((s, n) => s + n.postCount, 0),
      topics: readable.reduce((s, n) => s + n.topicCount, 0),
      users: await repos.users.count(),
      newest: newest ? { ref: { id: newest.id, slug: newest.slug } as UserRef, name: newest.username } : null,
      online: await onlineNow(repos, perms),
    },
  };
}

async function crumbs(repos: Repositories, node: Node, classic?: ClassicIds): Promise<Crumb[]> {
  const ids = node.path.split("/").filter(Boolean).map(Number);
  const nodes = await Promise.all(ids.map((id) => repos.nodes.get(id)));
  return nodes
    .filter((n): n is Node => !!n)
    .map((n) => ({ id: n.id, ref: nodeRef(n, classic), title: n.title }));
}

export interface TopicRow {
  id: Id;
  ref: TopicRef;
  title: string;
  extras: ReturnType<typeof flatten>;
  type: Topic["type"];
  locked: boolean;
  /** phpBB2's "Poll:" before the title (#137). */
  poll: boolean;
  /** A shadow left behind by a move: links to where the topic went. */
  movedTo: TopicRef | null;
  author: string;
  replyCount: number;
  viewCount: number;
  lastPost: LastPost | null;
}

/** Topics as a list shows them: a forum's page, and search results shown as topics (#143). */
export async function topicRows(
  repos: Repositories,
  list: Topic[],
  readable: (nodeId: Id) => boolean,
  decorate: Decorate | undefined,
  censor: Censor,
): Promise<TopicRow[]> {
  const last = await lastPosts(
    repos,
    list.map((t) => t.lastPostId),
    readable,
    censor,
  );
  const authors = await repos.users.getMany(list.flatMap((t) => (t.authorId ? [t.authorId] : [])));
  const moved = await repos.topics.getMany(list.flatMap((t) => (t.movedToTopicId ? [t.movedToTopicId] : [])));
  const decorations = (await decorate?.topics?.(list)) ?? new Map();
  const withPolls = await repos.polls.topicsWithPolls(list.map((t) => t.id));
  return list.map((t) => ({
    id: t.id,
    ref: topicRef(t),
    title: censor(t.title),
    extras: flatten(decorations.get(t.id)),
    type: t.type,
    locked: t.locked,
    poll: withPolls.has(t.id),
    movedTo: t.movedToTopicId
      ? topicRef(moved.get(t.movedToTopicId) ?? { ...t, id: t.movedToTopicId, slug: "" })
      : null,
    author: (t.authorId && authors.get(t.authorId)?.username) || t.authorName,
    replyCount: t.replyCount,
    viewCount: t.viewCount,
    lastPost: t.lastPostId ? (last.get(t.lastPostId) ?? null) : null,
  }));
}

export async function loadForum(
  repos: Repositories,
  perms: Permissions,
  node: Node,
  startParam: unknown,
  classic?: ClassicIds,
  decorate?: Decorate,
  censor: Censor = uncensored,
) {
  if (node.kind === "link") return deny(404);
  const all = visibleTree(perms, await repos.nodes.tree());
  const allowed = all.some((n) => n.id === node.id) ? access(perms, node) : 404;
  if (allowed !== "ok") return deny(allowed);
  const children = all.filter((n) => n.parentId === node.id && n.kind !== "category");
  const subforums = await forumRows(repos, perms, children, all, decorate, censor);
  // One query for the requested page; a second only when the request was past the end.
  const fetch = (start: number) =>
    repos.topics.listByNode(node.id, { page: start / TOPICS_PER_PAGE + 1, perPage: TOPICS_PER_PAGE });
  const asked = normaliseStart(startParam, TOPICS_PER_PAGE, Number.MAX_SAFE_INTEGER);
  let page = await fetch(asked);
  const start = normaliseStart(asked, TOPICS_PER_PAGE, page.total);
  if (start !== asked) page = await fetch(start);
  // All of them are in this forum, so every last post is one the viewer may read.
  const topics = await topicRows(repos, page.items, () => true, decorate, censor);
  return {
    forum: {
      ...nodeRef(node, classic),
      title: node.title,
      description: node.description,
      kind: node.kind,
      locked: node.locked,
    },
    canCreateTopic: may.createTopic(perms, node),
    breadcrumbs: await crumbs(repos, node, classic),
    subforums,
    topics,
    total: page.total,
    start,
    perPage: TOPICS_PER_PAGE,
  };
}

export interface PostView {
  id: Id;
  at: number;
  editedAt: number | null;
  editCount: number;
  author: string;
  authorRef: UserRef | null;
  authorPosts: number | null;
  authorJoined: number | null;
  /** Image URL: one of ours (/avatars/…) or an https URL from an imported remote avatar. */
  authorAvatar: string | null;
  /** phpBB2's rank under the author's name, with its image (#130). */
  authorRank: RankView | null;
  subject: string;
  html: string;
  canEdit: boolean;
  canDelete: boolean;
}

export interface PollView {
  question: string;
  endsAt: number | null;
  ended: boolean;
  /** false while an imported poll hides its results until the end (Przemo's vote_hide). */
  showResults: boolean;
  totalVotes: number;
  options: { position: number; text: string; votes: number; percent: number }[];
  /** The ballot: a member who may vote here and hasn't yet (#137). */
  canVote: boolean;
  voted: boolean;
  /** A moderator may end it now. */
  canEnd: boolean;
}

/**
 * A topic's poll for one reader. Results can be seen at any time, as in phpBB2 (beside the
 * ballot, behind "View results"); only an imported poll that hid them keeps them hidden.
 */
export function pollView(
  poll: Poll | undefined,
  context: { perms: Permissions; node: Node; topic: Topic; voted: boolean },
  now = Date.now(),
  censor: Censor = uncensored,
): PollView | null {
  if (!poll) return null;
  const { perms, node, topic, voted } = context;
  const ended = pollEnded(poll, now);
  const showResults = !poll.hideResults || ended;
  const totalVotes = poll.options.reduce((s, o) => s + o.votes, 0);
  return {
    question: censor(poll.question),
    endsAt: poll.endsAt,
    ended,
    showResults,
    totalVotes: showResults ? totalVotes : 0,
    options: poll.options.map((o) => ({
      position: o.position,
      text: censor(o.text),
      votes: showResults ? o.votes : 0,
      percent: showResults && totalVotes ? Math.round((o.votes / totalVotes) * 100) : 0,
    })),
    canVote: !voted && mayPoll.vote(perms, node, topic, poll, now),
    voted,
    canEnd: mayPoll.end(perms, node, poll, now),
  };
}

export interface RankView {
  title: string;
  /** /ranks/… or an imported https URL. */
  image: string | null;
}

/**
 * Where a stored rank image (a path under uploads/ranks, or an https URL) is served from, for
 * a reader of `locale`. `{LANG}` in the path is that reader's language, as in phpBB2's
 * template images (`images/{LANG}/…`): the default ranks' badges carry their title.
 */
export function rankImageUrl(image: string | null, locale: SupportedLocale): string | null {
  if (!image) return null;
  if (image.startsWith("https://")) return image;
  const path = image.replaceAll("{LANG}", locale);
  return safeUploadPath(path) ? `/ranks/${path.split("/").map(encodeURIComponent).join("/")}` : null;
}

const titleKeys = new Map<SupportedLocale, Set<string>>();

/** A rank's title for a reader: a default rank's in their language, any other as typed. */
export function rankTitle(rank: Rank, locale: SupportedLocale): string {
  if (!rank.titleKey) return rank.title;
  let known = titleKeys.get(locale);
  if (!known) {
    known = new Set(messageIds(locale));
    titleKeys.set(locale, known);
  }
  return known.has(rank.titleKey) ? translator(locale)(rank.titleKey) : rank.title;
}

const safeUploadPath = (p: string) =>
  p.length < 256 &&
  !p.startsWith("/") &&
  !/[\\\0]/.test(p) &&
  p.split("/").every((s) => s && s !== "." && s !== "..");

/** The rank a member shows, ready for a page (#130). */
export function rankView(
  ranks: readonly Rank[],
  member: { rankId: Id | null; postCount: number },
  locale: SupportedLocale,
): RankView | null {
  const rank = resolveRank(ranks, member);
  return rank && { title: rankTitle(rank, locale), image: rankImageUrl(rank.image, locale) };
}

/** Where a stored avatar (`upload/…`, `gallery/…`, or an https URL) is served from. */
export function avatarUrl(avatar: string | null): string | null {
  if (!avatar) return null;
  if (avatar.startsWith("https://")) return avatar;
  return /^(upload|gallery)\//.test(avatar)
    ? `/avatars/${avatar.split("/").map(encodeURIComponent).join("/")}`
    : null;
}

const ONLINE_LIST_MAX = 100;
const ONLINE_PER_PAGE = 50;

/** Who's online in numbers, the same for every viewer (ADR 0033). */
export interface OnlineCounts {
  /** The window that counts as online. */
  minutes: number;
  total: number;
  /** Members who don't hide their status. */
  members: number;
  hidden: number;
  guests: number;
  /** Most users ever online, and when. */
  record: { total: number; at: number } | null;
}

async function onlineCounts(repos: Repositories, now: number): Promise<OnlineCounts> {
  const s = await repos.online.summary(now - ONLINE_WINDOW_MS, now);
  return { minutes: ONLINE_WINDOW_MS / 60_000, total: s.members + s.hidden + s.guests, ...s };
}

/** The members this viewer may see named: hidden ones only if it's them, or with members.seeHidden. */
const onlineMembers = (repos: Repositories, perms: Permissions, now: number, offset: number, limit: number) =>
  repos.online.members({
    since: now - ONLINE_WINDOW_MS,
    now,
    viewer: perms.viewer.userId,
    seeHidden: perms.can("members.seeHidden", null),
    offset,
    limit,
  });

const onlineName = (m: { user: UserRef & { username: string }; hidden: boolean }) => ({
  ref: { id: m.user.id, slug: m.user.slug } as UserRef,
  name: m.user.username,
  hidden: m.hidden,
});

/** The index's block: the numbers, and up to ONLINE_LIST_MAX names. */
async function onlineNow(repos: Repositories, perms: Permissions) {
  const now = Date.now();
  const counts = await onlineCounts(repos, now);
  const named = await onlineMembers(repos, perms, now, 0, ONLINE_LIST_MAX);
  return { ...counts, users: named.items.map(onlineName), more: named.total - named.items.length };
}

/** Where a member is, as one viewer may know it. "elsewhere" never says why. */
export type OnlinePlace =
  | { kind: "index" | "search" | "members" | "groups" | "faq" | "profile" | "online" | "elsewhere" }
  | { kind: "forum"; ref: NodeRef; title: string }
  | { kind: "topic"; ref: TopicRef; title: string };

/**
 * /viewonline.php: who is online and where. A forum or topic is named only if this viewer may read
 * it now, where it is now; anything else is "elsewhere", decided here so that neither the page
 * nor its data ever holds a hint of what it was.
 */
export async function loadOnlinePage(
  repos: Repositories,
  perms: Permissions,
  startParam: unknown,
  censor: Censor = uncensored,
) {
  const now = Date.now();
  const counts = await onlineCounts(repos, now);
  let start = normaliseStart(startParam, ONLINE_PER_PAGE, Number.MAX_SAFE_INTEGER);
  let named = await onlineMembers(repos, perms, now, start, ONLINE_PER_PAGE);
  if (!named.items.length && start > 0) {
    // Past the end, or people left meanwhile: the last page there is.
    start = normaliseStart(start, ONLINE_PER_PAGE, named.total);
    named = await onlineMembers(repos, perms, now, start, ONLINE_PER_PAGE);
  }
  const places = await repos.online.places(
    named.items.map((m) => m.user.id),
    now - ONLINE_WINDOW_MS,
    now,
  );
  const topics = await repos.topics.getMany(
    [...places.values()].flatMap((p) => (p.kind === "topic" && p.id !== null ? [p.id] : [])),
  );
  const visible = visibleTree(perms, await repos.nodes.tree());
  const readable = new Map(visible.filter((n) => perms.can("node.read", n)).map((n) => [n.id, n]));

  const placeFor = (userId: Id): OnlinePlace => {
    const place = places.get(userId);
    if (!place || place.kind === "other") return { kind: "elsewhere" };
    if (place.kind === "forum") {
      const node = place.id === null ? undefined : readable.get(place.id);
      return node ? { kind: "forum", ref: nodeRef(node), title: node.title } : { kind: "elsewhere" };
    }
    if (place.kind === "topic") {
      const topic = place.id === null ? undefined : topics.get(place.id);
      return topic?.visibility === "core:public" &&
        topic.movedToTopicId === null &&
        readable.has(topic.nodeId)
        ? { kind: "topic", ref: topicRef(topic), title: censor(topic.title) }
        : { kind: "elsewhere" };
    }
    return { kind: place.kind };
  };
  return {
    counts,
    start,
    perPage: ONLINE_PER_PAGE,
    listed: named.total,
    members: named.items.map((m) => ({ ...onlineName(m), at: m.seenAt, place: placeFor(m.user.id) })),
  };
}

/** Where a post lives, for `viewtopic.php?p=` links. */
export async function locatePost(repos: Repositories, perms: Permissions, postId: Id) {
  const post = await repos.posts.get(postId);
  if (post?.visibility !== "core:public") return null;
  const topic = await repos.topics.get(post.topicId);
  if (topic?.visibility !== "core:public") return null;
  const node = await repos.nodes.get(topic.nodeId);
  if (!node) return null;
  const allowed = access(perms, node);
  if (allowed !== "ok") return deny(allowed);
  const position = await repos.posts.positionInTopic(postId);
  if (position === undefined) return null;
  return { topic: topicRef(topic), start: Math.floor(position / POSTS_PER_PAGE) * POSTS_PER_PAGE };
}

export async function loadTopic(
  repos: Repositories,
  perms: Permissions,
  render: (posts: Post[], node: Node) => Promise<Map<Id, string>>,
  views: { add(id: Id): void; pending(id: Id): number | Promise<number> },
  topic: Topic,
  startParam: unknown,
  classic?: ClassicIds,
  /** Packages' access filters (EP-5): they may hide Edit and Delete the core would offer. */
  hooks?: ContentHooks,
  /** The reader's language: default ranks' titles and badges follow it (#130). */
  locale: SupportedLocale = "en",
  censor: Censor = uncensored,
) {
  if (topic.visibility !== "core:public") return null;
  const node = await repos.nodes.get(topic.nodeId);
  if (!node) return null;
  const allowed = access(perms, node);
  if (allowed !== "ok") return deny(allowed);
  if (topic.movedToTopicId) {
    const target = await repos.topics.get(topic.movedToTopicId);
    if (target?.visibility !== "core:public") return null;
    const destination = await repos.nodes.get(target.nodeId);
    return destination && access(perms, destination) === "ok"
      ? ({ movedTo: topicRef(target) } as const)
      : null;
  }
  const total = topic.replyCount + 1;
  const start = normaliseStart(startParam, POSTS_PER_PAGE, total);
  const page = await repos.posts.listByTopic(topic.id, {
    page: start / POSTS_PER_PAGE + 1,
    perPage: POSTS_PER_PAGE,
  });
  const html = await render(page.items, node);
  const users = await repos.users.getMany(page.items.flatMap((p) => (p.authorId ? [p.authorId] : [])));
  const ranks = await repos.ranks.all();
  views.add(topic.id);
  const admins = hooks?.policy ? await boardAdmins(repos) : new Set<Id>();
  const now = Date.now();
  const packagesAllow = (action: "post.edit" | "post.delete", p: Post) =>
    !packageDenial(hooks, { action, perms, userId: perms.viewer.userId, node, topic, post: p, now }, admins);
  const posts: PostView[] = page.items.map((p) => {
    const u = p.authorId ? users.get(p.authorId) : undefined;
    return {
      id: p.id,
      at: p.createdAt,
      editedAt: p.editedAt,
      editCount: p.editCount,
      author: u?.username || p.authorName,
      authorRef: u ? { id: u.id, slug: u.slug } : null,
      authorPosts: u ? u.postCount : null,
      authorJoined: u ? u.createdAt : null,
      authorAvatar: avatarUrl(u?.avatar ?? null),
      authorRank: u ? rankView(ranks, u, locale) : null,
      subject: censor(p.subject),
      canEdit: may.edit(perms, node, topic, p, perms.viewer.userId) && packagesAllow("post.edit", p),
      canDelete: may.delete(perms, node, topic, p, perms.viewer.userId) && packagesAllow("post.delete", p),
      html: html.get(p.id) ?? "",
    };
  });
  // First page: a plain-text summary of the opening post for search engines (no quotes or
  // hidden content, see @postmodem/markup text.ts).
  const first = start === 0 ? page.items[0] : undefined;
  return {
    poll: await (async () => {
      const poll = await repos.polls.forTopic(topic.id);
      const userId = perms.viewer.userId;
      const voted = !!poll && userId !== null && (await repos.polls.hasVoted(poll.id, userId));
      return pollView(poll, { perms, node, topic, voted }, now, censor);
    })(),
    summary: first
      ? {
          text: excerpt(first, 1000, undefined, censor),
          description: excerpt(first, undefined, undefined, censor),
          author: posts[0]!,
        }
      : null,
    topic: {
      ...topicRef(topic),
      title: censor(topic.title),
      type: topic.type,
      locked: topic.locked,
      createdAt: topic.createdAt,
      lastPostAt: topic.lastPostAt,
      replies: topic.replyCount,
      canReply: may.reply(perms, node, topic),
      canModerate: moderates(perms, node),
      viewCount: topic.viewCount + (await views.pending(topic.id)),
    },
    breadcrumbs: await crumbs(repos, node, classic),
    posts,
    total: page.total,
    start,
    perPage: POSTS_PER_PAGE,
  };
}
