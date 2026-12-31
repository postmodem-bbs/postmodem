// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/mail (#146, ADR 0036): phpBB2's admin_mass_email.php. Write → see it as sent, with the exact
// number of recipients, and send yourself a test → confirm with your password. The worker sends it
// (core domain/mass-mail.ts); this page starts, stops and shows how far it got.
import {
  type Id,
  type MassMailing,
  type MassMailProblem,
  massMailAudience,
  massMailPerMinute,
  massMailText,
  nameKey,
  startMassMail,
  stopMassMail,
  type User,
  verifyPassword,
} from "@postmodem/core";
import { error, fail, redirect } from "@sveltejs/kit";
import { requireAdmin } from "#lib/server/admin.ts";
import { massMessage } from "#lib/server/mass-mail.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

const RECENT = 20;
/** What the form sends for "all members"; a group is its id. */
const EVERYONE = "everyone";

export const load: PageServerLoad = async ({ locals, url }) => {
  requireAdmin(locals, url, "admin.mail");
  const { ctx } = locals;
  const { repos } = ctx.db;
  const [groups, mailings, running] = await Promise.all([
    repos.groups.all(),
    repos.massMail.recent(RECENT),
    repos.massMail.sending(),
  ]);
  const authors = await repos.users.getMany(
    mailings.flatMap((m) => (m.createdBy === null ? [] : [m.createdBy])),
  );
  const names = new Map(groups.map((g) => [g.id, g.name]));
  return {
    everyone: EVERYONE,
    groups: groups.map((g) => ({ id: g.id, name: g.name })),
    running: running?.id ?? null,
    perMinute: ctx.settings.get(massMailPerMinute),
    mailIsLogged: ctx.mailer.kind === "log",
    mailings: mailings.map((m: MassMailing) => ({
      id: m.id,
      subject: m.subject,
      body: m.body,
      everyone: m.groupId === null,
      group: m.groupId === null ? null : (names.get(m.groupId) ?? null),
      author: m.createdBy === null ? null : (authors.get(m.createdBy)?.username ?? null),
      at: m.createdAt,
      status: m.status,
      reason: m.reason,
      paused: m.status === "sending" && m.outages > 0,
      recipients: m.recipients,
      sent: m.sent,
      failed: m.failed,
      unclear: m.unclear,
    })),
  };
};

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};

async function posted(event: RequestEvent) {
  const admin = requireAdmin(event.locals, event.url, "admin.mail");
  const form = await event.request.formData();
  const values = { to: field(form, "to"), subject: field(form, "subject"), body: field(form, "body") };
  return { admin, form, values, ctx: event.locals.ctx };
}
type Posted = Awaited<ReturnType<typeof posted>>;

/** Everyone, a group there is, or undefined: never everyone by mistake. */
async function audienceOf({ ctx, values }: Posted): Promise<Id | null | undefined> {
  if (values.to === EVERYONE) return null;
  const id = /^[1-9]\d{0,14}$/.test(values.to) ? Number(values.to) : 0;
  return id && (await ctx.db.repos.groups.get(id)) ? id : undefined;
}

/** Back to the form with what was typed. */
const refuse = (values: Posted["values"], problem: MassMailProblem) =>
  fail(400, { step: "write" as const, values, error: problem });

/** The step that shows what would go out, and to how many. */
async function preview(p: Posted, token: string, admin: User) {
  const groupId = await audienceOf(p);
  if (groupId === undefined) return "group" as const;
  const text = massMailText(p.values);
  if (typeof text === "string") return text;
  const { recipients } = await massMailAudience(p.ctx.db.repos, groupId);
  if (!recipients) return "nobody" as const;
  const sample = massMessage(p.ctx, text, admin);
  return {
    step: "confirm" as const,
    values: { to: p.values.to, ...text },
    token,
    recipients,
    group: groupId === null ? null : ((await p.ctx.db.repos.groups.get(groupId))?.name ?? null),
    // Not the admin's own working link: the page may be shown to someone.
    sample: {
      subject: sample.subject,
      text: sample.text.replace(sample.unsubscribe, () => sample.unsubscribe.replace(/token=.*$/, "token=…")),
    },
  };
}

/** The form's own mark, made by the preview: whatever is sent twice with it starts one mailing. */
const readToken = (form: FormData) => {
  const token = field(form, "token");
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(token) ? token : crypto.randomUUID();
};

export const actions: Actions = {
  preview: async (event) => {
    const p = await posted(event);
    const shown = await preview(p, crypto.randomUUID(), p.admin);
    return typeof shown === "string" ? refuse(p.values, shown) : shown;
  },

  /** From the preview back to the form, without JavaScript. */
  edit: async (event) => {
    const { values } = await posted(event);
    return { step: "write" as const, values };
  },

  test: async (event) => {
    const p = await posted(event);
    const { ctx, admin } = p;
    const shown = await preview(p, readToken(p.form), admin);
    if (typeof shown === "string") return refuse(p.values, shown);
    if (!admin.email) return fail(400, { ...shown, error: "no-address" as const });
    const now = Date.now();
    const key = String(admin.id);
    if ((await ctx.throttles.massMailTest.wait(key, now)) > 0)
      return fail(429, { ...shown, error: "test-limit" as const });
    await ctx.throttles.massMailTest.fail(key, now);
    await ctx.sendMail(massMessage(ctx, shown.values, admin));
    return { ...shown, tested: true };
  },

  send: async (event) => {
    const p = await posted(event);
    const { ctx, admin, form } = p;
    const token = readToken(form);
    const shown = await preview(p, token, admin);
    if (typeof shown === "string") return refuse(p.values, shown);
    if (form.get("confirm") !== "on") return fail(400, { ...shown, error: "confirm" as const });

    // A stolen session isn't enough. Guesses count as failed sign-ins do.
    const now = Date.now();
    const account = nameKey(admin.username);
    const ip = event.getClientAddress();
    const wait = Math.max(
      await ctx.throttles.login.wait(account, now),
      await ctx.throttles.loginIp.wait(ip, now),
    );
    if (wait > 0)
      return fail(429, { ...shown, error: "throttled" as const, seconds: Math.ceil(wait / 1000) });
    const credential = await ctx.db.repos.credentials.get(admin.id);
    const password = field(form, "password");
    if (!credential || !(await verifyPassword(password, credential.scheme, credential.hash)).ok) {
      await ctx.throttles.login.fail(account, now);
      await ctx.throttles.loginIp.fail(ip, now);
      return fail(400, { ...shown, error: "password" as const });
    }
    await ctx.throttles.login.reset(account);

    const confirmed = field(form, "recipients");
    const started = await startMassMail(ctx.db.repos, {
      token,
      ...shown.values,
      groupId: shown.values.to === EVERYONE ? null : Number(shown.values.to),
      confirmed: /^\d{1,9}$/.test(confirmed) ? Number(confirmed) : -1,
      actorId: admin.id,
    });
    if (started === "count" || started === "running") return fail(409, { ...shown, error: started });
    if (typeof started === "string") return refuse(p.values, started);
    ctx.worker.nudge();
    redirect(303, "/admin/mail");
  },

  stop: async (event) => {
    const { admin, form, ctx } = await posted(event);
    const id = field(form, "id");
    if (!/^[1-9]\d{0,14}$/.test(id)) error(400, "Bad request");
    // Already ended: the page shows how, there is nothing to complain about.
    await stopMassMail(ctx.db.repos, { id: Number(id), actorId: admin.id });
    redirect(303, "/admin/mail");
  },
};
