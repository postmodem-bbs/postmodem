// SPDX-License-Identifier: AGPL-3.0-or-later
// /privmsg.php, message reports and the data export on a real board (ADR 0035): what a member is
// shown, what a late or foreign form does, old links, who is told, and what staff get to see.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type PackageDefinition, type User, urlStyle } from "@postmodem/core";
import { messageReportsStore } from "@postmodem/modules";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { type AppContext, createContext } from "#lib/server/bootstrap.ts";
import { urlsFor } from "#lib/server/links.ts";
import { eraseMember } from "#lib/server/members.ts";
import { tidyMessages } from "#lib/server/message-upkeep.ts";
import { createPackageHost } from "#lib/server/packages.ts";
import { GET as exportData } from "../account/export/+server.ts";
import { actions as reportActions, load as reportLoad } from "../report.php/+page.server.ts";
import { actions, load } from "./+page.server.ts";

const saved = { ...process.env };
let ctx: AppContext;
let n = 0;
let ola: User;
let tom: User;
let eve: User;
beforeAll(async () => {
  process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-messages-"));
  process.env.POSTMODEM_LOG_LEVEL = "error";
  process.env.POSTMODEM_PROFILE = "essentials";
  ctx = await createContext({ migrate: true });
});
afterAll(async () => {
  await ctx.db.close();
  process.env = { ...saved };
});
beforeEach(async () => {
  n++;
  const make = (name: string) =>
    ctx.db.repos.users.create({
      username: `${name}${n}`,
      email: `${name}${n}@example.org`,
      postCount: 50,
    } as never);
  [ola, tom, eve] = [await make("ola"), await make("tom"), await make("eve")];
  for (const u of [ola, tom, eve]) await ctx.db.repos.users.update(u.id, { postCount: 50 } as never);
  await mail();
});

// biome-ignore lint/suspicious/noExplicitAny: the pages' unions, read loosely in tests
type Loose = any;
async function event(user: User | null, query: string, form?: Record<string, string | string[]>) {
  const url = new URL(`http://board/privmsg.php${query}`);
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(form ?? {})) for (const one of [v].flat()) body.append(k, one);
  return {
    url,
    request: new Request(url, form ? { method: "POST", body } : {}),
    locals: {
      ctx,
      user: user && ((await ctx.db.repos.users.get(user.id)) as User),
      perms: await ctx.permissions(user?.id ?? null),
      locale: "en",
      urls: urlsFor(ctx.settings.get(urlStyle)),
      requestContext: { via: "web", locale: "en", timezone: null },
    },
  } as never;
}
const show = async (user: User | null, query: string) => (await load(await event(user, query))) as Loose;
const act = async (name: keyof typeof actions, user: User, form: Record<string, string | string[]>) =>
  (await actions[name]!(await event(user, "?x=1", form))) as Loose;
/** The address a form leads to. */
const leads = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    return new URL((e as { location: string }).location, "http://board");
  }
  throw new Error("no redirect");
};
async function mail() {
  const out: { to: string; text: string }[] = [];
  for (;;) {
    const job = await ctx.db.repos.jobs.claim(["mail.send"], "test", Date.now() + 1, 60_000);
    if (!job) return out;
    out.push(job.payload as { to: string; text: string });
    await ctx.db.repos.jobs.complete(job.id, Date.now());
  }
}
async function write(from: User, to: User, source = "Hello", subject = "Amiga") {
  await leads(act("send", from, { to: to.username, subject, source }));
  const c = (await ctx.db.repos.messages.list(to.id, false, { page: 1, perPage: 1 })).items[0]!;
  return { id: c.last!.id, c: c.conversation.id, shown: `${c.conversation.id}:${c.upTo}` };
}

it("lists a new conversation for both, without the text until it is opened", async () => {
  const m = await write(ola, tom, "The secret plan");
  const his = await show(tom, "");
  expect(his.conversations).toMatchObject([
    { other: ola.username, unread: true, waiting: false, snippet: null },
  ]);
  expect(JSON.stringify(his)).not.toContain("secret plan");
  const hers = await show(ola, "?folder=inbox");
  expect(hers.conversations).toMatchObject([
    { other: tom.username, unread: false, waiting: true, mine: true, snippet: "The secret plan" },
  ]);
  // Opening it: read for her, without when.
  const page = await show(tom, `?mode=read&p=${m.id}`);
  expect(page.messages).toMatchObject([{ fresh: true, canEdit: false, canWithdraw: false }]);
  expect(page.unreadMessages).toBe(0);
  const after = await show(ola, `?mode=read&p=${m.id}`);
  expect(after.messages).toMatchObject([{ read: true, mine: true, canEdit: false }]);
  expect(JSON.stringify(after)).not.toContain("readAt");
  expect((await show(tom, "")).conversations[0].snippet).toBe("The secret plan");
});

