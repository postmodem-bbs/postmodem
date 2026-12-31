// SPDX-License-Identifier: AGPL-3.0-or-later
// reports (Przemo's report.php): ?p=ID reports a post, ?pm=ID a private message one received
// (ADR 0035); ?mode=queue is the moderators' queue and ?mode=message&id=N one reported message,
// for board-wide staff; opening it goes into the audit log.
// The store and the rules about who sees what are in @postmodem/modules (reports.ts).

import { defaultLocale, systemMessage, type User } from "@postmodem/core";
import { negotiate, translator } from "@postmodem/i18n";
import { excerpt } from "@postmodem/markup";
import {
  mayReviewMessages,
  messageReportsStore,
  REPORT_CONTEXT,
  REPORT_REASON_MAX,
  REPORTS_CHANNEL,
  reportsFor,
  reportsStore,
} from "@postmodem/modules";
import { error, fail, redirect } from "@sveltejs/kit";
import { topicRef } from "#lib/server/board.ts";
import { afterMessage, live } from "#lib/server/notifications.ts";
import { readerOf } from "#lib/server/reader.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

function guard({ locals, url }: Pick<RequestEvent, "locals" | "url">) {
  if (!locals.ctx.packages.isEnabled("reports")) error(404, "Not found");
  if (!locals.user) redirect(303, `/login.php?redirect=${encodeURIComponent(url.pathname + url.search)}`);
  const raw = locals.ctx.db.kysely.withoutPlugins();
  return { user: locals.user, store: reportsStore(raw), messages: messageReportsStore(raw) };
}

const pmOf = (url: URL) => Number(/^\d{1,15}$/.exec(url.searchParams.get("pm") ?? "")?.[0] ?? 0);

/**
 * The private message being reported and up to REPORT_CONTEXT before it, as the member sees them:
 * one they received and have opened, so its text can't change any more. A message they haven't
 * opened isn't part of it either.
 */
async function reportableMessage({ locals, url }: Pick<RequestEvent, "locals" | "url">, user: User) {
  const { repos } = locals.ctx.db;
  const message = await repos.messages.get(pmOf(url), user.id);
  if (!message || message.recipientId !== user.id || !message.senderId || message.senderId === user.id)
    error(404, "Not found");
  if (message.readAt === null) redirect(303, `/privmsg.php?mode=read&p=${message.id}`);
  const context = await repos.messages.context(message.id, user.id, REPORT_CONTEXT);
  return context.filter((m) => m.senderId === user.id || m.readAt !== null);
}

/** Tells the reporter how it ended, as a message from the board, in their language. */
async function tellReporter(
  { locals }: Pick<RequestEvent, "locals">,
  reporterId: number,
  body: "reports-closed-body" | "reports-closed-message-body",
  vars: Record<string, string>,
) {
  const reporter = await locals.ctx.db.repos.users.get(reporterId);
  if (reporter?.status !== "active") return;
  const tr = translator(
    negotiate({
      requested: reporter.locale ?? undefined,
      boardDefault: locals.ctx.settings.get(defaultLocale),
    }),
  );
  const sent = await systemMessage(locals.ctx.db.repos, {
    recipientId: reporter.id,
    subject: tr("reports-closed-subject"),
    source: tr(body, vars),
  });
  if (sent) await afterMessage(locals.ctx, { ...sent, first: true }, reporter, null);
}

const outcomeOf = (form: FormData) =>
  String(form.get("outcome") ?? "")
    .trim()
    .slice(0, 500);

/** The post being reported, if the member may report it (not their own, readable forum). */
async function reportable({ locals, url }: Pick<RequestEvent, "locals" | "url">, userId: number) {
  const { repos } = locals.ctx.db;
  const post = await repos.posts.get(Number(url.searchParams.get("p")) || 0);
  const topic = post?.visibility === "core:public" ? await repos.topics.get(post.topicId) : undefined;
  const node = topic?.visibility === "core:public" ? await repos.nodes.get(topic.nodeId) : undefined;
  if (!post || !topic || !node || !locals.perms.can("node.read", node)) error(404, "Not found");
  if (post.authorId === userId || !locals.perms.can("reports.create", node)) error(403, "Forbidden");
  return { post, topic };
}

