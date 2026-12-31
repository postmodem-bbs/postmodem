// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/mail (#146): who may, every form that must not start a mailing, and the board sending one.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  boardMail,
  hashPassword,
  MASS_MAIL_JOB,
  type MailOutcome,
  massMailPerMinute,
  type User,
} from "@postmodem/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AppContext, createContext } from "#lib/server/bootstrap.ts";
import type { MailMessage } from "#lib/server/mail.ts";
import { massMailJob } from "#lib/server/mass-mail.ts";
import { GET as exportData } from "../../account/export/+server.ts";
import { actions, load } from "./+page.server.ts";

const PASSWORD = "correct horse battery";
const saved = { ...process.env };
let ctx: AppContext;
let admin: User;
let ann: User;
let bulk: MailMessage[];
let answer: (m: MailMessage) => MailOutcome;

const FULL = ["admin.access", "admin.mail"];
function event({
  can = FULL,
  form,
  guest,
}: {
  can?: string[];
  form?: Record<string, string>;
  guest?: boolean;
}) {
  const url = new URL("http://board/admin/mail");
  const body = new FormData();
  for (const [key, value] of Object.entries(form ?? {})) body.set(key, value);
  return {
    locals: { ctx, user: guest ? null : admin, perms: { can: (c: string) => can.includes(c) } },
    url,
    getClientAddress: () => "192.0.2.1",
    request: new Request(url, form ? { method: "POST", body } : {}),
  } as never; // only the fields the page reads
}
/** What an action answers, redirects and errors included. */
const post = async (name: keyof typeof actions, form: Record<string, string>, opts: object = {}) => {
  try {
    return (await actions[name]!(event({ ...opts, form }))) as never;
  } catch (e) {
    return e as never;
  }
};
const TEXT = { to: "everyone", subject: "News", body: "Hello\neveryone" };
type Shown = { recipients: number; token: string; sample: { subject: string; text: string } };
const shown = async (text = TEXT) => (await post("preview", text)) as Shown;
const confirmed = (s: Shown, over: Record<string, string> = {}) => ({
  ...TEXT,
  token: s.token,
  recipients: String(s.recipients),
  confirm: "on",
  password: PASSWORD,
  ...over,
});
const jobs = (type: string) =>
  ctx.db.kysely.selectFrom("jobs").select("payload").where("type", "=", type).execute();
/** Runs what is queued, however far ahead. */
const work = async () => {
  for (let i = 0; i < 50; i++) if (!(await ctx.worker.runOnce(Date.now() + 86_400_000))) return;
};

beforeEach(async () => {
  process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-mass-mail-"));
  process.env.POSTMODEM_LOG_LEVEL = "error";
  ctx = await createContext({ migrate: true });
  const { repos } = ctx.db;
  admin = await repos.users.create({ username: "admin", email: "admin@example.org" });
  ann = await repos.users.create({ username: "ann", email: "ann@example.org", locale: "pl" });
  const { scheme, hash } = await hashPassword(PASSWORD);
  await repos.credentials.set(admin.id, scheme, hash);
  const role = (await repos.roles.byKey("core:admin"))!;
  await repos.grants.create(role.id, { type: "user", id: admin.id }, null);
  bulk = [];
  answer = () => "sent";
  ctx.mailer.sendBulk = async (m) => {
    bulk.push(m);
    return answer(m);
  };
});
afterEach(async () => {
  await ctx.db.close();
  process.env = { ...saved };
});

describe("who may", () => {
  it("guests sign in; members and admins without admin.mail get a 403, on every action", async () => {
    for (const [who, status] of [
      [{ guest: true, can: [] }, 303],
      [{ can: [] }, 403],
      [{ can: ["admin.access", "admin.users", "admin.config"] }, 403],
      [{ can: ["admin.mail"] }, 403],
    ] as const) {
      const opts = { ...who, can: [...who.can] };
      await expect((async () => load(event(opts)))()).rejects.toMatchObject({ status });
      for (const name of ["preview", "edit", "test", "send", "stop"])
        expect(await post(name, { ...TEXT, confirm: "on", password: PASSWORD, id: "1" }, opts)).toMatchObject(
          {
            status,
          },
        );
    }
    expect(await ctx.db.repos.massMail.recent(5)).toEqual([]);
  });

  it("of the built-in roles, only the administrator's has admin.mail", async () => {
    const may = (await ctx.db.repos.roles.all()).filter((r) =>
      Object.entries(r.capabilities).some(
        ([c, e]) => e === "allow" && ["*", "admin.*", "admin.mail"].includes(c),
      ),
    );
    expect(may.map((r) => r.key)).toEqual(["core:admin"]);
  });
});