it("a message that isn't yours, was deleted or withdrawn is the same 404, in every mode and form", async () => {
  const m = await write(ola, tom);
  const gone = { status: 404 };
  for (const mode of ["read", "reply", "quote", "edit"]) {
    await expect(show(eve, `?mode=${mode}&p=${m.id}`)).rejects.toMatchObject(gone);
    await expect(show(eve, `?mode=${mode}&c=${m.c}`)).rejects.toMatchObject(gone);
    await expect(show(eve, `?mode=${mode}&p=999999`)).rejects.toMatchObject(gone);
  }
  for (const p of ["", "0", "-1", "1e999", "x"])
    await expect(show(ola, `?mode=read&p=${p}`)).rejects.toMatchObject(gone);
  expect(await act("reply", eve, { c: String(m.c), source: "x" })).toMatchObject({ status: 404 });
  expect(await act("edit", eve, { p: String(m.id), source: "x" })).toMatchObject({ status: 404 });
  await expect(act("withdraw", eve, { p: String(m.id), confirm: "yes" })).rejects.toMatchObject(gone);
  // The question before deleting says nothing about whose conversation it is.
  expect(await act("delete", eve, { c: m.shown })).toMatchObject({ other: "" });
  await leads(act("delete", eve, { c: m.shown, confirm: "yes" }));
  await leads(act("archive", eve, { c: m.shown }));
  expect((await show(tom, "")).conversations).toHaveLength(1);

  // Tom deletes his copy without opening it: gone for him, "read" for her.
  await leads(act("delete", tom, { c: m.shown, confirm: "yes" }));
  await expect(show(tom, `?mode=read&p=${m.id}`)).rejects.toMatchObject(gone);
  await expect(show(tom, `?mode=quote&p=${m.id}`)).rejects.toMatchObject(gone);
  expect((await show(ola, `?mode=read&p=${m.id}`)).messages[0].read).toBe(true);
});

it("deleting asks first, and keeps to what the page showed", async () => {
  const m = await write(ola, tom, "One");
  expect(await act("delete", tom, { c: m.shown })).toEqual({
    remove: [m.shown],
    other: ola.username,
    board: false,
  });
  await leads(act("reply", ola, { c: String(m.c), source: "Came since" }));
  const url = await leads(act("delete", tom, { c: m.shown, confirm: "yes" }));
  expect(url.searchParams.get("newer")).toBe("1");
  const [row] = (await show(tom, url.search)).conversations;
  expect((await show(tom, `?mode=read&c=${row.id}`)).messages).toHaveLength(1);
  expect(await act("delete", tom, {})).toMatchObject({ status: 400, data: { problem: "none-ticked" } });
  expect(await act("delete", tom, { c: ["1:2:3", "x", "1", "-1:4", "1:1e9"] })).toMatchObject({
    status: 400,
  });
});

it("archives with an undo, and old addresses find both lists", async () => {
  const m = await write(ola, tom);
  const url = await leads(act("archive", tom, { c: m.shown }));
  const inbox = await show(tom, url.search);
  expect(inbox.notice).toEqual({ done: "archived", undo: [m.shown], newer: false });
  expect(inbox.conversations).toEqual([]);
  for (const folder of ["savebox", "archive"])
    expect((await show(tom, `?folder=${folder}`)).conversations).toHaveLength(1);
  for (const folder of ["outbox", "sentbox", "sent", "nonsense"])
    expect((await show(tom, `?folder=${folder}`)).folder).toBe("inbox");
  await leads(act("unarchive", tom, { c: inbox.notice.undo }));
  expect((await show(tom, "")).conversations).toHaveLength(1);
  // The address can only say what the page knows.
  expect((await show(tom, "?done=%3Cb%3E&undo=1:2")).notice).toBeNull();
  // A page that is gone leads to the last one there is.
  expect((await show(tom, "?start=500")).conversations).toHaveLength(1);
});

