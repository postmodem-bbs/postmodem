// SPDX-License-Identifier: AGPL-3.0-or-later
// /account — a member's own settings (phpBB2's profile.php?mode=editprofile, which redirects
// here): profile fields, signature, notifications, time and language, credentials and account
// deletion.
import {
  confirmEmailChange,
  emailProblem,
  findBan,
  hashPassword,
  PASSWORD_MIN,
  passwordProblem,
  pendingEmailChange,
  requestEmailChange,
  verifyPassword,
} from "@postmodem/core";
import { fail, redirect } from "@sveltejs/kit";
import { avatarActions, avatarSection } from "#lib/server/account-avatar.ts";
import { clearSessionCookie } from "#lib/server/auth.ts";
import { mayMail, queueAccountMail } from "#lib/server/emails.ts";
import {
  eraseMember,
  postsKept,
  profileSection,
  regionalSection,
  saveProfile,
  saveRegional,
} from "#lib/server/members.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

function me({ locals, url }: Pick<RequestEvent, "locals" | "url">) {
  if (!locals.user) redirect(303, `/login.php?redirect=${encodeURIComponent(url.pathname + url.search)}`);
  return locals.user;
}

export const load: PageServerLoad = async (event) => {
  // Re-read: after a save, locals.user is still the copy from before it.
  const user = (await event.locals.ctx.db.repos.users.get(me(event).id))!;
  const token = event.url.searchParams.get("email-token");
  const targetEmail =
    token === null ? undefined : await pendingEmailChange(event.locals.ctx.db.repos, user.id, token);
  if (token !== null) event.setHeaders({ "cache-control": "no-store" });
  return {
    emailConfirmation: token === null ? null : { token: targetEmail ? token : null, targetEmail },
    emailChanged: event.url.searchParams.has("email-changed"),
    username: user.username,
    email: user.email ?? "",
    profile: await profileSection(event.locals, user),
    regional: await regionalSection(event.locals, user),
    avatar: await avatarSection(event, user.avatar),
    passwordMin: PASSWORD_MIN,
    postsKept: postsKept(event.locals.ctx),
  };
};

export const actions: Actions = {
  avatarUpload: (event) => avatarActions.avatarUpload(event, me(event).id),
  avatarGallery: (event) => avatarActions.avatarGallery(event, me(event).id),
  avatarRemove: (event) => avatarActions.avatarRemove(event, me(event).id),
  profile: async (event) => {
    const user = me(event);
    const failed = await saveProfile(event.locals.ctx, user, await event.request.formData());
    if (failed) return fail(400, { section: "profile", ...failed });
    return { section: "profile", saved: true };
  },
  regional: async (event) => {
    const user = me(event);
    const errors = await saveRegional(event.locals.ctx, user.id, await event.request.formData());
    if (errors) return fail(400, { section: "regional", errors });
    return { section: "regional", saved: true };
  },
  password: async (event) => {
    const user = me(event);
    const { repos } = event.locals.ctx.db;
    const form = await event.request.formData();
    const current = String(form.get("current") ?? "");
    const next = String(form.get("password") ?? "");
    const credential = await repos.credentials.get(user.id);
    if (!credential || !(await verifyPassword(current, credential.scheme, credential.hash)).ok)
      return fail(400, { section: "password", errors: { current: "wrong" } });
    const problem =
      passwordProblem(next, [user.username, user.email ?? ""]) ??
      event.locals.ctx.packages.passwordPolicy(next, user);
    if (problem) return fail(400, { section: "password", errors: { password: problem } });
    const { scheme, hash } = await hashPassword(next);
    const saved = await repos.transaction(async (r) => {
      const holder = await r.users.get(user.id, { forUpdate: true });
      const latest = await r.credentials.get(user.id);
      if (
        holder?.status !== "active" ||
        latest?.hash !== credential.hash ||
        latest.scheme !== credential.scheme
      )
        return false;
      await r.credentials.set(user.id, scheme, hash);
      await r.emailTokens.revoke(user.id, "change-email", Date.now());
      await r.sessions.removeForUser(user.id, event.locals.session?.id);
      await r.audit.append({
        actorId: user.id,
        action: "account.password-changed",
        targetType: "user",
        targetId: String(user.id),
        details: {},
      });
      return true;
    });
    if (!saved) return fail(400, { section: "password", errors: { current: "wrong" } });
    return { section: "password", saved: true };
  },
  email: async (event) => {
    const user = me(event);
    const { ctx, locale } = event.locals;
    const form = await event.request.formData();
    const email = String(form.get("email") ?? "").trim();
    const emailValue = email.slice(0, 254);
    if (emailProblem(email)) return fail(400, { section: "email", emailValue, emailError: "invalid" });
    if (findBan(await ctx.activeBans(), { email }))
      return fail(403, { section: "email", emailValue, emailError: "banned" });
    if (!(await mayMail(ctx, `change-email:${user.id}`, event.getClientAddress())))
      return fail(429, { section: "email", emailValue, emailError: "throttled" });
    const result = await requestEmailChange(
      ctx.db.repos,
      user.id,
      email,
      String(form.get("current") ?? ""),
      (repos, holder, token) => queueAccountMail(repos, ctx, holder, email, "change-email", token, locale),
    );
    if (result) return fail(400, { section: "email", emailValue, emailError: result });
    ctx.worker.nudge();
    return { section: "email", sent: true };
  },
  confirmEmail: async (event) => {
    const user = me(event);
    const { ctx } = event.locals;
    const token = String((await event.request.formData()).get("token") ?? "");
    const bans = await ctx.activeBans();
    const result = await confirmEmailChange(
      ctx.db.repos,
      user.id,
      token,
      (email) => !!findBan(bans, { email }),
    );
    if (result) return fail(400, { section: "confirmEmail", emailError: result });
    redirect(303, "/account?email-changed");
  },
  delete: async (event) => {
    const user = me(event);
    const { ctx } = event.locals;
    const form = await event.request.formData();
    const credential = await ctx.db.repos.credentials.get(user.id);
    if (
      !credential ||
      !(await verifyPassword(String(form.get("password") ?? ""), credential.scheme, credential.hash)).ok
    )
      return fail(400, { section: "delete", errors: { deletePassword: "wrong" } });
    if (form.get("confirm") !== "on")
      return fail(400, { section: "delete", errors: { confirm: "required" } });
    await eraseMember(ctx, user, user.id);
    clearSessionCookie(event.cookies, ctx.config);
    redirect(303, "/?notice=deleted");
  },
};
