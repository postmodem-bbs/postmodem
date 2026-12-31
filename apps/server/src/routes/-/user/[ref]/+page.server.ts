// SPDX-License-Identifier: AGPL-3.0-or-later
// A public profile, in any URL style (ADR 0012): /profile.php?mode=viewprofile&u=ID,
// /u/ID-slug or /user/slug: public fields, the post count and recent topics in forums the
// viewer may read; the avatar, rank and signature, and ways to get in touch (#132), as
// phpBB2's viewprofile had them, with its share of all posts and posts a day, and whether the
// member is on the board now.
import { memberEmail, reachableByMail } from "@postmodem/core";
import { error } from "@sveltejs/kit";
import { avatarUrl, rankView } from "#lib/server/board.ts";
import { absoluteUrl, ensureCanonical, resolveUser } from "#lib/server/links.ts";
import { hiddenMembers, mayShowOnline, ONLINE_WINDOW_MS } from "#lib/server/online.ts";
import { postStats } from "#lib/server/profile.ts";
import { shownFields } from "#lib/server/profile-fields.ts";
import { readerOf } from "#lib/server/reader.ts";
import { signatureRules } from "#lib/server/signatures.ts";
import type { PageServerLoad } from "./$types";

const RECENT_TOPICS = 10;

export const load: PageServerLoad = async ({ url, params, locals }) => {
  const user = await resolveUser(locals.ctx.db.repos, params.ref);
  // Accounts that never became members (or were removed) have no public profile.
  if (!user || user.status === "pending" || user.status === "deleted" || user.origin !== "local")
    error(404, "Not found");
  const ref = { id: user.id, slug: user.slug };
  ensureCanonical(url, locals.urls.user(ref));
  // Who's online (ADR 0033): reading a profile, never whose.
  locals.place = { kind: "profile", id: null };
  const { repos } = locals.ctx.db;
  const readable = (await repos.nodes.tree()).filter(
    (n) => n.kind === "forum" && locals.perms.can("node.read", n),
  );
  const titles = new Map(readable.map((n) => [n.id, n.title]));
  const topics = await repos.topics.recentByAuthor(user.id, [...titles.keys()], RECENT_TOPICS);
  const now = Date.now();
  // The board index's "who is online" counts the same window, so the two always agree.
  // A member who hides their status shows as online only to themselves and to those who may
  // see hidden members (#134).
  const hidden = (await hiddenMembers(locals.ctx.platform, [user.id])).has(user.id);
  const online =
    mayShowOnline(locals.perms, user.id, hidden) &&
    (await repos.sessions.activeUserIds(now - ONLINE_WINDOW_MS, now)).includes(user.id);
  const total = readable.reduce((sum, n) => sum + n.postCount, 0);
  return {
    recentTopics: topics.map((t) => ({
      ref: { id: t.id, slug: t.slug },
      title: locals.ctx.censor.text(t.title),
      at: t.createdAt,
      forum: titles.get(t.nodeId) ?? "",
    })),
    profile: {
      ...ref,
      username: user.username,
      joined: user.createdAt,
      lastSeen: user.lastSeenAt,
      posts: user.postCount,
      postStats: postStats(user.postCount, total, user.createdAt, now),
      online: user.status === "active" && online,
      /** Online, but hidden from everyone who isn't the member or allowed to see them. */
      onlineHidden: hidden,
      rank: rankView(await repos.ranks.all(), user, locals.locale),
      fields: (await shownFields(locals, [user], "profile")).get(user.id) ?? [],
      avatar: avatarUrl(user.avatar),
      signature:
        signatureRules(locals.ctx.settings).shown && user.signatureSource.trim()
          ? await locals.ctx.renderer.preview(user.signatureSource, readerOf(locals))
          : "",
    },
    contact: {
      // Not to oneself; a guest is offered the links and asked to sign in first, as in phpBB2.
      self: locals.user?.id === user.id,
      message: user.status === "active" && (!locals.user || locals.perms.can("pm.send", null)),
      email: reachableByMail(user, locals.ctx.settings.get(memberEmail)),
    },
    canonical: absoluteUrl(locals.ctx.config.publicUrl, locals.urls.user(ref)),
  };
};
