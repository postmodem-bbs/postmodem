// SPDX-License-Identifier: AGPL-3.0-or-later
// Notifications (M2 slice 5): phpBB2's topic watching and private-message e-mails. Every
// e-mail goes through the job queue, in the recipient's language, and only to members who
// can still read what it's about (a watcher who lost access to a forum gets nothing).
import {
  boardAdmins,
  boardName,
  boardTimeZone,
  defaultLocale,
  digestHour,
  type Group,
  isTimeZone,
  loadSnapshot,
  nameKey,
  type Post,
  type PrivateMessage,
  permissionsFor,
  type Topic,
  type User,
  urlStyle,
  viewerFor,
} from "@postmodem/core";
import { negotiate, translator } from "@postmodem/i18n";
import { excerpt, mentionsIn } from "@postmodem/markup";
import { topicRef } from "./board.ts";
import type { AppContext } from "./bootstrap.ts";
import { urlsFor } from "./links.ts";
import { mentionMail, replyMail } from "./platform.ts";

export const linkTo = (ctx: AppContext, path: string) => new URL(path, ctx.config.publicUrl).href;
/** The recipient's language, else the board's. */
export const localeOf = (ctx: AppContext, user: User) =>
  negotiate({ requested: user.locale ?? undefined, boardDefault: ctx.settings.get(defaultLocale) });
const t = (ctx: AppContext, user: User) => translator(localeOf(ctx, user));

/** Publishes a live update; a failure costs only the update, never the request. */
export async function live(
  ctx: AppContext,
  channel: string,
  scope: number | null,
  event: string,
  data: Record<string, unknown> = {},
) {
  try {
    await ctx.platform.channels.publish(channel, scope, event, data);
  } catch (e) {
    ctx.log.warn("could not publish a live update", { channel, error: (e as Error).message });
  }
}

/** At most this many members hear about being mentioned in one post (ADR 0032). */
const MENTION_MAILS = 10;

/**
 * E-mails the members a new post mentions, if they can read it and want to know. Returns whom it
 * told, so that watching the topic doesn't tell them again.
 */
async function tellMentioned(
  ctx: AppContext,
  urls: ReturnType<typeof urlsFor>,
  topic: Topic,
  post: Post,
  author: User,
): Promise<Set<number>> {
  const told = new Set<number>();
  const { repos } = ctx.db;
  if (topic.visibility !== "core:public" || post.visibility !== "core:public") return told;
  const names = mentionsIn(post, MENTION_MAILS, { addressed: true });
  if (!names.length) return told;
  const members = await repos.users.byUsernames(names);
  const node = await repos.nodes.get(topic.nodeId);
  if (!members.size || !node) return told;
  const snapshot = await loadSnapshot(repos);
  const now = Date.now();
  for (const key of new Set(names.map(nameKey))) {
    const user = members.get(key);
    if (!user?.email || user.status !== "active" || user.id === author.id) continue;
    const perms = permissionsFor(ctx.capabilities, snapshot, await viewerFor(repos, user.id));
    if (!perms.can("node.read", node)) continue;
    if (!(await ctx.platform.preferences.forReader(user.id, undefined)).get(mentionMail)) continue;
    const pair = `${author.id}:${user.id}`;
    if ((await ctx.throttles.mentionMail.wait(pair, now)) > 0) continue;
    await ctx.throttles.mentionMail.fail(pair, now);
    const tr = t(ctx, user);
    const vars = {
      name: user.username,
      author: author.username,
      topic: ctx.censor.text(topic.title),
      board: ctx.settings.get(boardName),
      link: linkTo(ctx, urls.post(post.id)),
      excerpt: excerpt(post, 300, undefined, ctx.censor.text),
      settings: linkTo(ctx, "/account"),
    };
    await ctx.sendMail({
      to: user.email,
      subject: tr("mail-mention-subject", vars),
      text: tr("mail-mention-body", vars),
      locale: localeOf(ctx, user),
    });
    told.add(user.id);
  }
  return told;
}

/**
 * After a new topic or reply: tell the members it mentions, watch it (if the author wants that),
 * and tell the watchers.
 */