it("too late to edit: told, and the text goes to the reply form", async () => {
  const m = await write(ola, tom, "Before");
  const form = await show(ola, `?mode=edit&p=${m.id}`);
  expect(form.editing).toEqual({ id: m.id, source: "Before", subject: "Amiga" });
  await leads(act("edit", ola, { p: String(m.id), subject: "Atari", source: "After" }));
  expect((await show(tom, `?mode=read&p=${m.id}`)).conversation.subject).toBe("Atari");
  expect(await act("edit", ola, { p: String(m.id), source: "Later" })).toMatchObject({
    status: 409,
    data: { form: "reply", problem: "read", values: { source: "Later" } },
  });
  expect(await act("withdraw", ola, { p: String(m.id), confirm: "yes" })).toMatchObject({ status: 409 });
  expect(await show(ola, `?mode=edit&p=${m.id}`)).toMatchObject({ editing: null, late: true });
  // Tom can't open an edit form on her message at all.
  expect(await show(tom, `?mode=edit&p=${m.id}`)).toMatchObject({ editing: null, late: false });
});

it("withdrawing asks first, takes the message from both, and tells the recipient's header", async () => {
  const m = await write(ola, tom);
  expect(await act("withdraw", ola, { p: String(m.id) })).toEqual({ withdraw: m.id });
  const publish = vi.spyOn(ctx.platform.channels, "publish");
  const url = await leads(act("withdraw", ola, { p: String(m.id), confirm: "yes" }));
  expect(url.search).toBe("?folder=inbox&done=withdrawn");
  expect(publish).toHaveBeenCalledWith("core.user", tom.id, "message.withdrawn", expect.anything());
  publish.mockRestore();
  await expect(show(tom, `?mode=read&p=${m.id}`)).rejects.toMatchObject({ status: 404 });
});

it("old links: phpBB2's member number, a name, and the previous release's reply address", async () => {
  expect((await show(ola, `?mode=post&u=${tom.id}`)).to).toBe(tom.username);
  expect((await show(ola, `?mode=post&u=${tom.username}`)).to).toBe(tom.username);
  // A number nobody has may be a name; a deleted account's isn't given away.
  expect((await show(ola, "?mode=post&u=987654")).to).toBe("987654");
  await eraseMember(ctx, eve, null);
  expect((await show(ola, `?mode=post&u=${eve.id}`)).to).toBe(String(eve.id));
  const m = await write(ola, tom, "See [hide]this[/hide]");
  const url = await leads(show(tom, `?mode=post&reply=${m.id}`));
  expect(url.search).toBe(`?mode=quote&p=${m.id}`);
  const quote = (await show(tom, url.search)).quote;
  expect(quote).toContain(`[quote="${ola.username}"]`);
  expect(quote).not.toContain("this");
  await expect(show(null, "?mode=read&p=1")).rejects.toMatchObject({ status: 303 });
});

it("one e-mail per conversation until it is opened, never the text, none for an edit", async () => {
  const m = await write(ola, tom, "Not in any e-mail");
  await leads(act("reply", ola, { c: String(m.c), source: "Second" }));
  await leads(act("edit", ola, { p: String(m.id), source: "Third" }));
  const sent = await mail();
  expect(sent.map((x) => x.to)).toEqual([tom.email]);
  expect(sent[0]!.text).toContain(`mode=read&p=${m.id}`);
  expect(sent[0]!.text).not.toMatch(/Not in any|Amiga/);
  await show(tom, `?mode=read&p=${m.id}`);
  await leads(act("reply", ola, { c: String(m.c), source: "Fourth" }));
  expect(await mail()).toHaveLength(1);
});

it("the board's message and a deleted member's can't be answered; what was typed isn't lost", async () => {
  const m = await write(ola, tom);
  await show(tom, `?mode=read&p=${m.id}`);
  await eraseMember(ctx, ola, null);
  const page = await show(tom, `?mode=quote&p=${m.id}`);
  expect(page).toMatchObject({
    noReply: "deleted",
    quote: "",
    conversation: { other: "Deleted user", otherRef: null },
  });
  expect(page.messages[0].author).toBe("Deleted user");
  expect(await act("reply", tom, { c: String(m.c), source: "Hello?" })).toMatchObject({
    status: 409,
    data: { problem: "no-reply", values: { source: "Hello?" } },
  });
  // Imported from nobody known: the same label, never the board's name.
  await ctx.db.repos.messages.start({
    starterId: null,
    otherId: tom.id,
    subject: "Old",
    source: "x",
    createdAt: 1,
  });
  expect((await show(tom, "")).conversations.map((c: Loose) => c.other)).toEqual([
    "Deleted user",
    "Deleted user",
  ]);
});

