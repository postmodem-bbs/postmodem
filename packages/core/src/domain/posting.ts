// SPDX-License-Identifier: AGPL-3.0-or-later
// Posting (M2 slice 1): new topics, replies, editing and deleting one's own posts, with
// phpBB2's rules. Permissions come from the capability engine; counters are updated in the
// same transaction (incrementally on create, recounted on the rare delete).
//
// phpBB2 behaviour kept on purpose:
// - Members may delete their own post only while it is the topic's last post; deleting the
//   only post of a topic deletes the topic. Moderators may delete any post.
// - Editing counts as an edit ("edited N times") only once someone has replied after it.
// - Locked topics and forums take no posts or edits, except from moderators.
// - The flood interval doesn't apply to moderators.
// - A topic's poll is written with its first post, in the same transaction (polls.ts, #137).

import type { Permissions } from "./core-permissions.ts";
import { boardAdmins, type ContentHooks, packageDenial, type Refusal } from "./hooks.ts";
import { cleanPoll, mayPoll, type PollChange, type PollDraft, type PollProblem, savePoll } from "./polls.ts";
import type { Repositories } from "./ports.ts";
import type { Id, Millis, Node, Post, PostOptions, Topic, TopicType, User } from "./types.ts";
import { cleanTitle, poster, readableTopic } from "./writers.ts";

export const TITLE_MAX = 100;

export type PostingProblem =
  | "sign-in"
  | "not-found"
  | "forbidden"
  | "locked"
  | "flood"
  | "title-missing"
  | "title-long"
  | "body-missing"
  | "body-long"
  | "not-last-post"
  | "new-member-links"
  /** A package said no (EP-3 veto or EP-5 denial); `refusal` says which and why. */
  | "refused"
  | PollProblem;

export type PostingResult =
  | { ok: true; topic: Topic; post: Post }
  | { ok: false; problem: PostingProblem; waitSeconds?: number; refusal?: Refusal };

export interface PostingRules {
  floodSeconds: number;
  maxLength: number;
  /** Until a member has this many posts, their posts may not contain links (spam). */
  newMemberPosts?: number;
  now?: Millis;
  /** Packages' contributions (EP-3, EP-5); none by default. */
  hooks?: ContentHooks;
  /** The board's limit on a poll's options (core.polls.maxOptions); phpBB2's default otherwise. */
  maxPollOptions?: number;
}

const fail = (problem: PostingProblem, waitSeconds?: number): PostingResult => ({
  ok: false,
  problem,
  ...(waitSeconds ? { waitSeconds } : {}),
});

const refused = (f: { problem?: PostingProblem; refusal?: Refusal }): PostingResult =>
  f.refusal ? { ok: false, problem: "refused", refusal: f.refusal } : fail(f.problem!);

export function titleProblem(title: string): PostingProblem | null {
  if (!title) return "title-missing";
  if ([...title].length > TITLE_MAX) return "title-long";
  return null;
}