export async function afterPost(
  ctx: AppContext,
  urls: ReturnType<typeof urlsFor>,
  topic: Topic,
  post: Post,
  author: User,
) {
  const { repos } = ctx.db;
  // Open pages of this topic hear about the new post (live updates, M2b slice 10).
  if (topic.visibility === "core:public")
    await live(ctx, "core.topic", topic.id, "post.created", { postId: post.id, authorId: author.id });
  const mentioned = await tellMentioned(ctx, urls, topic, post, author);
  if (author.autoWatch) await repos.watches.watch(author.id, topic.id);
  const watchers = await repos.watches.takeWatchersToNotify(topic.id, author.id);
  if (!watchers.length) return;
  const node = await repos.nodes.get(topic.nodeId);
  if (!node) return;
  const snapshot = await loadSnapshot(repos);
  const people = await repos.users.getMany(watchers);
  for (const id of watchers) {
    const user = people.get(id);
    if (!user?.email || user.status !== "active") continue;
    const perms = permissionsFor(ctx.capabilities, snapshot, await viewerFor(repos, id));
    if (!perms.can("node.read", node)) continue;
    const mode = (await ctx.platform.preferences.forReader(id, undefined)).get(replyMail);
    if (mode === "off") continue;
    if (mode === "daily") {
      const dueAt = nextDigestAt(Date.now(), ctx.settings.get(digestHour), memberTimeZone(ctx, user));
      await repos.digests.add({ userId: id, topicId: topic.id, since: post.createdAt, dueAt });
      continue;
    }
    // The mention was about this post already: one e-mail, not two.
    if (mentioned.has(id)) continue;
    const tr = t(ctx, user);
    const vars = {
      name: user.username,
      author: author.username,
      topic: ctx.censor.text(topic.title),
      board: ctx.settings.get(boardName),
      link: linkTo(ctx, urls.post(post.id)),
      unwatch: linkTo(ctx, urls.topic(topicRef(topic))),
      excerpt: excerpt(post, 300, undefined, ctx.censor.text),
    };
    await ctx.sendMail({
      to: user.email,
      subject: tr("mail-reply-subject", vars),
      text: tr("mail-reply-body", vars),
      locale: localeOf(ctx, user),
    });
  }
}

/** A member read the topic: their next reply notification can go out, and it leaves their digest. */
export async function topicVisited(ctx: AppContext, user: User | null, topic: Topic) {
  if (!user) return;
  await ctx.db.repos.watches.visited(user.id, topic.id);
  await ctx.db.repos.digests.forget(user.id, topic.id);
}

/** Local wall-clock parts of an instant in a time zone (UTC if the zone is unknown). */
function wallClock(at: number, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(at);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute"), n("second"));
}

/** The member's own time zone, else the board's (#129). */
export const memberTimeZone = (ctx: AppContext, user: User): string =>
  isTimeZone(user.timezone) ? user.timezone : ctx.settings.get(boardTimeZone);

/**
 * The next time it's `hour`:00 in the member's time zone (UTC when unset or unknown), after
 * `now`. Where daylight saving skips that hour, the digest goes out an hour later.
 */
export function nextDigestAt(now: number, hour: number, timeZone: string | null): number {
  let zone = timeZone ?? "UTC";
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
  } catch {
    zone = "UTC";
  }
  const local = wallClock(now, zone);
  const day = new Date(local);
  for (let add = 0; add < 3; add++) {
    const wanted = Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate() + add, hour);
    // The instant whose wall clock reads `wanted`: correct the offset twice for DST changes.
    let at = wanted - (wallClock(wanted, zone) - wanted);
    at += wanted - wallClock(at, zone);
    if (at > now) return at;
  }
  return now + 24 * 3600_000;
}

/** At most this many members' digests per run; the rest go out in the next one. */
const DIGESTS_PER_RUN = 200;

/**
 * Sends the digests that are due: per member, one e-mail listing each watched topic with
 * replies since they last heard about it. Topics they can no longer read, and ones whose
 * replies are all gone, are left out. Returns how many e-mails were queued.
 */