it("a message can be reported: a copy with what the reporter saw, each opening on record", async () => {
  const m = await write(tom, ola, "one");
  await show(ola, `?mode=read&p=${m.id}`);
  await leads(act("delete", ola, { c: m.shown, confirm: "yes" }));
  await leads(act("reply", tom, { c: String(m.c), source: "two" }));
  await show(ola, `?mode=read&c=${m.c}`);
  await leads(act("reply", ola, { c: String(m.c), source: "three" }));
  await leads(act("reply", tom, { c: String(m.c), source: "four, rude" }));
  const [last] = (await ctx.db.repos.messages.allFor(ola.id)).slice(-1);
  const at = async (user: User, query: string, form?: Record<string, string>) =>
    event(user, query, form) as never;
  // Not opened yet: it could still change. And only what one received.
  await expect(reportLoad(await at(ola, `?pm=${last!.id}`))).rejects.toMatchObject({ status: 303 });
  await show(ola, `?mode=read&p=${last!.id}`);
  await expect(reportLoad(await at(tom, `?pm=${last!.id}`))).rejects.toMatchObject({ status: 404 });
  await expect(reportLoad(await at(eve, `?pm=${last!.id}`))).rejects.toMatchObject({ status: 404 });
  await expect(
    reportActions.report!(await at(eve, `?pm=${last!.id}`, { reason: "x" })),
  ).rejects.toMatchObject({ status: 404 });
  const slot = (await show(ola, `?mode=read&p=${last!.id}`)).messages.map((x: Loose) => x.slot.length);
  expect(slot).toEqual([1, 0, 1]);

  await reportActions.report!(await at(ola, `?pm=${last!.id}`, { reason: "Insults" }));
  const store = messageReportsStore(ctx.db.kysely.withoutPlugins());
  const [open] = await store.open();
  // Without "one", which she deleted.
  expect((await store.get(open!.id))!.copy.map((x) => x.source)).toEqual(["two", "three", "four, rude"]);

  // Neither party, nor a moderator of single forums, only board-wide staff.
  const { repos } = ctx.db;
  const role = (await repos.roles.byKey("core:moderator"))!.id;
  const forum = await repos.nodes.create({ parentId: null, kind: "forum", title: "F" });
  await repos.grants.create(role, { type: "user", id: eve.id }, forum.id);
  for (const u of [ola, tom, eve])
    await expect(reportLoad(await at(u, `?mode=message&id=${open!.id}`))).rejects.toMatchObject({
      status: 403,
    });
  expect(((await reportLoad(await at(eve, "?mode=queue"))) as Loose).messages).toEqual([]);
  await expect(
    reportActions.closeMessage!(await at(eve, "", { id: String(open!.id) })),
  ).rejects.toMatchObject({ status: 403 });

  await repos.grants.create(role, { type: "user", id: eve.id }, null);
  const queue = (await reportLoad(await at(eve, "?mode=queue"))) as Loose;
  expect(queue.messages).toMatchObject([{ id: open!.id, reporter: ola.username }]);
  expect(JSON.stringify(queue)).not.toMatch(/Insults|rude/);
  const records = async () =>
    (await repos.audit.recent(500)).filter(
      (a) => a.action === "reports.messageOpened" && a.actorId === eve.id,
    );
  expect(await records()).toHaveLength(0);
  const review = (await reportLoad(await at(eve, `?mode=message&id=${open!.id}`))) as Loose;
  expect(review.messages).toHaveLength(3);
  expect(await records()).toHaveLength(1);
  // Staff have no other way in.
  await expect(show(eve, `?mode=read&p=${last!.id}`)).rejects.toMatchObject({ status: 404 });

  await expect(
    reportActions.closeMessage!(await at(eve, "", { id: String(open!.id), outcome: "Warned" })),
  ).rejects.toMatchObject({ status: 303 });
  expect(await store.get(open!.id)).toMatchObject({ status: "closed", copy: [] });
  await expect(reportLoad(await at(eve, `?mode=message&id=${open!.id}`))).rejects.toMatchObject({
    status: 404,
  });
  const [note] = (await show(ola, "")).conversations;
  expect(note.other).not.toBe(eve.username);
  expect((await show(ola, `?mode=read&c=${note.id}`)).noReply).toBe("board");
});

