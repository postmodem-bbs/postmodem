// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/users/[id]: an admin edits a member (#136), as phpBB2's admin_users did: name and
// e-mail address, profile, signature, avatar, rank, preferences, switching the account off and
// on, and deleting it. Gated by admin.users; every change goes into the audit log.
import {
  disallowedUsernames,
  type Id,
  renameMember,
  setMemberActive,
  setMemberEmail,
  type User,
} from "@postmodem/core";
import { error, fail, redirect } from "@sveltejs/kit";
import { avatarActions, avatarSection } from "#lib/server/account-avatar.ts";
import { adminAudit, requireAdmin } from "#lib/server/admin.ts";
import { rankTitle } from "#lib/server/board.ts";
import {
  eraseMember,
  postsKept,
  profileSection,
  regionalSection,
  saveProfile,
  saveRegional,
} from "#lib/server/members.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

/** The member being edited: a local account that isn't deleted. */
async function member({
  locals,
  url,
  params,
}: Pick<RequestEvent, "locals" | "url" | "params">): Promise<User> {
  requireAdmin(locals, url, "admin.users");
  const id = Number(params.id);
  const user = Number.isSafeInteger(id) && id > 0 ? await locals.ctx.db.repos.users.get(id) : undefined;
  if (!user || user.status === "deleted" || user.origin !== "local") error(404, "Not found");
  return user;
}

export const load: PageServerLoad = async (event) => {
  const user = await member(event);
  const { locals } = event;
  event.setHeaders({ "cache-control": "no-store" });
  const ranks = (await locals.ctx.db.repos.ranks.all()).filter((r) => r.special);
  return {
    member: {
      id: user.id,
      name: user.username,
      email: user.email ?? "",
      status: user.status,
      rankId: user.rankId,
      self: user.id === locals.user!.id,
    },
    ranks: ranks.map((r) => ({ id: r.id, title: rankTitle(r, locals.locale) })),
    profile: await profileSection(locals, user),
    regional: await regionalSection(locals, user),
    avatar: await avatarSection(event, user.avatar),
    postsKept: postsKept(locals.ctx),
  };
};

const actorOf = (event: Pick<RequestEvent, "locals">): Id => event.locals.user!.id;

export const actions: Actions = {
  account: async (event) => {
    const user = await member(event);
    const { ctx } = event.locals;
    const form = await event.request.formData();
    const username = String(form.get("username") ?? "");
    const email = String(form.get("email") ?? "");
    const typed = { username: username.slice(0, 100), email: email.slice(0, 254) };
    const renamed = await renameMember(ctx.db.repos, user.id, username, {
      disallowed: ctx.settings.get(disallowedUsernames),
      actorId: actorOf(event),
    });
    if (renamed) return fail(400, { section: "account", errors: { username: renamed }, typed });
    // An imported member may have no address; leaving it empty keeps it that way.
    if (email.trim() || user.email) {
      const problem = await setMemberEmail(ctx.db.repos, user.id, email, actorOf(event));
      if (problem) return fail(400, { section: "account", errors: { email: problem }, typed });
    }
    return { section: "account", saved: true };
  },
  profile: async (event) => {
    const user = await member(event);
    const failed = await saveProfile(event.locals.ctx, user, await event.request.formData());
    if (failed) return fail(400, { section: "profile", ...failed });
    await adminAudit(event.locals, "user.profile-edited", "user", user.id);
    return { section: "profile", saved: true };
  },
  regional: async (event) => {
    const user = await member(event);
    const errors = await saveRegional(event.locals.ctx, user.id, await event.request.formData());
    if (errors) return fail(400, { section: "regional", errors });
    await adminAudit(event.locals, "user.preferences-edited", "user", user.id);
    return { section: "regional", saved: true };
  },
  avatarUpload: async (event) => {
    const user = await member(event);
    const result = await avatarActions.avatarUpload(event, user.id);
    if ("saved" in result) await adminAudit(event.locals, "user.avatar-changed", "user", user.id);
    return result;
  },
  avatarGallery: async (event) => {
    const user = await member(event);
    const result = await avatarActions.avatarGallery(event, user.id);
    if ("saved" in result) await adminAudit(event.locals, "user.avatar-changed", "user", user.id);
    return result;
  },
  avatarRemove: async (event) => {
    const user = await member(event);
    const result = await avatarActions.avatarRemove(event, user.id);
    await adminAudit(event.locals, "user.avatar-removed", "user", user.id);
    return result;
  },
  /** Gives a special rank, or "none" for the post-count rank (as /admin/ranks does). */
  rank: async (event) => {
    const user = await member(event);
    const { repos } = event.locals.ctx.db;
    const choice = String((await event.request.formData()).get("rank") ?? "none");
    const rank = choice === "none" ? undefined : await repos.ranks.get(Number(choice));
    if (choice !== "none" && !rank?.special) return fail(400, { section: "rank", error: "rank" });
    await repos.users.update(user.id, { rankId: rank?.id ?? null });
    await adminAudit(event.locals, "rank.assigned", "user", user.id, { rankId: rank?.id ?? null });
    return { section: "rank", saved: true };
  },
  deactivate: async (event) => {
    const user = await member(event);
    if (!(await setMemberActive(event.locals.ctx.db.repos, user.id, false, actorOf(event))))
      return fail(400, { section: "status", error: "status" });
    return { section: "status", saved: true };
  },
  reactivate: async (event) => {
    const user = await member(event);
    if (!(await setMemberActive(event.locals.ctx.db.repos, user.id, true, actorOf(event))))
      return fail(400, { section: "status", error: "status" });
    return { section: "status", saved: true };
  },
  delete: async (event) => {
    const user = await member(event);
    if (user.id === actorOf(event)) return fail(400, { section: "delete", error: "self" });
    const form = await event.request.formData();
    if (form.get("confirm") !== "on") return fail(400, { section: "delete", error: "confirm" });
    await eraseMember(event.locals.ctx, user, actorOf(event));
    redirect(303, `/admin/users?deleted=${encodeURIComponent(user.username)}`);
  },
};