/** Links in BBCode or bare: what new members may not post yet. */
export const containsLink = (source: string) => /\[(url|img|email)\b|https?:\/\/|\bwww\./i.test(source);

const newMemberLinks = (perms: Permissions, node: Node, user: User, source: string, rules: PostingRules) =>
  !!rules.newMemberPosts &&
  user.postCount < rules.newMemberPosts &&
  !isModerator(perms, node) &&
  containsLink(source);

export function bodyProblem(source: string, maxLength: number): PostingProblem | null {
  if (!source.trim()) return "body-missing";
  if ([...source].length > maxLength) return "body-long";
  return null;
}

const isModerator = (perms: Permissions, node: Node) => perms.can("moderate.edit", node);
const lockedFor = (perms: Permissions, node: Node, topic?: Topic) =>
  (node.locked || !!topic?.locked) && !perms.can("moderate.lock", node);

/**
 * What the viewer may do here, by the same rules the use cases below enforce: for showing
 * buttons and refusing early. The use cases still check everything themselves.
 */
export const may = {
  createTopic: (perms: Permissions, node: Node) =>
    node.kind === "forum" && perms.can("topic.create", node) && !lockedFor(perms, node),
  reply: (perms: Permissions, node: Node, topic: Topic) =>
    !topic.movedToTopicId && perms.can("topic.reply", node) && !lockedFor(perms, node, topic),
  edit: (perms: Permissions, node: Node, topic: Topic, post: Pick<Post, "authorId">, userId: Id | null) =>
    perms.can("moderate.edit", node) ||
    (userId !== null &&
      post.authorId === userId &&
      perms.can("post.edit.own", node) &&
      !lockedFor(perms, node, topic)),
  delete: (
    perms: Permissions,
    node: Node,
    topic: Topic,
    post: Pick<Post, "id" | "authorId">,
    userId: Id | null,
  ) =>
    perms.can("moderate.delete", node) ||
    (userId !== null &&
      post.authorId === userId &&
      topic.lastPostId === post.id &&
      perms.can("post.delete.own", node) &&
      !lockedFor(perms, node, topic)),
};

async function flood(
  repos: Repositories,
  perms: Permissions,
  user: User,
  node: Node,
  rules: PostingRules,
): Promise<number> {
  if (!rules.floodSeconds || isModerator(perms, node)) return 0;
  const last = await repos.posts.lastByAuthor(user.id);
  const now = rules.now ?? Date.now();
  const left = last === undefined ? 0 : last + rules.floodSeconds * 1000 - now;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

/** The forum a new topic goes to, or why not. */
async function postableForum(repos: Repositories, perms: Permissions, nodeId: Id) {
  const node = await repos.nodes.get(nodeId);
  if (node?.kind !== "forum" || !perms.can("node.read", node)) return null;
  return node;
}

export async function createTopic(
  repos: Repositories,
  perms: Permissions,
  user: User | null,
  input: {
    nodeId: Id;
    title: string;
    source: string;
    type?: TopicType;
    poll?: PollDraft;
    options?: Partial<PostOptions>;
  },
  rules: PostingRules,
): Promise<PostingResult> {
  const who = poster(user);
  if (who) return fail(who);
  const node = await postableForum(repos, perms, input.nodeId);
  if (!node) return fail("not-found");
  if (!perms.can("topic.create", node)) return fail("forbidden");
  if (lockedFor(perms, node)) return fail("locked");
  const type = input.type ?? "normal";
  if (type === "sticky" && !perms.can("topic.sticky", node)) return fail("forbidden");
  if (type === "announcement" && !perms.can("topic.announce", node)) return fail("forbidden");
  const title = cleanTitle(input.title);
  const problem = titleProblem(title) ?? bodyProblem(input.source, rules.maxLength);
  if (problem) return fail(problem);
  if (newMemberLinks(perms, node, user!, input.source, rules)) return fail("new-member-links");
  const poll = input.poll ? cleanPoll(input.poll, rules.maxPollOptions ?? 10) : null;
  if (poll && !poll.ok) return fail(poll.problem);
  if (poll?.poll && !mayPoll.create(perms, node)) return fail("forbidden");
  const wait = await flood(repos, perms, user!, node, rules);
  if (wait) return fail("flood", wait);

  const now = rules.now ?? Date.now();
  return repos.transaction(async (r) => {
    const topic = await r.topics.create({ nodeId: node.id, title, authorId: user!.id, type, createdAt: now });
    const post = await r.posts.create({
      topicId: topic.id,
      authorId: user!.id,
      ...input.options,
      source: input.source,
      format: "bbcode-phpbb2",
      createdAt: now,
    });
    await r.topics.notePost(topic.id, { id: post.id, createdAt: now, first: true });
    await r.nodes.notePost(node.id, { id: post.id, topic: true });
    await r.users.adjustPostCount(user!.id, 1);
    if (poll?.poll)
      await savePoll(r, { topic, poll: undefined, change: { poll: poll.poll }, actor: user!, now });
    return { ok: true as const, topic: (await r.topics.get(topic.id))!, post };
  });
}

export async function reply(
  repos: Repositories,
  perms: Permissions,
  user: User | null,
  input: { topicId: Id; source: string; subject?: string; options?: Partial<PostOptions> },
  rules: PostingRules,
): Promise<PostingResult> {
  const who = poster(user);
  if (who) return fail(who);
  const found = await readableTopic(repos, perms, input.topicId);
  if (!found) return fail("not-found");
  const { topic, node } = found;
  if (!perms.can("topic.reply", node)) return fail("forbidden");
  if (lockedFor(perms, node, topic)) return fail("locked");
  const subject = cleanTitle(input.subject ?? "");
  if ([...subject].length > TITLE_MAX) return fail("title-long");
  const problem = bodyProblem(input.source, rules.maxLength);
  if (problem) return fail(problem);
  if (newMemberLinks(perms, node, user!, input.source, rules)) return fail("new-member-links");
  const wait = await flood(repos, perms, user!, node, rules);
  if (wait) return fail("flood", wait);

  const now = rules.now ?? Date.now();
  return repos.transaction(async (r) => {
    const current = await r.topics.get(topic.id, { forUpdate: true });
    if (current?.visibility !== "core:public" || current.nodeId !== node.id || current.movedToTopicId)
      return fail("not-found");
    if (lockedFor(perms, node, current)) return fail("locked");
    const post = await r.posts.create({
      topicId: topic.id,
      authorId: user!.id,
      subject,
      ...input.options,
      source: input.source,
      format: "bbcode-phpbb2",
      createdAt: now,
    });
    await r.topics.notePost(topic.id, { id: post.id, createdAt: now, first: false });
    await r.nodes.notePost(node.id, { id: post.id, topic: false });
    await r.users.adjustPostCount(user!.id, 1);
    return { ok: true as const, topic: (await r.topics.get(topic.id))!, post };
  });
}

/** A post the viewer may edit or delete, with its topic and forum. */
async function ownPost(
  repos: Repositories,
  perms: Permissions,
  user: User | null,
  postId: Id,
  own: "post.edit.own" | "post.delete.own",
  moderate: "moderate.edit" | "moderate.delete",
  rules?: Pick<PostingRules, "hooks" | "now">,
) {
  const who = poster(user);
  if (who) return { problem: who };
  const post = await repos.posts.get(postId);
  if (post?.visibility !== "core:public") return { problem: "not-found" as const };
  const found = await readableTopic(repos, perms, post.topicId);
  if (!found) return { problem: "not-found" as const };
  const { topic, node } = found;
  const moderator = perms.can(moderate, node);
  if (!moderator && !(post.authorId === user!.id && perms.can(own, node)))
    return { problem: "forbidden" as const };
  if (!moderator && lockedFor(perms, node, topic)) return { problem: "locked" as const };
  // Extension point #5: packages may refuse what the core's grants allow (never the reverse).
  if (rules?.hooks?.policy) {
    const refusal = packageDenial(
      rules.hooks,
      {
        action: own === "post.edit.own" ? "post.edit" : "post.delete",
        perms,
        userId: user!.id,
        node,
        topic,
        post,
        now: rules.now ?? Date.now(),
      },
      await boardAdmins(repos),
    );
    if (refusal) return { problem: "refused" as const, refusal };
  }
  return { post, topic, node, moderator };
}

export async function editPost(
  repos: Repositories,
  perms: Permissions,
  user: User | null,
  input: {
    postId: Id;
    source: string;
    subject?: string;
    title?: string;
    poll?: PollChange /** Left out: the post keeps its own. */;
    options?: Partial<PostOptions>;
  },
  rules: PostingRules,
): Promise<PostingResult> {
  const found = await ownPost(repos, perms, user, input.postId, "post.edit.own", "moderate.edit", rules);
  if ("problem" in found) return refused(found);
  const { post, topic } = found;
  const first = topic.firstPostId === post.id;
  const poll = input.poll ? await pollEdit(repos, perms, found, user!, input.poll, rules) : null;
  if (poll && "problem" in poll && poll.problem) return fail(poll.problem);
  const title = first && input.title !== undefined ? cleanTitle(input.title) : null;
  const subject = cleanTitle(input.subject ?? post.subject);
  const problem =
    (title !== null ? titleProblem(title) : null) ??
    ([...subject].length > TITLE_MAX ? "title-long" : null) ??
    bodyProblem(input.source, rules.maxLength);
  if (problem) return fail(problem);
  if (newMemberLinks(perms, found.node, user!, input.source, rules)) return fail("new-member-links");

  const now = rules.now ?? Date.now();
  const hooks = rules.hooks ?? {};
  let draft = { source: input.source, subject, title };
  if (hooks.beforeUpdate) {
    const filtered = await hooks.beforeUpdate({ post, topic, node: found.node, actor: user!, draft });
    if ("veto" in filtered) return { ok: false, problem: "refused", refusal: filtered.veto };
    draft = filtered.draft;
  }
  // phpBB2: an edit only shows once someone has replied after the post.
  const replied = topic.lastPostId !== post.id;
  return repos.transaction(async (r) => {
    const edited = await r.posts.edit(post.id, {
      ...input.options,
      source: draft.source,
      subject: draft.subject,
      editedAt: replied ? now : post.editedAt,
      editCount: replied ? post.editCount + 1 : post.editCount,
    });
    if (draft.title !== null && draft.title !== topic.title) await r.topics.rename(topic.id, draft.title);
    if (poll?.change)
      await savePoll(r, { topic, poll: poll.existing, change: poll.change, actor: user!, now });
    await hooks.postUpdated?.({ before: post, after: edited, topic, actor: user!, now }, r);
    return { ok: true as const, topic: (await r.topics.get(topic.id))!, post: edited };
  });
}

/** What an edit does to the topic's poll, checked: only the first post carries one. */
async function pollEdit(
  repos: Repositories,
  perms: Permissions,
  found: { post: Post; topic: Topic; node: Node },
  user: User,
  change: PollChange,
  rules: PostingRules,
) {
  const { post, topic, node } = found;
  if (topic.firstPostId !== post.id) return { problem: "forbidden" as const };
  const existing = await repos.polls.forTopic(topic.id);
  const author = post.authorId === user.id;
  if (existing && !mayPoll.change(perms, node, existing, author))
    return {
      problem: author && mayPoll.create(perms, node) ? ("poll-locked" as const) : ("forbidden" as const),
    };
  if ("remove" in change) return { existing, change: existing ? change : null };
  const clean = cleanPoll(change.draft, rules.maxPollOptions ?? 10);
  if (!clean.ok) return { problem: clean.problem };
  // Emptied fields don't delete a poll: that is its own button, as in phpBB2.
  if (!clean.poll)
    return existing ? { problem: "poll-question-missing" as const } : { existing, change: null };
  if (!existing && !mayPoll.create(perms, node)) return { problem: "forbidden" as const };
  return { existing, change: { poll: clean.poll } };
}

export async function deletePost(
  repos: Repositories,
  perms: Permissions,
  user: User | null,
  postId: Id,
  rules?: Pick<PostingRules, "hooks" | "now">,
): Promise<PostingResult & { topicDeleted?: boolean; firstPostChanged?: boolean }> {
  const who = poster(user);
  if (who) return fail(who);
  const moved = Symbol("post moved while locking its topic");
  for (;;) {
    const result = await repos.transaction(async (r) => {
      const candidate = await r.posts.get(postId);
      if (!candidate) return fail("not-found");
      await r.topics.get(candidate.topicId, { forUpdate: true });
      const current = await r.posts.get(postId);
      // Release the old topic lock before trying again in the new topic.
      if (current && current.topicId !== candidate.topicId) return moved;
      const found = await ownPost(r, perms, user, postId, "post.delete.own", "moderate.delete", rules);
      if ("problem" in found) return refused(found);
      const { post, topic, node, moderator } = found;
      if (!moderator && topic.lastPostId !== post.id) return fail("not-last-post");
      const only = topic.firstPostId === post.id && topic.lastPostId === post.id;
      const redirect = moderator
        ? await rules?.hooks?.beforeDelete?.({ topic, node, actor: user!, post }, r)
        : undefined;
      if (redirect) {
        if (only) {
          await r.topics.moveTo(topic.id, redirect.nodeId);
          await r.topics.setVisibility(topic.id, redirect.visibility);
        } else {
          const trash = await r.topics.create({
            nodeId: redirect.nodeId,
            title: topic.title,
            authorId: post.authorId,
            authorName: post.authorName,
            createdAt: post.createdAt,
            visibility: redirect.visibility,
          });
          await r.posts.moveTo([post.id], trash.id);
          await r.topics.recount(trash.id);
        }
        await r.audit.append({
          actorId: user!.id,
          action: "moderation.post-trashed",
          targetType: "post",
          targetId: String(post.id),
          details: { from: node.id, to: redirect.nodeId },
        });
      } else {
        await r.posts.setVisibility(post.id, "core:deleted");
        if (only) await r.topics.setVisibility(topic.id, "core:deleted");
      }
      if (!only) await r.topics.recount(topic.id);
      await r.nodes.recount(node.id);
      await r.search.remove([post.id]);
      if (post.authorId) await r.users.adjustPostCount(post.authorId, -1);
      return {
        ok: true as const,
        topic: (await r.topics.get(topic.id))!,
        post,
        topicDeleted: only,
        firstPostChanged: !only && topic.firstPostId === post.id,
      };
    });
    if (result !== moved) return result;
  }
}