it("a report leaves out earlier messages the reporter hasn't opened: those can still change", async () => {
  const m = await write(tom, ola, "0");
  for (let i = 1; i <= 21; i++)
    await ctx.db.repos.messages.reply({
      conversationId: m.c,
      senderId: tom.id,
      recipientId: ola.id,
      source: String(i),
      createdAt: Date.now() + i,
    });
  // Straight to the second page; the first stays unread.
  const second = (await show(ola, `?mode=read&c=${m.c}&start=20`)).messages;
  expect(second).toHaveLength(2);
  await reportActions.report!((await event(ola, `?pm=${second[1].id}`, { reason: "Spam" })) as never);
  const store = messageReportsStore(ctx.db.kysely.withoutPlugins());
  const report = (await store.open()).find((o) => o.reporterId === ola.id)!;
  expect((await store.get(report.id))!.copy.map((x) => x.source)).toEqual(["20", "21"]);
});

it("the export has conversations, and doesn't say when the other member read a message", async () => {
  const m = await write(ola, tom, "One");
  await show(tom, `?mode=read&p=${m.id}`);
  await leads(act("reply", tom, { c: String(m.c), source: "Two" }));
  await show(ola, `?mode=read&c=${m.c}`);
  await leads(act("archive", ola, { c: `${m.c}:999999` }));
  const data = await (await exportData((await event(ola, "")) as never)).json();
  expect(data.privateMessages).toEqual([
    expect.objectContaining({
      conversation: m.c,
      archived: true,
      direction: "sent",
      text: "One",
      read: true,
      editedAt: null,
    }),
    expect.objectContaining({
      conversation: m.c,
      archived: true,
      direction: "received",
      text: "Two",
      readAt: expect.any(String),
    }),
  ]);
  expect(data.privateMessages[0]).not.toHaveProperty("readAt");
});

it("packages hear about a message by ids only; a failing filter refuses", async () => {
  const heard: unknown[] = [];
  const pkg = (key: string, runtime: object): PackageDefinition => ({
    key,
    name: key,
    description: key,
    tier: 2,
    version: "1",
    setup: () => runtime,
  });
  const host = async (...installed: PackageDefinition[]) => {
    const h = await createPackageHost({
      installed,
      repos: ctx.db.repos,
      db: ctx.db.repos.raw,
      settings: { get: () => installed.map((p) => `package:${p.key}`) } as never,
      profile: "vanilla",
      log: { error() {} } as never,
      platform: ctx.platform,
    });
    return h;
  };
  const before = ctx.packages;
  try {
    ctx.packages = await host(
      pkg("listener", { on: { "message.sent": (e: unknown) => void heard.push(e) } }),
    );
    const m = await write(ola, tom, "Private");
    expect(heard).toEqual([{ messageId: m.id, conversationId: m.c, senderId: ola.id, recipientId: tom.id }]);
    ctx.packages = await host(
      pkg("broken", {
        content: {
          beforeMessage: async () => {
            throw new Error("x");
          },
        },
      }),
    );
    expect(await act("reply", ola, { c: String(m.c), source: "x" })).toMatchObject({
      status: 403,
      data: { problem: "refused", refusal: { code: "package-error" }, values: { source: "x" } },
    });
  } finally {
    ctx.packages = before;
  }
});

it("the start-up job gives an old replica's message its conversation", async () => {
  await ctx.db.repos.messages.insertMany([
    {
      id: 500_000 + n,
      senderId: ola.id,
      recipientId: tom.id,
      subject: "From the old release",
      source: "x",
      createdAt: Date.now(),
      readAt: null,
      senderDeleted: false,
      recipientDeleted: false,
    },
  ]);
  expect((await show(tom, "")).conversations).toEqual([]);
  expect(await tidyMessages(ctx)).toMatchObject({ messages: 1, conversations: 1 });
  expect((await show(tom, "")).conversations).toMatchObject([{ subject: "From the old release" }]);
});