describe("before sending", () => {
  it("shows the message as sent, without a working link, and the exact number", async () => {
    await ctx.db.platform.preferences.save(
      (await ctx.db.repos.users.create({ username: "out", email: "out@example.org" })).id,
      boardMail.key,
      false,
    );
    const s = await shown();
    expect(s).toMatchObject({ step: "confirm", recipients: 2, sample: { subject: "[Postmodem] News" } });
    expect(s.sample.text).toContain("Hello\neveryone");
    expect(s.sample.text).toContain("/unsubscribe?token=…");
    expect(await jobs(MASS_MAIL_JOB)).toEqual([]);
  });

  it("refuses bad input and gives back what was typed", async () => {
    for (const [over, error] of [
      [{ subject: "\r\n" }, "subject-missing"],
      [{ body: " " }, "body-missing"],
      [{ body: "x".repeat(20_001) }, "body-long"],
      [{ to: "" }, "group"],
      [{ to: "999" }, "group"],
      [{ to: "1 or 1=1" }, "group"],
      [{ to: "EVERYONE" }, "group"],
    ] as const) {
      const values = { ...TEXT, ...over };
      for (const name of ["preview", "test", "send"])
        expect(await post(name, { ...values, confirm: "on", password: PASSWORD })).toMatchObject({
          status: 400,
          data: { step: "write", error, values: { to: values.to } },
        });
    }
    expect(await ctx.db.repos.massMail.recent(5)).toEqual([]);
  });

  it("a test goes to the admin alone, with a working link, a few times an hour", async () => {
    const s = await shown();
    for (let i = 0; i < 5; i++)
      expect(await post("test", { ...TEXT, token: s.token })).toMatchObject({ tested: true, token: s.token });
    expect(await post("test", TEXT)).toMatchObject({ status: 429, data: { error: "test-limit" } });
    const sent = (await jobs("mail.send")).map((j) => JSON.parse(j.payload) as MailMessage);
    expect(sent).toHaveLength(5);
    expect(new Set(sent.map((m) => m.to))).toEqual(new Set(["admin@example.org"]));
    expect(sent[0]!.unsubscribe).toMatch(/token=\d+-[\w-]{43}$/);
    expect(await ctx.db.repos.massMail.recent(5)).toEqual([]);
  });

  it("needs the tick, the password and the number that was shown", async () => {
    const s = await shown();
    expect(await post("send", confirmed(s, { confirm: "" }))).toMatchObject({ data: { error: "confirm" } });
    for (const password of ["", "wrong", `${PASSWORD} `])
      expect(await post("send", confirmed(s, { password }))).toMatchObject({ data: { error: "password" } });
    for (const recipients of ["", "1", "3", "2e0", "-2"])
      expect(await post("send", confirmed(s, { recipients }))).toMatchObject({
        status: 409,
        data: { error: "count", recipients: 2 },
      });
    expect(await ctx.db.repos.massMail.recent(5)).toEqual([]);
    expect(await jobs(MASS_MAIL_JOB)).toEqual([]);
  });

  it("guessing the password here is slowed down like signing in", async () => {
    const s = await shown();
    let last: unknown;
    for (let i = 0; i < 6; i++) last = await post("send", confirmed(s, { password: "wrong" }));
    expect(last).toMatchObject({ status: 429, data: { error: "throttled" } });
    // The right one has to wait as well, or the answer would tell.
    expect(await post("send", confirmed(s))).toMatchObject({ status: 429 });
    expect(await ctx.db.repos.massMail.recent(5)).toEqual([]);
  });
});

