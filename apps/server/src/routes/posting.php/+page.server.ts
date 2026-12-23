// SPDX-License-Identifier: AGPL-3.0-or-later
// /posting.php — phpBB2's URL for every way of writing (M2 slice 1):
//   ?mode=newtopic&f=ID   ?mode=reply&t=ID   ?mode=quote&p=ID   ?mode=editpost&p=ID
//   ?mode=delete&p=ID (asks first; deleting is a POST)
//   ?mode=smilies (phpBB2's "more smilies" window: the smilies' own page now, #139)
// The rules live in @postmodem/core (posting.ts, polls.ts); this page only collects the form and
// shows what the core says. Plain forms; the toolbar and preview are enhancements.
// A topic's poll (#137) is part of the new-topic form and of the first post's edit form, as in
// phpBB2: "Add option" submits the form and shows it again with one more row.
import {
  boardAdmins,
  createTopic,
  deletePost,
  editPost,
  floodSeconds,
  type Id,
  maxPollOptions,
  maxPostLength,
  may,
  mayPoll,
  newMemberPosts,
  type Poll,
  type PollChange,
  type Post,
  type PostingProblem,
  type PostOptions,
  packageDenial,
  pollDays,
  reply,
  type TopicType,
} from "@postmodem/core";
import { translator } from "@postmodem/i18n";
import { error, fail, redirect } from "@sveltejs/kit";
import { nodeRef, topicRef } from "#lib/server/board.ts";
import { classicCategoryIds } from "#lib/server/links.ts";
import { afterPost } from "#lib/server/notifications.ts";
import { defaultPostOptions, quoteSource, readPostOptions, topicReview } from "#lib/server/posting.ts";
import { readerOf } from "#lib/server/reader.ts";
import { indexPosts, searchPlan } from "#lib/server/search.ts";
import { signatureRules } from "#lib/server/signatures.ts";
import { editorSmilies } from "#lib/server/smilies.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

type Mode = "newtopic" | "reply" | "quote" | "editpost" | "delete";
const MODES: Mode[] = ["newtopic", "reply", "quote", "editpost", "delete"];

const id = (v: string | null) => (v && /^\d{1,15}$/.test(v) ? Number(v) : null);

/** The poll fields as the form shows them; `position` marks an existing option. */
export interface PollValues {
  question: string;
  options: { position: number | null; text: string }[];
  days: string;
  /** The length the form started with: unchanged, an edit keeps the stored end (#137). */
  daysWas: string | null;
}

const optionsOf = ({ bbcode, smilies, signature }: Post): PostOptions => ({ bbcode, smilies, signature });

const emptyPoll = (): PollValues => ({
  question: "",
  options: [
    { position: null, text: "" },
    { position: null, text: "" },
  ],
  days: "0",
  daysWas: null,
});

const pollValues = (poll: Poll): PollValues => ({
  question: poll.question,
  options: poll.options.map((o) => ({ position: o.position, text: o.text })),
  days: String(pollDays(poll)),
  daysWas: String(pollDays(poll)),
});

/** The poll fields of a submitted form; null when the form had none (the viewer can't change it). */
function pollFromForm(form: FormData): PollValues | null {
  if (form.get("poll_fields") !== "1") return null;
  const positions = form.getAll("poll_position").map(String);
  return {
    question: String(form.get("poll_question") ?? ""),
    options: form
      .getAll("poll_option")
      .map((text, i) => ({ position: id(positions[i] ?? null), text: String(text) })),
    days: String(form.get("poll_days") ?? "0"),
    daysWas: form.has("poll_days_was") ? String(form.get("poll_days_was")) : null,
  };
}

function pollChange(values: PollValues): PollChange {
  const days = values.days.trim() === "" ? 0 : Number(values.days);
  return {
    draft: {
      question: values.question,
      options: values.options.map((o) =>
        o.position === null ? { text: o.text } : { position: o.position, text: o.text },
      ),
      days: Number.isFinite(days) ? days : -1,
      keepEnd: values.daysWas !== null && values.daysWas === values.days,
    },
  };
}

