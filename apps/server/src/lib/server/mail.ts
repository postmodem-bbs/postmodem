// SPDX-License-Identifier: AGPL-3.0-or-later
// Outgoing mail (M1 slice 4b). POSTMODEM_MAIL_URL picks the transport:
//   log://                  write messages to the log (default; fine for trying things out)
//   smtp://user:pass@host:587   STARTTLS when the server offers it
//   smtps://user:pass@host:465  implicit TLS
// Messages are sent by the worker from the job queue, never inside a web request.
import type { Config, Logger, MailOutcome } from "@postmodem/core";
import { createTransport, type NodemailerError, type SendMailOptions } from "nodemailer";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  /** Recipient's language, recorded for debugging; the text is already translated. */
  locale?: string;
  /** Mass e-mail (#146): where the reader unsubscribes, also with one click in the mail program. */
  unsubscribe?: string;
}

export interface Mailer {
  readonly kind: "log" | "smtp";
  send(message: MailMessage): Promise<void>;
  /**
   * One message of a mass e-mail: says what became of it instead of throwing, and leaves no
   * address or text in the log.
   */
  sendBulk(message: MailMessage): Promise<MailOutcome>;
  verify(): Promise<void>;
}

export function defaultSender(config: Config, boardName: string): string {
  if (config.mailFrom) return config.mailFrom;
  const host = new URL(config.publicUrl).hostname;
  return `"${boardName.replace(/["\\\r\n]/g, "")}" <noreply@${host}>`;
}

/** Nobody listened, or the name wasn't found: no message was handed over. */
const NOT_CONNECTED = new Set([
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "ENETDOWN",
]);

/**
 * What a failed delivery means for a mass e-mail (ADR 0036). Only a failure that surely came before
 * the server took the message may be tried again; anything else is unclear.
 */
export function outcomeOf(error: unknown): Exclude<MailOutcome, "sent"> {
  const e = error as NodemailerError & { originalCode?: string; timeoutType?: string; errors?: unknown[] };
  const status = e.responseCode ?? 0;
  if (status) {
    // About this recipient or this message; anywhere else it is about the board.
    if ((e.command === "RCPT TO" || e.command === "DATA") && status !== 421)
      return status >= 500 ? "refused" : "later";
    return "unreachable";
  }
  if (e.command === "API") return "refused"; // nodemailer itself won't send it
  if (e.code === "EDNS" || e.code === "EAUTH" || e.code === "ETLS") return "unreachable";
  if (e.timeoutType === "CONNECT_TIMEOUT" || e.timeoutType === "GREETING_TIMEOUT") return "unreachable";
  if (e.code === "ESOCKET" && (NOT_CONNECTED.has(e.originalCode ?? "") || e.errors)) return "unreachable";
  return "unclear";
}

/** One recipient, given as an address and not as text that could be read as several. */
const mailOptions = (from: string, m: MailMessage): SendMailOptions => ({
  from,
  to: { name: "", address: m.to },
  subject: m.subject,
  text: m.text,
  headers: {
    "Auto-Submitted": "auto-generated",
    // RFC 8058: the mail program's own unsubscribe button posts to this address.
    ...(m.unsubscribe ? { Precedence: "bulk", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {}),
  },
  ...(m.unsubscribe ? { list: { unsubscribe: m.unsubscribe } } : {}),
});

/** A mass e-mail gives up on a slow server sooner: password resets wait behind it. */
const BULK_CONNECT_MS = 15_000;
const BULK_TOTAL_MS = 60_000;

export function createMailer(config: Config, log: Logger, from: () => string): Mailer {
  if (config.mailUrl.startsWith("log:")) {
    return {
      kind: "log",
      async send(m) {
        log.info("mail (log transport)", { from: from(), to: m.to, subject: m.subject, text: m.text });
      },
      async sendBulk() {
        log.info("mass e-mail message (log transport): not delivered");
        return "sent";
      },
      async verify() {},
    };
  }
  const transport = createTransport(config.mailUrl);
  const bulk = createTransport({
    url: config.mailUrl,
    connectionTimeout: BULK_CONNECT_MS,
    greetingTimeout: BULK_CONNECT_MS,
    socketTimeout: BULK_TOTAL_MS / 2,
  });
  return {
    kind: "smtp",
    async send(m) {
      await transport.sendMail(mailOptions(from(), m));
    },
    async sendBulk(m) {
      try {
        await bulk.sendMail({ ...mailOptions(from(), m), signal: AbortSignal.timeout(BULK_TOTAL_MS) });
        return "sent";
      } catch (e) {
        const outcome = outcomeOf(e);
        // Codes only: the server's own words often repeat the address.
        const { code, command, responseCode } = e as NodemailerError;
        log.warn("mass e-mail message not delivered", { outcome, code, command, responseCode });
        return outcome;
      }
    },
    async verify() {
      try {
        await transport.verify();
      } catch (e) {
        // A refused connection is an AggregateError with an empty message; name the cause.
        const err = e as Error & { code?: string; errors?: { code?: string }[] };
        const host = new URL(config.mailUrl).host;
        throw new Error(`${host}: ${err.message || err.code || err.errors?.[0]?.code || "unreachable"}`);
      }
    },
  };
}
