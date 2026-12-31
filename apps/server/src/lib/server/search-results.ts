// SPDX-License-Identifier: AGPL-3.0-or-later
// What a search or a shortcut shows (#143, ADR 0034). The provider only finds the newest
// matching posts in the forums it is given; here they become posts or topics, in the chosen
// order, a page at a time. At most 1000 small rows are ordered, in JavaScript, so SQLite,
// Postgres and Meilisearch all give the same order and the reader's own alphabet.
import {
  type Id,
  type Node,
  type Permissions,
  type Post,
  type Repositories,
  SEARCH_RESULTS_MAX,
  type SearchFilter,
  type SearchHit,
  type SearchRepository,
  type Topic,
  type User,
} from "@postmodem/core";
import { normaliseStart } from "../pagination.ts";
import type { SearchForm } from "../search.ts";
import type { NodeRef, TopicRef } from "../urls.ts";
import {
  type Censor,
  type Decorate,
  nodeRef,
  type TopicRow,
  topicRef,
  topicRows,
  visibleTree,
} from "./board.ts";

const PER_PAGE = 25;
const DAY = 86_400_000;

export type Lookup =
  | { kind: "search"; terms: string[]; authorId: Id | null; form: SearchForm }
  | { kind: "egosearch"; userId: Id }
  | { kind: "newposts"; since: number }
  | { kind: "unanswered" };

export interface SearchContext {
  repos: Repositories;
  /** The board's search provider: the database, or Meilisearch. */
  provider: Pick<SearchRepository, "query">;
  /** The forums the reader may search (searchableForums). */
  forums: Node[];
  locale: string;
  censor: Censor;
  /** Packages' search filters: they apply to searches of posts, not to lists of topics. */
  filters: readonly SearchFilter[];
  excerpt: (post: Post) => string;
  decorate?: Decorate;
}

export interface PostResult {
  postId: Id;
  topic: TopicRef & { title: string };
  /** The post's own subject, when it says something the topic's title doesn't. */
  subject: string;
  forum: NodeRef & { title: string };
  author: string;
  at: number;
  excerpt: string;
}
export type TopicResult = TopicRow & { forum: NodeRef & { title: string } };

export interface SearchResults {
  posts: PostResult[] | null;
  topics: TopicResult[] | null;
  total: number;
  /** There is more than this covers: posts, topics, or posts whose topics are shown. */
  more: "posts" | "topics" | "post-topics" | null;
  start: number;
  perPage: number;
}

/**
 * The forums whose posts the reader can open: readable ones, with every forum and category above
 * them visible too, as on the forum's own page.
 */
export const searchableForums = (perms: Permissions, tree: Node[]): Node[] =>
  visibleTree(perms, tree).filter((n) => n.kind === "forum" && perms.can("node.read", n));

/** A forum and its sub-forums; every forum without one. */
export const forumScope = (forums: Node[], forum: Id): Node[] =>
  forum ? forums.filter((n) => n.path.includes(`/${forum}/`)) : forums;

/** What "new posts" counts from: the end of the last visit, or as long as we've known them. */
export const newSince = (user: Pick<User, "lastVisitAt" | "lastSeenAt" | "createdAt">): number =>
  user.lastVisitAt ?? user.lastSeenAt ?? user.createdAt;

interface Keyed<T> {
  item: T;
  id: Id;
  at: number;
  key: string | number;
}

/** By the key in the chosen direction; equal ones newest first, then by id. */
function inOrder<T>(rows: Keyed<T>[], order: "asc" | "desc", locale: string): T[] {
  const collator = new Intl.Collator(locale, { sensitivity: "base", numeric: true });
  const compare = (a: string | number, b: string | number) =>
    typeof a === "number" && typeof b === "number" ? a - b : collator.compare(String(a), String(b));
  const sign = order === "asc" ? 1 : -1;
  return rows
    .sort((a, b) => sign * compare(a.key, b.key) || b.at - a.at || b.id - a.id)
    .map((row) => row.item);
}

const paged = <T>(items: T[], startParam: unknown) => {
  const start = normaliseStart(startParam, PER_PAGE, items.length);
  return { items: items.slice(start, start + PER_PAGE), total: items.length, start, perPage: PER_PAGE };
};

export async function loadResults(
  ctx: SearchContext,
  lookup: Lookup,
  startParam: unknown,
  now = Date.now(),
): Promise<SearchResults> {
  const { repos } = ctx;
  if (lookup.kind === "newposts" || lookup.kind === "unanswered") {
    const ids = ctx.forums.map((n) => n.id);
    const found =
      lookup.kind === "newposts"
        ? await repos.topics.activeSince(ids, lookup.since, SEARCH_RESULTS_MAX + 1)
        : await repos.topics.unanswered(ids, SEARCH_RESULTS_MAX + 1);
    return topicPage(
      ctx,
      found.slice(0, SEARCH_RESULTS_MAX),
      found.length > SEARCH_RESULTS_MAX ? "topics" : null,
      startParam,
    );
  }

  const form = lookup.kind === "search" ? lookup.form : null;
  const found = await ctx.provider.query({
    terms: lookup.kind === "search" ? lookup.terms : [],
    match: form?.match,
    nodeIds: forumScope(ctx.forums, form?.forum ?? 0).map((n) => n.id),
    authorId: lookup.kind === "search" ? lookup.authorId : lookup.userId,
    since: form?.days ? now - form.days * DAY : undefined,
    filters: ctx.filters,
  });
  const more = found.length > SEARCH_RESULTS_MAX;
  const hits = found.slice(0, SEARCH_RESULTS_MAX);
  if (form?.show === "posts") return postPage(ctx, hits, form, more, startParam);

  const topics = await readableTopics(
    ctx,
    hits.map((h) => h.topicId),
  );
  return topicPage(
    ctx,
    await orderTopics(ctx, [...topics.values()], form),
    more ? "post-topics" : null,
    startParam,
  );
}