describe("sending", () => {
  it("sends once to each, in their language, however often the form is posted", async () => {
    const s = await shown();
    const answers = await Promise.all([post("send", confirmed(s)), post("send", confirmed(s))]);
    for (const a of answers) expect(a).toMatchObject({ status: 303, location: "/admin/mail" });
    expect(await post("send", confirmed(await shown()))).toMatchObject({ data: { error: "running" } });
    await work();
    expect(bulk.map((m) => m.to)).toEqual(["admin@example.org", "ann@example.org"]);
    expect(bulk[1]!.text).toContain("Witaj ann,");
    expect(bulk[1]!.text).toContain("Hello\neveryone");
    expect(bulk[1]!.text).toContain(bulk[1]!.unsubscribe);
    expect(bulk[0]!.unsubscribe).not.toBe(bulk[1]!.unsubscribe);
    expect(await load(event({}))).toMatchObject({
      running: null,
      mailings: [{ status: "done", sent: 2, recipients: 2, author: "admin", everyone: true }],
    });
  });

  it("what looks like markup or a placeholder is sent as typed", async () => {
    const body = "<script>x</script> { $name } {name} $& [b]x[/b]";
    const s = (await post("preview", { ...TEXT, body })) as Shown;
    expect(s.sample.text).toContain(body);
    await post("send", confirmed(s, { body }));
    await work();
    expect(bulk[0]!.text).toContain(body);
  });

  it("the author's data export has what they sent, and never to whom", async () => {
    await post("send", confirmed(await shown()));
    const answer = await exportData({ locals: { ctx, user: admin, locale: "en" } } as never);
    const { massMail } = (await answer.json()) as { massMail: unknown };
    expect(massMail).toMatchObject({ written: [{ subject: "News", text: "Hello\neveryone" }], onTheWay: [] });
    expect(JSON.stringify(massMail)).not.toContain("ann");
  });

  it("stops at the button, and only while it runs", async () => {
    await ctx.settings.set(massMailPerMinute, 6); // one a run
    await post("send", confirmed(await shown()));
    const { id } = (await ctx.db.repos.massMail.sending())!;
    await ctx.worker.runOnce(Date.now() + 1000);
    expect(await post("stop", { id: String(id) })).toMatchObject({ status: 303 });
    expect(await post("stop", { id: "x" })).toMatchObject({ status: 400 });
    await work();
    expect(bulk).toHaveLength(1);
    expect(await ctx.db.repos.massMail.get(id)).toMatchObject({ status: "stopped", reason: "admin" });
  });

  it.each([
    [
      "is banned",
      () =>
        ctx.db.repos.bans.create({
          kind: "user",
          value: String(admin.id),
          reason: "",
          createdBy: null,
          expiresAt: null,
        }),
    ],
    ["is no longer active", () => ctx.db.repos.users.update(admin.id, { status: "inactive" })],
    [
      "is no longer an administrator",
      async () => {
        for (const g of await ctx.db.repos.grants.all())
          if (g.subject.type === "user") await ctx.db.repos.grants.remove(g.id);
      },
    ],
  ])("ends when the admin who started it %s", async (_what, change) => {
    await post("send", confirmed(await shown()));
    await change();
    await work();
    expect(bulk).toEqual([]);
    expect((await ctx.db.repos.massMail.recent(1))[0]).toMatchObject({ status: "stopped", reason: "sender" });
  });

  it("other mail goes out between two runs", async () => {
    await ctx.settings.set(massMailPerMinute, 6);
    await post("send", confirmed(await shown()));
    const order: string[] = [];
    ctx.mailer.sendBulk = async () => {
      order.push("mass");
      return "sent";
    };
    ctx.mailer.send = async () => void order.push("reset");
    const now = Date.now();
    await ctx.worker.runOnce(now);
    await ctx.sendMail({ to: ann.email!, subject: "Reset", text: "x" });
    await ctx.worker.runOnce(Date.now());
    await work();
    expect(order).toEqual(["mass", "reset", "mass"]);
  });

  it("after an outage, a server that still doesn't answer costs nobody their message", async () => {
    answer = () => "unclear";
    await post("send", confirmed(await shown()));
    await ctx.worker.runOnce(Date.now() + 1000);
    ctx.mailer.verify = async () => {
      throw new Error("down");
    };
    const { id, run } = (await ctx.db.repos.massMail.sending())!;
    await ctx.db.repos.massMail.update(id, { pausedUntil: null });
    await massMailJob(ctx, { mailingId: id, run });
    expect(bulk).toHaveLength(1);
    expect(await ctx.db.repos.massMail.get(id)).toMatchObject({ status: "sending", outages: 2 });
  });
});
