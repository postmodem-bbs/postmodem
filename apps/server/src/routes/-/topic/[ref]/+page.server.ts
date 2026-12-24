// SPDX-License-Identifier: AGPL-3.0-or-later
// A topic, in any URL style (ADR 0012): /viewtopic.php?t=ID&start=N, /t/ID-slug?page=N or
// /topic/slug?page=N all land here (hooks.ts) and are redirected to the canonical one.

import { endPoll, type User, votePoll } from "@postmodem/core";
import { error, fail, redirect } from "@sveltejs/kit";
import { loadTopic, POSTS_PER_PAGE, topicRef } from "#lib/server/board.ts";
import { jsonLdTag } from "#lib/server/jsonld.ts";
import { loadJumpbox } from "#lib/server/jumpbox.ts";
import { absoluteUrl, classicCategoryIds, ensureCanonical, resolveTopic } from "#lib/server/links.ts";
import { topicVisited } from "#lib/server/notifications.ts";
import { forRequest } from "#lib/server/packages.ts";
import { TOPIC_VIEWS } from "#lib/server/platform.ts";
import { shownFields } from "#lib/server/profile-fields.ts";
import { readerOf } from "#lib/server/reader.ts";
import { signatureRules } from "#lib/server/signatures.ts";
import { editorSmilies } from "#lib/server/smilies.ts";
import { requestedStart } from "#lib/urls.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, params, locals }) => {
  const { repos } = locals.ctx.db;
  const urls = locals.urls;
  const topic = await resolveTopic(repos, params.ref);
  if (!topic) error(404, "Not found");
  const data = await loadTopic(
    repos,
    locals.perms,
    (posts, node) =>
      locals.ctx.renderer.render(posts, (keys) =>
        locals.ctx.packages.visibleRenderHoles({ topic, node, perms: locals.perms }, keys),
      ),
    {
      add: (id) => locals.ctx.platform.counters.hit(TOPIC_VIEWS, id),
      pending: async (id) =>
        (await locals.ctx.platform.counters.pending(TOPIC_VIEWS, [id])).get(String(id)) ?? 0,
    },
    topic,
    requestedStart(url.searchParams, POSTS_PER_PAGE),
    urls.style === "classic" ? await classicCategoryIds(repos, await repos.nodes.tree()) : undefined,
    locals.ctx.packages.contentHooks(),
    locals.locale,
    locals.ctx.censor.text,
  );
  if (!data) error(404, "Not found");
  if ("denied" in data) error(data.denied, data.denied === 403 ? "Forbidden" : "Not found");
  if ("movedTo" in data && data.movedTo) redirect(301, urls.topic(data.movedTo));
  ensureCanonical(url, urls.topic(data.topic, data.start));
  // Who's online: only now, so a refused or moved page is never recorded. The topic, not only its
  // forum as in phpBB2 (ADR 0033).
  locals.place = { kind: "topic", id: topic.id };

  // Packages: the "viewed" event (read marks) and their slots on this page.
  const pkg = forRequest(locals);
  await locals.ctx.packages.emit("topic.viewed", {
    topic,
    viewer: locals.perms.viewer,
    lastPostAt: topic.lastPostAt,
  });
  await topicVisited(locals.ctx, locals.user, topic);
  const watching = locals.user ? await repos.watches.isWatching(locals.user.id, topic.id) : null;
  const node = await repos.nodes.get(topic.nodeId);
  const raw = await repos.posts.getMany(data.posts.map((p) => p.id));
  const postSlots = Object.fromEntries(
    await pkg.postActions(
      { topic, ...(node ? { node } : {}) },
      data.posts.flatMap((p) => (raw.has(p.id) ? [raw.get(p.id)!] : [])),
    ),
  );
  const afterPosts = await pkg.slot("topic.afterPosts", { topic, node });
  // Signatures (phpBB2 showed them under every post): rendered once per author per page, and
  // not at all while the board has them switched off (#135).
  const reader = readerOf(locals);
  const authors = signatureRules(locals.ctx.settings).shown
    ? await repos.users.getMany(
        data.posts.flatMap((p) => (p.authorRef && raw.get(p.id)?.signature ? [p.authorRef.id] : [])),
      )
    : new Map<number, User>();
  const signatures = new Map<number, string>();
  for (const [id, u] of authors)
    if (u.signatureSource.trim())
      signatures.set(id, await locals.ctx.renderer.preview(u.signatureSource, reader));

  // The authors' profile fields (#150), where the board placed them: one query per place.
  const authorIds = [...new Set(data.posts.flatMap((p) => (p.authorRef ? [p.authorRef.id] : [])))].map(
    (id) => ({ id }),
  );
  const [cardFields, aboveFields, belowFields] = await Promise.all([
    shownFields(locals, authorIds, "author"),
    shownFields(locals, authorIds, "above"),
    shownFields(locals, authorIds, "below"),
  ]);

  // The renderer has already resolved private fragments for this topic reader.
  const { messages } = reader;
  const site = locals.ctx.config.publicUrl;
  return {
    ...data,
    jumpbox: await loadJumpbox(repos, locals.perms),
    forumId: topic.nodeId,
    canonical: absoluteUrl(site, urls.topic(data.topic, data.start)),
    description: data.summary?.description ?? "",
    jsonLd: data.summary ? jsonLdTag(discussionPosting(data, site, urls)) : "",
    posts: data.posts.map((p) => ({
      signature: (raw.get(p.id)?.signature && p.authorRef && signatures.get(p.authorRef.id)) || "",
      authorFields: {
        card: (p.authorRef && cardFields.get(p.authorRef.id)) || [],
        above: (p.authorRef && aboveFields.get(p.authorRef.id)) || [],
        below: (p.authorRef && belowFields.get(p.authorRef.id)) || [],
      },
      ...p,
      slots: postSlots[p.id] ?? [],
      html: locals.ctx.renderer.forReader(p.html, locals.user?.username ?? null, messages),
    })),
    afterPosts,
    // Only for a page that has an editor on it (quick reply).
    smilies: afterPosts.some((i) => i.kind === "form" && i.fields.some((f) => f.type === "editor"))
      ? await editorSmilies(locals.ctx)
      : null,
    watching,
  };
};