/** Topics as they are now, without any the reader may no longer see. */
async function readableTopics(ctx: SearchContext, ids: Id[]): Promise<Map<Id, Topic>> {
  const forums = new Set(ctx.forums.map((n) => n.id));
  const topics = await ctx.repos.topics.getMany([...new Set(ids)]);
  for (const [id, t] of topics)
    if (t.visibility !== "core:public" || t.movedToTopicId || !forums.has(t.nodeId)) topics.delete(id);
  return topics;
}

const place = (ctx: SearchContext) => new Map(ctx.forums.map((n, i) => [n.id, i]));

async function orderTopics(ctx: SearchContext, topics: Topic[], form: SearchForm | null): Promise<Topic[]> {
  const sort = form?.sort ?? 0;
  const places = place(ctx);
  const authors =
    sort === 3
      ? await ctx.repos.users.getMany(topics.flatMap((t) => (t.authorId ? [t.authorId] : [])))
      : new Map<Id, User>();
  const key = (t: Topic) => {
    switch (sort) {
      case 0:
        return t.lastPostAt ?? 0;
      // A topic's subject is its title.
      case 1:
      case 2:
        return ctx.censor(t.title);
      case 3:
        return (t.authorId && authors.get(t.authorId)?.username) || t.authorName;
      case 4:
        return places.get(t.nodeId) ?? 0;
    }
  };
  return inOrder(
    topics.map((t) => ({ item: t, id: t.id, at: t.lastPostAt ?? 0, key: key(t) })),
    form?.order ?? "desc",
    ctx.locale,
  );
}

async function topicPage(
  ctx: SearchContext,
  topics: Topic[],
  more: SearchResults["more"],
  startParam: unknown,
): Promise<SearchResults> {
  const { items, ...page } = paged(topics, startParam);
  const forums = new Map(ctx.forums.map((n) => [n.id, n]));
  const nodeOf = new Map(items.map((t) => [t.id, forums.get(t.nodeId)!]));
  const rows = await topicRows(ctx.repos, items, (id) => forums.has(id), ctx.decorate, ctx.censor);
  return {
    posts: null,
    topics: rows.map((row) => {
      const node = nodeOf.get(row.id)!;
      return { ...row, forum: { ...nodeRef(node), title: node.title } };
    }),
    more,
    ...page,
  };
}

/** Only what the order needs is loaded for all of the hits: never 1000 posts' texts. */
async function orderHits(ctx: SearchContext, hits: SearchHit[], form: SearchForm): Promise<SearchHit[]> {
  const headings = () => ctx.repos.posts.headings(hits.map((h) => h.postId));
  const key = await (async (): Promise<(h: SearchHit) => string | number> => {
    switch (form.sort) {
      case 0:
        return (h) => h.createdAt;
      case 1:
      case 2: {
        const topics = await ctx.repos.topics.getMany(hits.map((h) => h.topicId));
        // Most posts have no subject of their own: those go by what is shown, the topic's title.
        const own =
          form.sort === 1
            ? new Map((await headings()).filter((h) => h.subject.trim()).map((h) => [h.id, h.subject]))
            : new Map<Id, string>();
        return (h) => ctx.censor(own.get(h.postId) ?? topics.get(h.topicId)?.title ?? "");
      }
      case 4: {
        const places = place(ctx);
        return (h) => places.get(h.nodeId) ?? 0;
      }
      case 3: {
        const authors = new Map((await headings()).map((h) => [h.id, h.author]));
        return (h) => authors.get(h.postId) ?? "";
      }
    }
  })();
  return inOrder(
    hits.map((h) => ({ item: h, id: h.postId, at: h.createdAt, key: key(h) })),
    form.order,
    ctx.locale,
  );
}

async function postPage(
  ctx: SearchContext,
  hits: SearchHit[],
  form: SearchForm,
  more: boolean,
  startParam: unknown,
): Promise<SearchResults> {
  const { repos, censor } = ctx;
  const { items, ...page } = paged(await orderHits(ctx, hits, form), startParam);
  const posts = await repos.posts.getMany(items.map((h) => h.postId));
  const topics = await readableTopics(
    ctx,
    [...posts.values()].map((p) => p.topicId),
  );
  const users = await repos.users.getMany(
    [...posts.values()].flatMap((p) => (p.authorId ? [p.authorId] : [])),
  );
  const forums = new Map(ctx.forums.map((n) => [n.id, n]));
  return {
    // Checked again as they are shown: a post may have been hidden since it was found.
    posts: items.flatMap(({ postId }) => {
      const p = posts.get(postId);
      const t = p && topics.get(p.topicId);
      const node = t && forums.get(t.nodeId);
      if (!p || !t || !node || p.visibility !== "core:public") return [];
      return [
        {
          postId: p.id,
          topic: { ...topicRef(t), title: censor(t.title) },
          subject: p.subject === t.title ? "" : censor(p.subject),
          forum: { ...nodeRef(node), title: node.title },
          author: (p.authorId && users.get(p.authorId)?.username) || p.authorName,
          at: p.createdAt,
          excerpt: ctx.excerpt(p),
        },
      ];
    }),
    topics: null,
    more: more ? "posts" : null,
    ...page,
  };
}
