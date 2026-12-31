// SPDX-License-Identifier: AGPL-3.0-or-later
// Mass e-mail (#146, ADR 0036), phpBB2's admin_mass_email.php: one message to every member or to a
// group, sent by the job queue one recipient at a time.
//
//   startMassMail ──► job "mail.mass" (run 1) ──► runMassMail ──► job (run 2) ──► … until nobody is left
//
// A member is taken in hand, committed, and only then written to: whatever crashes, nobody gets
// the message twice. The run number does the same for the chain: a job run twice does nothing.
import { emailProblem } from "../auth/usernames.ts";
import { findBan } from "./moderation.ts";
import type { MassMailing, Repositories } from "./ports.ts";
import { TITLE_MAX } from "./posting.ts";
import type { Id, Millis, User } from "./types.ts";
import { cleanTitle } from "./writers.ts";

export const MASS_MAIL_JOB = "mail.mass";
export const MASS_MAIL_BODY_MAX = 20_000;

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
/** A run sends for this long at most, then lets other jobs (password resets) go first. */
export const RUN_BUDGET_MS = 5 * SECOND;
/** Longer than any delivery can take: after this, a member in hand was lost in a crash. */
export const LOST_AFTER_MS = 10 * MINUTE;
/** A run this late means a long outage, or a database restored from a backup (ADR 0036). */
export const LATE_MS = 6 * HOUR;
export const MASS_MAIL_ATTEMPTS = 5;
/** With pauses of a minute doubling up to an hour, about a day without a mail server. */
export const OUTAGES_MAX = 30;
/** Refused this often in a row, it is the message or the board that is refused, not the members. */
export const REFUSALS_MAX = 20;

const retryDelay = (attempts: number) => [5 * MINUTE, 30 * MINUTE, 2 * HOUR][attempts - 1] ?? 6 * HOUR;
const pause = (outages: number) => Math.min(MINUTE * 2 ** (outages - 1), HOUR);

export interface MassMailPayload {
  mailingId: Id;
  run: number;
}

/** What became of one message. */
export type MailOutcome =
  | "sent"
  /** Refused for good. */
  | "refused"
  /** Refused for now. */
  | "later"
  /** The server can't be used at all; the message certainly didn't go out. */
  | "unreachable"
  /** The connection broke, and the server may have taken the message or not. */
  | "unclear";

/** Why a mailing stopped before its end. */
export type MassMailStop = "admin" | "sender" | "group" | "late" | "refused" | "unreachable";

export type MassMailTextProblem = "subject-missing" | "subject-long" | "body-missing" | "body-long";

/** The message as it will be sent, or why it can't be. */
export function massMailText(input: {
  subject: string;
  body: string;
}): MassMailTextProblem | { subject: string; body: string } {
  const subject = cleanTitle(input.subject.toWellFormed());
  if (!subject) return "subject-missing";
  if ([...subject].length > TITLE_MAX) return "subject-long";
  const body = input.body
    .toWellFormed()
    .replace(/\r\n?/g, "\n")
    // Everything invisible but line breaks and tabs: a mail server or terminal could act on it.
    .replace(/(?![\n\t])\p{Cc}/gu, "")
    .trim();
  if (!body) return "body-missing";
  if ([...body].length > MASS_MAIL_BODY_MAX) return "body-long";
  return { subject, body };
}

type Candidate = { id: Id; email: string };

/** Whom the query can't rule out: bans have wildcards, and an import may bring unusable addresses. */
async function allowed(repos: Repositories, people: Candidate[], now: Millis): Promise<Candidate[]> {
  if (!people.length) return [];
  const bans = await repos.bans.active(now);
  return people.filter(({ id, email }) => !emailProblem(email) && !findBan(bans, { userId: id, email }));
}

/** Exactly how many members would get it now, and the last of them. */
export async function massMailAudience(
  repos: Repositories,
  groupId: Id | null,
  now: Millis = Date.now(),
): Promise<{ recipients: number; upTo: Id }> {
  const audience = { recipients: 0, upTo: 0 };
  for (let after = 0; ; ) {
    const page = await repos.massMail.candidates({
      groupId,
      after,
      upTo: Number.MAX_SAFE_INTEGER,
      limit: 1_000,
    });
    if (!page.length) return audience;
    after = page.at(-1)!.id;
    const may = await allowed(repos, page, now);
    audience.recipients += may.length;
    audience.upTo = may.at(-1)?.id ?? audience.upTo;
  }
}