/** Everything the form is about, from the URL; 404/403 for what the viewer can't write to. */
async function context(event: Pick<RequestEvent, "url" | "locals">) {
  const { url, locals } = event;
  const mode = url.searchParams.get("mode") as Mode;
  if (!MODES.includes(mode)) error(404, "Not found");
  if (!locals.user) redirect(303, `/login.php?redirect=${encodeURIComponent(url.pathname + url.search)}`);
  const { repos } = locals.ctx.db;
  const perms = locals.perms;
  const userId = locals.user.id;

  if (mode === "newtopic") {
    const node = await repos.nodes.get(id(url.searchParams.get("f")) ?? 0);
    if (node?.kind !== "forum" || !perms.can("node.read", node)) error(404, "Not found");
    if (!may.createTopic(perms, node)) error(403, "Forbidden");
    return { mode, node, topic: null, post: null };
  }
  const topicFrom = async (topicId: Id) => {
    const topic = await repos.topics.get(topicId);
    const node =
      topic && topic.visibility === "core:public" ? await repos.nodes.get(topic.nodeId) : undefined;
    if (!topic || !node || !perms.can("node.read", node)) error(404, "Not found");
    return { topic, node };
  };
  if (mode === "reply") {
    const { topic, node } = await topicFrom(id(url.searchParams.get("t")) ?? 0);
    if (!may.reply(perms, node, topic)) error(403, "Forbidden");
    return { mode, node, topic, post: null };
  }
  const post = await repos.posts.get(id(url.searchParams.get("p")) ?? 0);
  if (post?.visibility !== "core:public") error(404, "Not found");
  const { topic, node } = await topicFrom(post.topicId);
  const allowed =
    mode === "quote"
      ? may.reply(perms, node, topic)
      : mode === "editpost"
        ? may.edit(perms, node, topic, post, userId)
        : may.delete(perms, node, topic, post, userId);
  if (!allowed) error(403, "Forbidden");
  if (mode === "editpost" || mode === "delete") {
    // Packages' access filters (EP-5) may refuse; the reader sees their reason.
    const hooks = locals.ctx.packages.contentHooks();
    const refusal = hooks.policy
      ? packageDenial(
          hooks,
          {
            action: mode === "editpost" ? "post.edit" : "post.delete",
            perms,
            userId,
            node,
            topic,
            post,
            now: Date.now(),
          },
          await boardAdmins(repos),
        )
      : null;
    if (refusal)
      error(403, translator(locals.locale)(`${refusal.package}-${refusal.code}`, refusal.params ?? {}));
  }
  return { mode, node, topic, post };
}

/** The signature the previewed post will have: its author's, who isn't always the one editing. */
async function signaturePreview(locals: App.Locals, attached: boolean, edited: Post | null) {
  const { ctx } = locals;
  if (!attached || !signatureRules(ctx.settings).shown) return "";
  const author = edited ? edited.authorId && (await ctx.db.repos.users.get(edited.authorId)) : locals.user;
  return author && author.signatureSource.trim()
    ? ctx.renderer.preview(author.signatureSource, readerOf(locals))
    : "";
}