// The poll (#137): voting and ending it are form posts to this page (?/vote, ?/endPoll), so
// they work without JavaScript and a refusal is shown above the ballot.
const VOTE_STATUS = {
  "sign-in": 401,
  "not-found": 404,
  forbidden: 403,
  locked: 403,
  ended: 409,
  "already-voted": 409,
  "no-option": 400,
} as const;

export const actions: Actions = {
  vote: async ({ params, request, locals }) => {
    const topic = await resolveTopic(locals.ctx.db.repos, params.ref);
    if (!topic) error(404, "Not found");
    const form = await request.formData();
    const raw = String(form.get("position") ?? "");
    const position = /^\d{1,9}$/.test(raw) ? Number(raw) : null;
    const result = await votePoll(locals.ctx.db.repos, locals.perms, locals.user, {
      topicId: topic.id,
      position,
    });
    if (!result.ok) return fail(VOTE_STATUS[result.problem], { pollProblem: result.problem });
    await locals.ctx.packages.emit(
      "poll.voted",
      { topic: result.topic, poll: result.poll, actor: locals.user! },
      locals.requestContext,
    );
    redirect(303, `${locals.urls.topic(topicRef(result.topic))}#poll`);
  },
  endPoll: async ({ params, locals }) => {
    const topic = await resolveTopic(locals.ctx.db.repos, params.ref);
    if (!topic) error(404, "Not found");
    const result = await endPoll(locals.ctx.db.repos, locals.perms, locals.user, topic.id);
    if (!result.ok)
      return fail(result.problem === "ended" ? 409 : VOTE_STATUS[result.problem], {
        pollProblem: result.problem,
      });
    redirect(303, `${locals.urls.topic(topicRef(result.topic))}#poll`);
  },
};

/** schema.org DiscussionForumPosting for a topic's first page (DESIGN, M1 slice 3). */
function discussionPosting(
  data: NonNullable<Awaited<ReturnType<typeof loadTopic>>> & { posts: unknown[] },
  site: string,
  urls: App.Locals["urls"],
) {
  if (!("topic" in data) || !data.summary) return null;
  const { topic, summary } = data;
  const iso = (ms: number) => new Date(ms).toISOString();
  return {
    "@context": "https://schema.org",
    "@type": "DiscussionForumPosting",
    headline: topic.title,
    url: absoluteUrl(site, urls.topic(topic)),
    text: summary.text,
    datePublished: iso(topic.createdAt),
    ...(topic.lastPostAt ? { dateModified: iso(topic.lastPostAt) } : {}),
    author: {
      "@type": "Person",
      name: summary.author.author,
      ...(summary.author.authorRef ? { url: absoluteUrl(site, urls.user(summary.author.authorRef)) } : {}),
    },
    interactionStatistic: [
      {
        "@type": "InteractionCounter",
        interactionType: "https://schema.org/CommentAction",
        userInteractionCount: topic.replies,
      },
      {
        "@type": "InteractionCounter",
        interactionType: "https://schema.org/ViewAction",
        userInteractionCount: topic.viewCount,
      },
    ],
  };
}
