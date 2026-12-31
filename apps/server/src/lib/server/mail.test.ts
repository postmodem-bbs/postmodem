// SPDX-License-Identifier: AGPL-3.0-or-later
// What the mail server sees and what its answers mean (#146, ADR 0036), against a small SMTP server.
import { createServer, type Server, type Socket } from "node:net";
import { type Config, createLogger } from "@postmodem/core";
import { afterEach, expect, it } from "vitest";
import { createMailer, type MailMessage } from "./mail.ts";

let server: Server | undefined;
const sockets = new Set<Socket>();
afterEach(() => {
  for (const s of sockets) s.destroy();
  server?.close();
  server = undefined;
});

type Step = "greeting" | "EHLO" | "MAIL" | "RCPT" | "DATA" | "body";
/** Answers for some steps; null closes the connection instead. */
async function smtp(answers: Partial<Record<Step, string | null>> = {}) {
  const seen = { commands: [] as string[], message: "" };
  const normal: Record<Step, string> = {
    greeting: "220 test",
    EHLO: "250 test",
    MAIL: "250 ok",
    RCPT: "250 ok",
    DATA: "354 go on",
    body: "250 taken",
  };
  server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    const say = (step: Step) => {
      const text = step in answers ? answers[step] : normal[step];
      if (text == null) socket.destroy();
      else socket.write(`${text}\r\n`);
      return text;
    };
    let inBody = false;
    let buffer = "";
    say("greeting");
    socket.on("data", (chunk) => {
      buffer += chunk.toString("latin1");
      for (;;) {
        const end = buffer.indexOf(inBody ? "\r\n.\r\n" : "\r\n");
        if (end < 0) return;
        const part = buffer.slice(0, end);
        buffer = buffer.slice(end + (inBody ? 5 : 2));
        if (inBody) {
          seen.message = part;
          inBody = false;
          say("body");
          continue;
        }
        seen.commands.push(part);
        const verb = part.slice(0, 4).toUpperCase();
        if (verb === "QUIT") socket.end("221 bye\r\n");
        else if (verb === "DATA") inBody = !!say("DATA")?.startsWith("354");
        else say(verb as Step);
      }
    });
  });
  await new Promise<void>((done) => server!.listen(0, "127.0.0.1", done));
  return { seen, port: (server.address() as { port: number }).port };
}

const logged: string[] = [];
const log = createLogger({ level: "debug" }, (line) => void logged.push(line));
const mailer = (url: string) =>
  createMailer({ mailUrl: url } as Config, log, () => '"Board" <noreply@board.example>');
const message: MailMessage = {
  to: "ann@example.org",
  subject: "[Board] News",
  text: "Hello\n.\nżółć",
  unsubscribe: "https://board.example/unsubscribe?token=1.abc",
};

it("a mass e-mail has one recipient and the one-click unsubscribe headers", async () => {
  const { seen, port } = await smtp();
  expect(await mailer(`smtp://127.0.0.1:${port}`).sendBulk(message)).toBe("sent");
  expect(seen.commands.filter((c) => c.startsWith("RCPT"))).toEqual(["RCPT TO:<ann@example.org>"]);
  const head = seen.message.split("\r\n\r\n")[0]!.replace(/\r\n[ \t]/g, " ");
  expect(head).toContain("\r\nTo: ann@example.org\r\n");
  expect(head).toContain("List-Unsubscribe: <https://board.example/unsubscribe?token=1.abc>");
  expect(head).toContain("List-Unsubscribe-Post: List-Unsubscribe=One-Click");
  expect(head).toContain("Precedence: bulk");
  expect(head).toMatch(/Content-Type: text\/plain/);
  expect(head).not.toMatch(/^(B?cc):/im);
});

it("line breaks and commas can't add a header or a recipient", async () => {
  const { seen, port } = await smtp();
  const board = mailer(`smtp://127.0.0.1:${port}`);
  await board.sendBulk({ ...message, subject: "Hi\r\nBcc: x@example.org\r\n\r\nbody" });
  expect(seen.message.split("\r\n\r\n")[0]).not.toMatch(/^Bcc:/im);
  await board.sendBulk({ ...message, to: "a,b@example.org" });
  await board.sendBulk({ ...message, to: "x<b@example.org" });
  expect(seen.commands.filter((c) => c.startsWith("RCPT")).length).toBeLessThanOrEqual(3);
  expect(seen.commands).not.toContain("RCPT TO:<b@example.org>");
});

it("ordinary mail has no unsubscribe headers", async () => {
  const { seen, port } = await smtp();
  await mailer(`smtp://127.0.0.1:${port}`).send({ ...message, unsubscribe: undefined });
  expect(seen.message).not.toMatch(/List-Unsubscribe|Precedence/);
});

it.each<[string, Parameters<typeof smtp>[0], string]>([
  ["an unknown recipient", { RCPT: "550 no such user ann@example.org" }, "refused"],
  ["a full mailbox", { RCPT: "452 try later" }, "later"],
  ["a message refused as spam", { body: "554 spam" }, "refused"],
  ["a message put off", { body: "451 greylisted" }, "later"],
  ["DATA refused", { DATA: "554 no" }, "refused"],
  ["our sender address refused", { MAIL: "550 not you" }, "unreachable"],
  ["a busy server", { greeting: "421 busy" }, "unreachable"],
  ["a server that closes down before taking it", { RCPT: "421 closing" }, "unreachable"],
  ["a connection lost after the message", { body: null }, "unclear"],
])("%s", async (_name, answers, outcome) => {
  logged.length = 0;
  const { port } = await smtp(answers);
  expect(await mailer(`smtp://127.0.0.1:${port}`).sendBulk(message)).toBe(outcome);
  expect(logged.join()).not.toContain("example.org");
});

it("nobody listening, an unknown host and a wrong password mean the server can't be used", async () => {
  const { port } = await smtp();
  await new Promise((done) => server!.close(done));
  expect(await mailer(`smtp://127.0.0.1:${port}`).sendBulk(message)).toBe("unreachable");
  expect(await mailer("smtp://no-such-host.invalid:25").sendBulk(message)).toBe("unreachable");
  const { port: closed } = await smtp({ EHLO: "250-test\r\n250 AUTH PLAIN", ["AUTH" as Step]: "535 no" });
  expect(await mailer(`smtp://a:b@127.0.0.1:${closed}`).sendBulk(message)).toBe("unreachable");
});

it("the log transport keeps addresses and text of a mass e-mail out of the log", async () => {
  logged.length = 0;
  expect(await mailer("log://").sendBulk(message)).toBe("sent");
  expect(logged.join()).not.toMatch(/ann|News|Hello/);
});