export type MassMailProblem =
  | MassMailTextProblem
  | "group"
  | "nobody"
  /** The number changed since the admin confirmed it. */
  | "count"
  /** Another one is being sent. */
  | "running";

/** Starts a mailing the admin confirmed for `confirmed` recipients. */
export async function startMassMail(
  repos: Repositories,
  input: {
    token: string;
    subject: string;
    body: string;
    groupId: Id | null;
    confirmed: number;
    actorId: Id;
  },
  now: Millis = Date.now(),
): Promise<MassMailProblem | { id: Id }> {
  const { token, groupId, actorId } = input;
  const text = massMailText(input);
  if (typeof text === "string") return text;
  const before = await repos.massMail.byToken(token);
  if (before) return before.createdBy === actorId ? { id: before.id } : "running";
  if (groupId !== null && !(await repos.groups.get(groupId))) return "group";
  const { recipients, upTo } = await massMailAudience(repos, groupId, now);
  if (!recipients) return "nobody";
  if (recipients !== input.confirmed) return "count";
  const id = await repos.transaction(async (r) => {
    const created = await r.massMail.create({
      token,
      ...text,
      groupId,
      createdBy: actorId,
      createdAt: now,
      recipients,
      upTo,
    });
    if (created === undefined) return undefined;
    const payload: MassMailPayload = { mailingId: created, run: 1 };
    await r.jobs.enqueue(MASS_MAIL_JOB, payload, { runAt: now });
    await r.audit.append({
      actorId,
      action: "mass-mail.started",
      targetType: "mass-mail",
      targetId: String(created),
      details: { recipients, groupId },
    });
    return created;
  });
  if (id !== undefined) return { id };
  // The same form sent twice at the same moment, or another admin was quicker.
  const same = await repos.massMail.byToken(token);
  return same?.createdBy === actorId ? { id: same.id } : "running";
}

/** Inside a transaction that holds the mailing's lock. Whoever waits for another try won't get one. */
async function end(
  r: Repositories,
  m: MassMailing,
  how: { status: "done" } | { status: "stopped"; reason: MassMailStop; actorId: Id | null },
  now: Millis,
) {
  const failed = m.failed + (await r.massMail.dropWaiting(m.id));
  const stopped = how.status === "stopped";
  const reason = stopped ? how.reason : "";
  await r.massMail.update(m.id, { status: how.status, reason, failed, pausedUntil: null, finishedAt: now });
  await r.audit.append({
    actorId: stopped ? how.actorId : null,
    action: stopped ? "mass-mail.stopped" : "mass-mail.finished",
    targetType: "mass-mail",
    targetId: String(m.id),
    details: {
      ...(stopped ? { reason } : {}),
      recipients: m.recipients,
      sent: m.sent,
      failed,
      unclear: m.unclear,
    },
  });
}

/** An admin stops a mailing: nobody else is taken in hand. False if it had ended already. */
export async function stopMassMail(
  repos: Repositories,
  input: { id: Id; actorId: Id },
  now: Millis = Date.now(),
): Promise<boolean> {
  return repos.transaction(async (r) => {
    const m = await r.massMail.get(input.id, { forUpdate: true });
    if (m?.status !== "sending") return false;
    await end(r, m, { status: "stopped", reason: "admin", actorId: input.actorId }, now);
    return true;
  });
}

export interface MassMailTools {
  /** Messages a minute (core.email.massPerMinute). */
  perMinute: number;
  /** Whether this member may still send mass e-mail. */
  maySend(userId: Id): Promise<boolean>;
  send(mailing: MassMailing, to: User): Promise<MailOutcome>;
  /** Whether the mail server answers. Asked after an outage, before anyone else is taken in hand. */
  ready(): Promise<boolean>;
  now?(): Millis;
}