export const load: PageServerLoad = async (event) => {
  if (event.url.searchParams.get("mode") === "smilies") redirect(301, "/smilies");
  const { mode, node, topic, post } = await context(event);
  const { repos } = event.locals.ctx.db;
  const classic =
    event.locals.urls.style === "classic"
      ? await classicCategoryIds(repos, await repos.nodes.tree())
      : undefined;
  let values = {
    title: "",
    subject: "",
    source: "",
    type: "normal" as TopicType,
    poll: null as PollValues | null,
    options:
      post && mode === "editpost"
        ? optionsOf(post)
        : await defaultPostOptions(event.locals.ctx, event.locals.user!.id),
  };
  if (post && mode === "quote") {
    const author = post.authorId ? (await repos.users.get(post.authorId))?.username : post.authorName;
    values = { ...values, source: quoteSource(author ?? "", post.source, event.locals.ctx.censor.text) };
  }
  if (post && mode === "editpost")
    values = {
      ...values,
      source: post.source,
      subject: post.subject,
      title: topic?.firstPostId === post.id ? topic.title : "",
    };
  const perms = event.locals.perms;
  // The poll: on a new topic, or the first post's edit. phpBB2 let the author change it until
  // someone voted, and moderators at any time.
  const firstPost = mode === "newtopic" || (mode === "editpost" && topic?.firstPostId === post?.id);
  const existing =
    mode === "editpost" && firstPost && topic ? await repos.polls.forTopic(topic.id) : undefined;
  const author = !!post && post.authorId === event.locals.user!.id;
  const pollEditable = firstPost
    ? existing
      ? mayPoll.change(perms, node, existing, author)
      : mayPoll.create(perms, node)
    : false;
  if (pollEditable) values.poll = existing ? pollValues(existing) : emptyPoll();
  const maxOptions = event.locals.ctx.settings.get(maxPollOptions);
  return {
    mode,
    forum: { ...nodeRef(node, classic), title: node.title },
    topic: topic ? { ...topicRef(topic), title: event.locals.ctx.censor.text(topic.title) } : null,
    postId: post?.id ?? null,
    editsTitle: mode === "newtopic" || (mode === "editpost" && topic?.firstPostId === post?.id),
    types:
      mode === "newtopic"
        ? ([
            "normal",
            ...(perms.can("topic.sticky", node) ? ["sticky"] : []),
            ...(perms.can("topic.announce", node) ? ["announcement"] : []),
          ] as TopicType[])
        : [],
    values,
    smilies: await editorSmilies(event.locals.ctx),
    signatures: signatureRules(event.locals.ctx.settings).shown,
    /** phpBB2's topic review: the latest posts, under a reply. */
    review:
      topic && (mode === "reply" || mode === "quote")
        ? await topicReview(event.locals, node, topic, readerOf(event.locals))
        : [],
    maxLength: event.locals.ctx.settings.get(maxPostLength),
    poll: {
      editable: pollEditable,
      exists: !!existing,
      /** Members have voted: a note for the moderator changing it, or for the author who can't. */
      hasVotes: !!existing && (existing.voterCount > 0 || existing.options.some((o) => o.votes > 0)),
      maxOptions: Math.max(maxOptions, existing?.options.length ?? 0),
    },
  };
};

const STATUS: Record<PostingProblem, number> = {
  "sign-in": 401,
  "not-found": 404,
  forbidden: 403,
  locked: 403,
  flood: 429,
  "title-missing": 400,
  "title-long": 400,
  "body-missing": 400,
  "body-long": 400,
  "not-last-post": 409,
  "new-member-links": 403,
  refused: 403,
  "poll-question-missing": 400,
  "poll-question-long": 400,
  "poll-options-few": 400,
  "poll-options-many": 400,
  "poll-option-long": 400,
  "poll-days": 400,
  "poll-locked": 403,
};

