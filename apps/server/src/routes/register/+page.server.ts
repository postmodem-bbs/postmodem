// SPDX-License-Identifier: AGPL-3.0-or-later
// /register (phpBB2: profile.php?mode=register). With e-mail verification on (the default)
// the account starts pending and a confirmation link is mailed; otherwise it signs in at once.

import { createHash } from "node:crypto";
import {
  boardRules,
  disallowedUsernames,
  findBan,
  minimumAge,
  register,
  registrationInviteOnly,
  registrationOpen,
  rulesVersion,
  startSession,
  verifyEmailOnRegistration,
} from "@postmodem/core";
import { error, fail, redirect } from "@sveltejs/kit";
import { setSessionCookie } from "#lib/server/auth.ts";
import { encodeAnswer, issueChallenge, verifyAnswer } from "#lib/server/captcha.ts";
import { sendAccountMail } from "#lib/server/emails.ts";
import {
  monthNames,
  readRegistrationFields,
  registrationInputs,
  writeRegistrationFields,
} from "#lib/server/profile-fields.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

const hashCode = (code: string) => createHash("sha256").update(code.trim()).digest("hex");
const captchaSecret = (locals: App.Locals) => `${locals.ctx.config.secretKey}:captcha`;

/** The age the ticked box stands for; null if it wasn't ticked, NaN for anything but an age. */
function confirmedAge(form: FormData): number | null {
  const raw = form.get("minimumAge");
  if (raw === null) return null;
  return typeof raw === "string" && /^[1-9]\d$/.test(raw) ? Number(raw) : Number.NaN;
}

/** With invite-only registration: the usable invite from ?invite=…, or null. */
async function inviteFor({ locals, url }: Pick<RequestEvent, "locals" | "url">) {
  if (!locals.ctx.settings.get(registrationInviteOnly)) return undefined;
  const code = url.searchParams.get("invite") ?? "";
  return code ? ((await locals.ctx.db.repos.invites.usable(hashCode(code), Date.now())) ?? null) : null;
}

export const load: PageServerLoad = async (event) => {
  const { locals } = event;
  if (!locals.ctx.settings.get(registrationOpen)) error(404, "Not found");
  if (locals.user) redirect(303, "/");
  const invite = await inviteFor(event);
  // The proof-of-work challenge; the hidden field starts with the no-JavaScript answer.
  const challenge = issueChallenge(captchaSecret(locals));
  return {
    rules: locals.ctx.settings.get(boardRules),
    minimumAge: locals.ctx.settings.get(minimumAge),
    inviteOnly: invite !== undefined,
    inviteValid: invite !== undefined && invite !== null,
    challenge,
    answer: encodeAnswer(challenge, null),
    // The profile fields the board's admins made required (#150).
    fields: registrationInputs(locals.ctx, locals.locale),
    months: monthNames(locals.locale),
  };
};

export const actions: Actions = {
  default: async ({ request, cookies, locals, getClientAddress, url }) => {
    const { ctx } = locals;
    if (!ctx.settings.get(registrationOpen)) error(404, "Not found");
    const form = await request.formData();
    const values = {
      username: String(form.get("username") ?? "").slice(0, 100),
      email: String(form.get("email") ?? "").slice(0, 300),
    };
    const fields = readRegistrationFields(ctx, form);
    const typed = fields.typed;
    const ip = getClientAddress();
    const now = Date.now();
    const invite = await inviteFor({ locals, url });
    if (invite === null) return fail(403, { values, typed, errors: { invite: "invalid" }, throttled: 0 });
    const captcha = await verifyAnswer(
      captchaSecret(locals),
      form.get("captcha")?.toString() ?? null,
      ctx.db.repos.throttle,
      now,
    );
    if (captcha !== "ok") return fail(400, { values, typed, errors: { captcha }, throttled: 0 });
    const wait = await ctx.throttles.register.wait(ip, now);
    if (wait > 0) return fail(429, { values, typed, errors: {}, throttled: Math.ceil(wait / 60_000) });

    // phpBB2's banlist: banned addresses (and wildcards like *@spam.example) can't register.
    if (findBan(await ctx.activeBans(), { email: values.email.trim(), ip }))
      return fail(403, { values, typed, errors: { email: "banned" }, throttled: 0 });

    // The required fields first: the account is only made once they are right.
    if (Object.keys(fields.problems).length)
      return fail(400, { values, typed, errors: fields.problems as Record<string, string>, throttled: 0 });
    const result = await register(
      ctx.db.repos,
      {
        disallowedUsernames: ctx.settings.get(disallowedUsernames),
        rulesVersion: ctx.settings.get(rulesVersion),
        minimumAge: ctx.settings.get(minimumAge),
        verifyEmail: ctx.settings.get(verifyEmailOnRegistration),
        passwordPolicy: ctx.packages.passwordPolicy,
      },
      {
        ...values,
        password: String(form.get("password") ?? ""),
        acceptRules: form.get("rules") === "on",
        confirmedAge: confirmedAge(form),
        locale: locals.locale,
      },
      now,
    );
    if (!result.ok) return fail(400, { values, typed, errors: result.errors, throttled: 0 });
    await writeRegistrationFields(ctx, result.user.id, fields.changes);
    if (invite) {
      await ctx.db.repos.invites.consume(invite.id);
      await ctx.db.repos.audit.append({
        actorId: result.user.id,
        action: "invite.used",
        targetType: "invite",
        targetId: String(invite.id),
        details: {},
      });
    }

    // Every successful registration counts, so one address can't mint accounts in bulk.
    await ctx.throttles.register.fail(ip, now);
    ctx.log.info("registered", { userId: result.user.id, status: result.user.status });
    if (result.user.status === "pending") {
      await sendAccountMail(ctx, result.user, "verify-email", locals.locale);
      redirect(303, "/verify?sent=1");
    }
    // Before the session exists, so nobody is counted twice (ADR 0033).
    await ctx.online.signedIn(ip);
    const { token } = await startSession(ctx.db.repos, result.user.id, {
      userAgent: request.headers.get("user-agent") ?? "",
      ip,
    });
    setSessionCookie(cookies, ctx.config, token);
    redirect(303, "/?notice=welcome");
  },
};