export async function sendDigests(ctx: AppContext, now = Date.now()): Promise<number> {
  const { repos } = ctx.db;
  const entries = await repos.digests.takeDue(now, DIGESTS_PER_RUN);
  if (!entries.length) return 0;
  const urls = urlsFor(ctx.settings.get(urlStyle));
  const snapshot = await loadSnapshot(repos);
  const people = await repos.users.getMany([...new Set(entries.map((e) => e.userId))]);
  const topics = await repos.topics.getMany([...new Set(entries.map((e) => e.topicId))]);
  const nodes = new Map((await repos.nodes.tree()).map((n) => [n.id, n]));
  let sent = 0;
  for (const userId of new Set(entries.map((e) => e.userId))) {
    const user = people.get(userId);
    if (!user?.email || user.status !== "active") continue;
    // A member who switched to "off" since gets nothing; "instant" still gets what was collected.
    if ((await ctx.platform.preferences.forReader(userId, undefined)).get(replyMail) === "off") continue;
    const perms = permissionsFor(ctx.capabilities, snapshot, await viewerFor(repos, userId));
    const lines: string[] = [];
    for (const entry of entries.filter((e) => e.userId === userId)) {
      const topic = topics.get(entry.topicId);
      const node = topic && nodes.get(topic.nodeId);
      if (!topic || topic.visibility !== "core:public" || !node || !perms.can("node.read", node)) continue;
      const fresh = await repos.posts.newSince(topic.id, entry.since, userId);
      if (!fresh.count || fresh.first === null) continue;
      lines.push(
        t(ctx, user)("mail-digest-topic", {
          topic: ctx.censor.text(topic.title),
          count: fresh.count,
          link: linkTo(ctx, urls.post(fresh.first)),
        }),
      );
    }
    if (!lines.length) continue;
    const tr = t(ctx, user);
    const vars = {
      name: user.username,
      board: ctx.settings.get(boardName),
      count: lines.length,
      topics: lines.join("\n\n"),
      settings: linkTo(ctx, "/account"),
    };
    await ctx.sendMail({
      to: user.email,
      subject: tr("mail-digest-subject", vars),
      text: tr("mail-digest-body", vars),
      locale: localeOf(ctx, user),
    });
    sent++;
  }
  return sent;
}

/**
 * "You have a new private message", if the recipient wants it. Never the message itself. One
 * e-mail per conversation until they open it (`first`, ADR 0035); the header counts every time.
 */
export async function afterMessage(
  ctx: AppContext,
  sent: { message: PrivateMessage; first: boolean },
  recipient: User,
  sender: User | null,
) {
  const { message } = sent;
  await live(ctx, "core.user", recipient.id, "message.received", { messageId: message.id });
  if (!sent.first || !recipient.notifyPm || !recipient.email || recipient.status !== "active") return;
  const tr = t(ctx, recipient);
  const vars = {
    name: recipient.username,
    from: sender?.username ?? ctx.settings.get(boardName),
    board: ctx.settings.get(boardName),
    link: linkTo(ctx, `/privmsg.php?mode=read&p=${message.id}`),
  };
  await ctx.sendMail({
    to: recipient.email,
    subject: tr("mail-pm-subject", vars),
    text: tr("mail-pm-body", vars),
    locale: localeOf(ctx, recipient),
  });
}

/** At most this many moderators hear about one request to join. */
const GROUP_MAILS = 10;

async function groupMail(ctx: AppContext, to: User, key: string, group: Group, member: User) {
  if (!to.email || to.status !== "active") return;
  const tr = t(ctx, to);
  const vars = {
    name: to.username,
    member: member.username,
    group: group.name,
    board: ctx.settings.get(boardName),
    link: linkTo(ctx, `/groupcp.php?g=${group.id}`),
  };
  await ctx.sendMail({
    to: to.email,
    subject: tr(`mail-group-${key}-subject`, vars),
    text: tr(`mail-group-${key}-body`, vars),
    locale: localeOf(ctx, to),
  });
}

/** Asking, withdrawing and asking again mustn't flood anyone's mailbox. */
async function mayGroupMail(ctx: AppContext, about: string, group: Group, member: User) {
  const key = `${about}:${group.id}:${member.id}`;
  const now = Date.now();
  if ((await ctx.throttles.groupMail.wait(key, now)) > 0) return false;
  await ctx.throttles.groupMail.fail(key, now);
  return true;
}

/**
 * Someone asked to join a closed group (#141): its moderators hear about it. In a group without
 * any, the board's administrators do, as only they can answer.
 */
export async function groupRequested(ctx: AppContext, group: Group, member: User) {
  if (!(await mayGroupMail(ctx, "request", group, member))) return;
  const { repos } = ctx.db;
  const page = { page: 1, perPage: GROUP_MAILS };
  const { items } = await repos.groups.roster(group.id, { pending: false, role: "moderator" }, page);
  const people = items.length
    ? items.map((m) => m.user)
    : [...(await repos.users.getMany([...(await boardAdmins(repos))].slice(0, GROUP_MAILS))).values()];
  for (const user of people) await groupMail(ctx, user, "request", group, member);
}

/** The answer to a request, or word that a moderator added them. */
export async function groupAnswered(
  ctx: AppContext,
  group: Group,
  member: User,
  answer: "accepted" | "refused" | "added",
) {
  if (await mayGroupMail(ctx, "answer", group, member)) await groupMail(ctx, member, answer, group, member);
}