export const load: PageServerLoad = async (event) => {
  const { user, store, messages } = guard(event);
  const { repos } = event.locals.ctx.db;
  const censor = event.locals.ctx.censor.text;
  const reviews = mayReviewMessages(event.locals.perms);
  if (event.url.searchParams.get("mode") === "message") {
    if (!reviews) error(403, "Forbidden");
    const report = await messages.get(Number(event.url.searchParams.get("id")) || 0);
    if (!report || report.status !== "open") error(404, "Not found");
    // Before anything is shown: no record, no reading.
    await repos.audit.append({
      actorId: user.id,
      action: "reports.messageOpened",
      targetType: "message",
      targetId: String(report.messageId),
      details: { report: report.id },
    });
    const people = await repos.users.getMany(
      [report.reporterId, ...report.copy.map((m) => m.senderId)].filter((i): i is number => i !== null),
    );
    const t = translator(event.locals.locale);
    const name = (id: number | null) => {
      const u = id === null ? undefined : people.get(id);
      return u && u.status !== "deleted" ? u.username : t("deleted-user");
    };
    return {
      mode: "message" as const,
      report: {
        id: report.id,
        reason: report.reason,
        at: report.createdAt,
        reporter: name(report.reporterId),
      },
      messages: await Promise.all(
        report.copy.map(async (m) => ({
          id: m.id,
          author: name(m.senderId),
          subject: censor(m.subject),
          at: m.createdAt,
          reported: m.id === report.messageId,
          html: await event.locals.ctx.renderer.preview(m.source, readerOf(event.locals)),
        })),
      ),
    };
  }
  if (event.url.searchParams.get("mode") === "queue") {
    const open = await reportsFor(store, repos, event.locals.perms);
    if (
      !open.length &&
      !reviews &&
      ![...(await repos.nodes.tree())].some((n) => event.locals.perms.can("moderate.reports", n))
    )
      error(403, "Forbidden");
    const reported = reviews ? await messages.open() : [];
    const people = await repos.users.getMany([
      ...open.flatMap((o) => [o.report.reporterId, ...(o.post.authorId ? [o.post.authorId] : [])]),
      ...reported.map((r) => r.reporterId),
    ]);
    const topics = await repos.topics.getMany(open.map((o) => o.post.topicId));
    return {
      mode: "queue" as const,
      messages: reported.map((r) => ({
        id: r.id,
        at: r.createdAt,
        reporter: people.get(r.reporterId)?.username ?? "",
      })),
      reports: open.map(({ report, post, node }) => ({
        id: report.id,
        reason: report.reason,
        at: report.createdAt,
        reporter: people.get(report.reporterId)?.username ?? "",
        postId: post.id,
        author: (post.authorId && people.get(post.authorId)?.username) || post.authorName,
        excerpt: excerpt(post, 200, undefined, censor),
        forum: node.title,
        topic: topics.get(post.topicId)
          ? { ...topicRef(topics.get(post.topicId)!), title: censor(topics.get(post.topicId)!.title) }
          : null,
      })),
    };
  }
  if (event.url.searchParams.has("pm")) {
    const context = await reportableMessage(event, user);
    const message = context.at(-1)!;
    return {
      mode: "report-message" as const,
      already: await messages.openBy(message.id, user.id),
      message: { id: message.id, excerpt: excerpt(message.source, 300, undefined, censor) },
    };
  }
  const { post, topic } = await reportable(event, user.id);
  return {
    mode: "report" as const,
    already: !!(await store.openBy(post.id, user.id)),
    post: { id: post.id, excerpt: excerpt(post, 300, undefined, censor) },
    topic: { ...topicRef(topic), title: censor(topic.title) },
  };
};