/** How many messages a run sends, and how long until the next: exactly the rate, a few at a time. */
export function massMailPace(perMinute: number): { batch: number; everyMs: number } {
  const batch = Math.max(1, Math.floor(perMinute / 6));
  return { batch, everyMs: Math.ceil((batch * MINUTE) / perMinute) };
}

/** One run. Returns how many messages it handed over or tried to. */
export async function runMassMail(
  repos: Repositories,
  payload: MassMailPayload,
  tools: MassMailTools,
): Promise<number> {
  const clock = tools.now ?? Date.now;
  const { batch, everyMs } = massMailPace(tools.perMinute);
  const { mailingId } = payload;
  const found = await repos.massMail.get(mailingId);
  if (found?.status !== "sending" || found.run !== payload.run) return 0;
  // Asked outside the transaction, which on SQLite is the only connection there is.
  const reason: MassMailStop | null =
    clock() - found.nextRunAt > LATE_MS
      ? "late"
      : found.createdBy === null || !(await tools.maySend(found.createdBy))
        ? "sender"
        : found.groupId !== null && !(await repos.groups.get(found.groupId))
          ? "group"
          : null;
  const ours = await repos.transaction(async (r) => {
    const m = await r.massMail.get(mailingId, { forUpdate: true });
    if (m?.status !== "sending" || m.run !== payload.run) return false;
    if (reason) {
      await end(r, m, { status: "stopped", reason, actorId: null }, clock());
      return false;
    }
    const run = m.run + 1;
    const nextRunAt = Math.max(clock() + everyMs, m.pausedUntil ?? 0);
    await r.massMail.update(mailingId, { run, nextRunAt });
    const next: MassMailPayload = { mailingId, run };
    await r.jobs.enqueue(MASS_MAIL_JOB, next, { runAt: nextRunAt });
    return (m.pausedUntil ?? 0) <= clock();
  });
  if (!ours) return 0;

  await settleLost(repos, clock());
  if (found.outages && !(await tools.ready())) {
    await stillDown(repos, mailingId, clock());
    return 0;
  }
  const until = clock() + RUN_BUDGET_MS;
  let tried = 0;
  while (tried < batch && (tried === 0 || clock() < until)) {
    const next = await takeNext(repos, mailingId, clock());
    if (!next) {
      await finishIfDone(repos, mailingId, clock());
      break;
    }
    // Asked again now that they are in hand: they may have opted out, or left, a moment ago.
    const user = await stillWanted(repos, next.mailing, next.userId, clock());
    if (!user) {
      await repos.massMail.settle(mailingId, next.userId);
      continue;
    }
    tried++;
    const outcome = await tools.send(next.mailing, user);
    if (!(await record(repos, mailingId, { ...next, outcome }, clock()))) break;
  }
  return tried;
}

async function stillWanted(repos: Repositories, m: MassMailing, userId: Id, now: Millis) {
  const found = await repos.massMail.candidates({
    groupId: m.groupId,
    after: userId - 1,
    upTo: userId,
    limit: 1,
  });
  return (await allowed(repos, found, now)).length ? repos.users.get(userId) : undefined;
}

/** Takes one member in hand: someone whose next try is due, else the next new one. */
async function takeNext(
  repos: Repositories,
  id: Id,
  now: Millis,
): Promise<{ mailing: MassMailing; userId: Id; attempts: number } | null> {
  for (const { userId, attempts } of await repos.massMail.due(id, now, 10)) {
    if (!(await repos.massMail.retake(id, userId, now))) continue;
    const mailing = await repos.massMail.get(id);
    return mailing ? { mailing, userId, attempts } : null;
  }
  for (;;) {
    const mailing = await repos.massMail.get(id);
    if (mailing?.status !== "sending") return null;
    let userId: Id | undefined;
    for (let after = mailing.cursor; userId === undefined; ) {
      const page = await repos.massMail.candidates({
        groupId: mailing.groupId,
        after,
        upTo: mailing.upTo,
        limit: 50,
      });
      if (!page.length) return null;
      after = page.at(-1)!.id;
      userId = (await allowed(repos, page, now))[0]?.id;
    }
    // Lost to another worker, or stopped: look again.
    if (await repos.massMail.take(id, mailing.cursor, userId, now)) return { mailing, userId, attempts: 0 };
  }
}

