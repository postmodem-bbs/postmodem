// SPDX-License-Identifier: AGPL-3.0-or-later
// Helpers for posting.php that aren't rules (those are in @postmodem/core posting.ts).
import {
  allowBbcode,
  allowSmilies,
  attachSignature,
  type Id,
  type Node,
  type PostOptions,
  type Topic,
} from "@postmodem/core";
import { AUTOLINK_RE, mapSourceText, stripHidden } from "@postmodem/markup";
import type { readerOf } from "./reader.ts";

/**
 * Quoting copies the source, minus [hide] blocks and with the word censor applied (#138, as
 * phpBB2 did): quoting must not reveal what reading doesn't. Tags and link addresses stay.
 */
export function quoteSource(
  author: string,
  source: string,
  censor: (text: string) => string = (text) => text,
): string {
  const body = mapSourceText(stripHidden(source), (text) =>
    text
      .split(AUTOLINK_RE) // the capturing group puts the links at odd indexes
      .map((piece, i) => (i % 2 ? piece : censor(piece)))
      .join(""),
  ).trim();
  const name = author.replace(/["\]]/g, "");
  return `[quote="${name}"]${body}[/quote]\n`;
}

type Ctx = App.Locals["ctx"];

/** What a member's new posts start with: their preferences (phpBB2 user_attachsig and so on). */
export async function defaultPostOptions(ctx: Ctx, userId: Id): Promise<PostOptions> {
  const prefs = await ctx.platform.preferences.forReader(userId, undefined);
  return {
    bbcode: prefs.get(allowBbcode),
    smilies: prefs.get(allowSmilies),
    signature: prefs.get(attachSignature),
  };
}

/**
 * The switches of a submitted form (#140). A form without them (quick reply) says so by leaving
 * out `post_options`, as an unticked box and a missing one look the same. The signature's box is
 * missing while the board has signatures off.
 */
export function readPostOptions(form: FormData, otherwise: PostOptions, signatures: boolean): PostOptions {
  if (form.get("post_options") !== "1") return otherwise;
  return {
    bbcode: form.get("disable_bbcode") !== "on",
    smilies: form.get("disable_smilies") !== "on",
    signature: signatures ? form.get("attach_sig") === "on" : otherwise.signature,
  };
}

/** As many posts as phpBB2's topic review showed: a page of the topic. */
export const TOPIC_REVIEW = 15;

/** The topic's latest posts for the reply form, newest first, as this reader sees them. */
export async function topicReview(
  locals: App.Locals,
  node: Node,
  topic: Topic,
  reader: ReturnType<typeof readerOf>,
) {
  const { ctx } = locals;
  const posts = await ctx.db.repos.posts.latestInTopic(topic.id, TOPIC_REVIEW);
  const html = await ctx.renderer.render(posts, (keys) =>
    ctx.packages.visibleRenderHoles({ topic, node, perms: locals.perms }, keys),
  );
  const authors = await ctx.db.repos.users.getMany(posts.flatMap((p) => (p.authorId ? [p.authorId] : [])));
  return posts.map((p) => ({
    id: p.id,
    author: (p.authorId && authors.get(p.authorId)?.username) || p.authorName,
    at: p.createdAt,
    subject: ctx.censor.text(p.subject),
    html: ctx.renderer.forReader(html.get(p.id) ?? "", locals.user?.username ?? null, reader.messages),
  }));
}
