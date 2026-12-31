// SPDX-License-Identifier: AGPL-3.0-or-later
// Mass e-mail in the running board (#146): the message as a member gets it, and the job that sends
// it. Who gets it and how often is decided in the core (domain/mass-mail.ts, ADR 0036).
import {
  boardName,
  type Config,
  defaultLocale,
  findBan,
  type Id,
  type Logger,
  type MassMailPayload,
  massMailPerMinute,
  type Permissions,
  type Repositories,
  runMassMail,
  type Settings,
  tendMassMail,
  type User,
} from "@postmodem/core";
import { negotiate, translator } from "@postmodem/i18n";
import type { Mailer, MailMessage } from "./mail.ts";
import { unsubscribeLink } from "./unsubscribe.ts";

const CHECK_MS = 10 * 60_000;

/** The part of AppContext this needs (bootstrap.ts imports this file). */
interface Board {
  config: Config;
  db: { repos: Repositories };
  settings: Settings;
  mailer: Mailer;
  worker: { nudge(): void };
  permissions(userId: Id | null): Promise<Permissions>;
  log: Logger;
}

/** The board's words in the member's language, the administrator's as they wrote them. */
export function massMessage(
  ctx: Board,
  text: { subject: string; body: string },
  to: User,
): MailMessage & { unsubscribe: string } {
  const locale = negotiate({
    requested: to.locale ?? undefined,
    boardDefault: ctx.settings.get(defaultLocale),
  });
  const t = translator(locale);
  const unsubscribe = unsubscribeLink(ctx.config, to.id);
  const board = ctx.settings.get(boardName);
  return {
    to: to.email ?? "",
    subject: t("mail-mass-subject", { board, subject: text.subject }),
    text: t("mail-mass-body", { name: to.username, board, message: text.body, unsubscribe }),
    locale,
    unsubscribe,
  };
}

/** Whether this member may send mass e-mail now: a mailing whose author lost the right stops. */
async function maySend(ctx: Board, userId: Id): Promise<boolean> {
  const { repos } = ctx.db;
  const user = await repos.users.get(userId);
  if (user?.status !== "active") return false;
  if (findBan(await repos.bans.active(Date.now()), { userId, email: user.email })) return false;
  return (await ctx.permissions(userId)).can("admin.mail", null);
}

/** The "mail.mass" job: one run. A worker process doesn't watch the settings, so it reads them. */
export async function massMailJob(ctx: Board, payload: unknown): Promise<void> {
  await ctx.settings.reload();
  const { mailingId, run } = payload as MassMailPayload;
  const messages = await runMassMail(ctx.db.repos, payload as MassMailPayload, {
    perMinute: ctx.settings.get(massMailPerMinute),
    maySend: (userId) => maySend(ctx, userId),
    ready: () =>
      ctx.mailer.verify().then(
        () => true,
        () => false,
      ),
    send: (mailing, to) => ctx.mailer.sendBulk(massMessage(ctx, mailing, to)),
  });
  if (messages) ctx.log.info("mass e-mail run", { mailing: mailingId, run, messages });
}

/** For the scheduler role: a mailing whose job got lost goes on, now and every ten minutes. */
export function startMassMailWatch(ctx: Board) {
  const tend = async () => {
    try {
      if (await tendMassMail(ctx.db.repos)) ctx.worker.nudge();
    } catch (e) {
      ctx.log.warn("could not look after mass e-mail", { error: (e as Error).message });
    }
  };
  void tend();
  setInterval(() => void tend(), CHECK_MS).unref();
}