/** Writes down what became of a message; true if the run may go on. */
async function record(
  repos: Repositories,
  id: Id,
  { userId, attempts, outcome }: { userId: Id; attempts: number; outcome: MailOutcome },
  now: Millis,
): Promise<boolean> {
  return repos.transaction(async (r) => {
    const m = await r.massMail.get(id, { forUpdate: true });
    if (!m) return false;
    const sending = m.status === "sending";
    const tries = attempts + 1;
    const again =
      sending && (outcome === "unreachable" || (outcome === "later" && tries < MASS_MAIL_ATTEMPTS));
    if (again) {
      // An outage isn't the member's fault and uses up none of their tries.
      const [dueAt, used] = outcome === "later" ? [now + retryDelay(tries), tries] : [now, attempts];
      await r.massMail.wait(id, userId, dueAt, used);
    } else if (!(await r.massMail.settle(id, userId))) {
      return sending; // counted as lost meanwhile, or the account is gone
    }
    const down = outcome === "unreachable" || outcome === "unclear";
    const patch = {
      sent: m.sent + (outcome === "sent" ? 1 : 0),
      unclear: m.unclear + (outcome === "unclear" ? 1 : 0),
      failed: m.failed + (!again && outcome !== "sent" && outcome !== "unclear" ? 1 : 0),
      outages: down ? m.outages + 1 : 0,
      refusals: outcome === "refused" ? m.refusals + 1 : outcome === "sent" ? 0 : m.refusals,
      pausedUntil: sending && down ? now + pause(m.outages + 1) : m.pausedUntil,
    };
    await r.massMail.update(id, patch);
    if (!sending) return false;
    const reason: MassMailStop | null =
      patch.refusals >= REFUSALS_MAX ? "refused" : patch.outages >= OUTAGES_MAX ? "unreachable" : null;
    if (reason) await end(r, { ...m, ...patch }, { status: "stopped", reason, actorId: null }, now);
    return !reason && !down;
  });
}

/** Another look at a mail server that doesn't answer: a longer pause, or the end. */
async function stillDown(repos: Repositories, id: Id, now: Millis) {
  await repos.transaction(async (r) => {
    const m = await r.massMail.get(id, { forUpdate: true });
    if (m?.status !== "sending") return;
    const outages = m.outages + 1;
    await r.massMail.update(id, { outages, pausedUntil: now + pause(outages) });
    if (outages >= OUTAGES_MAX)
      await end(r, { ...m, outages }, { status: "stopped", reason: "unreachable", actorId: null }, now);
  });
}

/** Nobody is left for now: done, or a look every minute until the last tries are over. */
async function finishIfDone(repos: Repositories, id: Id, now: Millis) {
  await repos.transaction(async (r) => {
    const m = await r.massMail.get(id, { forUpdate: true });
    if (m?.status !== "sending") return;
    if (await r.massMail.anyPending(id)) await r.massMail.update(id, { pausedUntil: now + MINUTE });
    else await end(r, m, { status: "done" }, now);
  });
}

/** Members whose worker died with their message in hand: it may have gone out, so never again. */
async function settleLost(repos: Repositories, now: Millis) {
  for (const { mailingId, userId } of await repos.massMail.lost(now - LOST_AFTER_MS))
    await repos.transaction(async (r) => {
      const m = await r.massMail.get(mailingId, { forUpdate: true });
      if (m && (await r.massMail.settle(mailingId, userId)))
        await r.massMail.update(mailingId, { unclear: m.unclear + 1 });
    });
}

/**
 * For the scheduler: settles what crashed workers left, and queues a run again if the chain broke
 * (its job failed for good, say while the database was down). A second job for a run is harmless.
 */
export async function tendMassMail(repos: Repositories, now: Millis = Date.now()): Promise<boolean> {
  await settleLost(repos, now);
  const m = await repos.massMail.sending();
  if (!m || now - m.nextRunAt < LOST_AFTER_MS) return false;
  const payload: MassMailPayload = { mailingId: m.id, run: m.run };
  await repos.jobs.enqueue(MASS_MAIL_JOB, payload, { runAt: now });
  return true;
}