export const actions: Actions = {
  submit: async (event) => {
    const { mode, node, topic, post } = await context(event);
    const { locals } = event;
    const { ctx } = locals;
    const form = await event.request.formData();
    const values = {
      title: String(form.get("title") ?? ""),
      subject: String(form.get("subject") ?? ""),
      source: String(form.get("source") ?? "").replace(/\r\n/g, "\n"),
      type: (String(form.get("type") ?? "normal") || "normal") as TopicType,
      poll: pollFromForm(form),
      options: readPostOptions(
        form,
        post && mode === "editpost" ? optionsOf(post) : await defaultPostOptions(ctx, locals.user!.id),
        signatureRules(ctx.settings).shown,
      ),
    };
    const intent = form.get("intent");
    if (intent === "preview")
      return {
        values,
        preview: await ctx.renderer.preview({ source: values.source, ...values.options }, readerOf(locals), {
          mentions: true,
        }),
        previewSignature: await signaturePreview(
          locals,
          values.options.signature,
          mode === "editpost" ? post : null,
        ),
      };
    // Without JavaScript, "Add option" comes back here: the same form, one row longer.
    if (intent === "poll-add" && values.poll) {
      values.poll.options.push({ position: null, text: "" });
      return { values, addedOption: true };
    }
    const poll: PollChange | undefined = !values.poll
      ? undefined
      : intent === "poll-delete"
        ? { remove: true }
        : pollChange(values.poll);

    const now = Date.now();
    const key = String(locals.user!.id);
    const rules = {
      floodSeconds: ctx.settings.get(floodSeconds),
      newMemberPosts: ctx.settings.get(newMemberPosts),
      maxLength: ctx.settings.get(maxPostLength),
      now,
      hooks: ctx.packages.contentHooks(),
      maxPollOptions: ctx.settings.get(maxPollOptions),
    };
    const isNew = mode !== "editpost";
    if (isNew) {
      const wait = await ctx.throttles.posting.wait(key, now);
      if (wait > 0)
        return fail(429, { values, problem: "flood" as PostingProblem, waitSeconds: Math.ceil(wait / 1000) });
    }
    const result =
      mode === "newtopic"
        ? await createTopic(
            ctx.db.repos,
            locals.perms,
            locals.user,
            {
              nodeId: node.id,
              title: values.title,
              source: values.source,
              type: values.type,
              options: values.options,
              ...(poll && "draft" in poll ? { poll: poll.draft } : {}),
            },
            rules,
          )
        : mode === "editpost"
          ? await editPost(
              ctx.db.repos,
              locals.perms,
              locals.user,
              {
                postId: post!.id,
                source: values.source,
                subject: values.subject,
                options: values.options,
                ...(topic?.firstPostId === post!.id ? { title: values.title } : {}),
                ...(poll ? { poll } : {}),
              },
              rules,
            )
          : await reply(
              ctx.db.repos,
              locals.perms,
              locals.user,
              { topicId: topic!.id, source: values.source, subject: values.subject, options: values.options },
              rules,
            );
    if (!result.ok)
      return fail(STATUS[result.problem], {
        values,
        problem: result.problem,
        waitSeconds: result.waitSeconds ?? 0,
        refusal: result.refusal ?? null,
      });
    if (isNew) await ctx.throttles.posting.fail(key, now);
    // Render now, so the first reader doesn't pay for it.
    await ctx.renderer.render([result.post]);
    const happened = { topic: result.topic, post: result.post, actor: locals.user! };
    await ctx.packages.emit(
      mode === "newtopic" ? "topic.created" : mode === "editpost" ? "post.edited" : "post.created",
      happened,
      locals.requestContext,
    );
    await indexPosts(ctx.db.repos, [result.post], searchPlan(ctx.packages.searchContributions()));
    if (mode !== "editpost") await afterPost(ctx, locals.urls, result.topic, result.post, locals.user!);
    ctx.log.info(mode === "editpost" ? "post edited" : "post created", {
      postId: result.post.id,
      userId: locals.user!.id,
    });
    redirect(303, locals.urls.post(result.post.id));
  },
  delete: async (event) => {
    const { post, node } = await context(event);
    const { locals } = event;
    const result = await locals.ctx.db.repos.transaction(async (tx) => {
      const deleted = await deletePost(tx, locals.perms, locals.user, post!.id, {
        hooks: locals.ctx.packages.contentHooks(),
      });
      if (deleted.ok && deleted.firstPostChanged && deleted.topic.firstPostId !== null) {
        const first = await tx.posts.get(deleted.topic.firstPostId);
        if (first) await indexPosts(tx, [first]);
      }
      return deleted;
    });
    if (!result.ok)
      return fail(STATUS[result.problem], { problem: result.problem, refusal: result.refusal ?? null });
    locals.ctx.log.info("post deleted", { postId: post!.id, userId: locals.user!.id });
    await locals.ctx.packages.emit("post.deleted", {
      topic: result.topic,
      post: result.post,
      actor: locals.user!,
      topicDeleted: !!result.topicDeleted,
    });
    redirect(
      303,
      result.topicDeleted ? locals.urls.forum(nodeRef(node)) : locals.urls.topic(topicRef(result.topic)),
    );
  },
};