export const actions: Actions = {
  report: async (event) => {
    const { user } = guard(event);
    const copy = event.url.searchParams.has("pm") ? await reportableMessage(event, user) : null;
    const post = copy ? null : (await reportable(event, user.id)).post;
    const form = await event.request.formData();
    const reason = String(form.get("reason") ?? "").trim();
    if (!reason || [...reason].length > REPORT_REASON_MAX) return fail(400, { error: "reason", reason });
    // Reports count as posts for the volume throttle: one report per post per member anyway.
    const key = String(user.id);
    const now = Date.now();
    if ((await event.locals.ctx.throttles.posting.wait(key, now)) > 0)
      return fail(429, { error: "reason", reason });
    const created = await event.locals.ctx.db.repos.transaction(async (tx) => {
      const account = await tx.users.get(user.id, { forUpdate: true });
      if (account?.status !== "active") error(403, "Forbidden");
      if (copy) {
        const messages = messageReportsStore(tx.raw);
        if (await messages.openBy(copy.at(-1)!.id, user.id)) return false;
        await messages.create({
          reporterId: user.id,
          reason,
          copy: copy.map(({ id, senderId, subject, source, createdAt }) => ({
            id,
            senderId,
            subject,
            source,
            createdAt,
          })),
          now,
        });
        return true;
      }
      const store = reportsStore(tx.raw);
      if (!post || (await store.openBy(post.id, user.id))) return false;
      await store.create({ postId: post.id, reporterId: user.id, reason, now });
      return true;
    });
    if (created) {
      await live(event.locals.ctx, REPORTS_CHANNEL, null, "changed");
      await event.locals.ctx.throttles.posting.fail(key, now);
      event.locals.ctx.log.info(copy ? "private message reported" : "post reported", {
        [copy ? "messageId" : "postId"]: copy ? copy.at(-1)!.id : post!.id,
        by: user.id,
      });
    }
    return { sent: true };
  },
  close: async (event) => {
    const { user, store } = guard(event);
    const form = await event.request.formData();
    const report = await store.get(Number(form.get("id")) || 0);
    if (!report || report.status !== "open") error(404, "Not found");
    const post = await event.locals.ctx.db.repos.posts.get(report.postId);
    const node = post && (await event.locals.ctx.db.repos.nodes.get(post.nodeId));
    // A report about a post that's gone can be closed by any moderator who sees the queue.
    if (node && !event.locals.perms.can("moderate.reports", node)) error(403, "Forbidden");
    const outcome = outcomeOf(form);
    await store.close(report.id, user.id, outcome);
    await live(event.locals.ctx, REPORTS_CHANNEL, null, "changed");
    await tellReporter(event, report.reporterId, "reports-closed-body", {
      link: new URL(event.locals.urls.post(report.postId), event.locals.ctx.config.publicUrl).href,
      outcome: outcome ? `\n\n${outcome}` : "",
    });
    await event.locals.ctx.db.repos.audit.append({
      actorId: user.id,
      action: "reports.closed",
      targetType: "post",
      targetId: String(report.postId),
      details: { report: report.id, outcome },
    });
    return { closed: report.id };
  },
  closeMessage: async (event) => {
    const { user, messages } = guard(event);
    if (!mayReviewMessages(event.locals.perms)) error(403, "Forbidden");
    const form = await event.request.formData();
    const report = await messages.get(Number(form.get("id")) || 0);
    const outcome = outcomeOf(form);
    if (!report || !(await messages.close(report.id, user.id, outcome))) error(404, "Not found");
    await live(event.locals.ctx, REPORTS_CHANNEL, null, "changed");
    await tellReporter(event, report.reporterId, "reports-closed-message-body", {
      outcome: outcome ? `\n\n${outcome}` : "",
    });
    await event.locals.ctx.db.repos.audit.append({
      actorId: user.id,
      action: "reports.messageClosed",
      targetType: "message",
      targetId: String(report.messageId),
      details: { report: report.id, outcome },
    });
    redirect(303, "/report.php?mode=queue");
  },
};
