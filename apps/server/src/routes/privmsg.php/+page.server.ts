// SPDX-License-Identifier: AGPL-3.0-or-later
// /privmsg.php — private messages as conversations (ADR 0035), at phpBB2's address:
//   ?folder=inbox|savebox            the inbox and the archive (25 a page, ?start= like phpBB2);
//                                    outbox, sentbox and our old "sent" are the inbox now
//   ?mode=read&p=ID                  the conversation at that message (?c=ID&start=N: a page of it)
//   ?mode=reply|quote|edit&p=ID      the same, with that form open
//   ?mode=post[&u=NUMBER|NAME]       start a conversation
// Rules in @postmodem/core (messaging.ts). Everything is a plain form: what can't be undone, and
// what came too late, is answered on the page itself.
import {
  boardName,
  type Conversation,
  editMessage,
  type Id,
  type MessageProblem,
  type MessageRules,
  maxPostLength,
  newMemberPosts,
  openConversation,
  otherMember,
  replyMessage,
  type SendResult,
  type ShownConversation,
  sendMessage,
  type User,
  withdrawMessage,
} from "@postmodem/core";
import { translator } from "@postmodem/i18n";
import { excerpt } from "@postmodem/markup";
import { error, fail, redirect } from "@sveltejs/kit";
import { normaliseStart } from "#lib/pagination.ts";
import { afterMessage, live } from "#lib/server/notifications.ts";
import { forRequest } from "#lib/server/packages.ts";
import { quoteSource } from "#lib/server/posting.ts";
import { readerOf } from "#lib/server/reader.ts";
import { editorSmilies } from "#lib/server/smilies.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

const PER_PAGE = 25;
const MESSAGES_PER_PAGE = 20;
const SNIPPET = 120;

function signedIn({ locals, url }: Pick<RequestEvent, "locals" | "url">) {
  if (!locals.user) redirect(303, `/login.php?redirect=${encodeURIComponent(url.pathname + url.search)}`);
  return locals.user;
}

const idOf = (v: unknown): Id => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : 0;
};

/** "conversation:newest message", as the page's forms carry it. */
const shownOf = (values: Iterable<unknown>): ShownConversation[] =>
  [...values].slice(0, PER_PAGE).flatMap((v) => {
    const m = /^(\d{1,15}):(\d{1,15})$/.exec(String(v));
    return m ? [{ id: Number(m[1]), upTo: Number(m[2]) }] : [];
  });

const folderOf = (v: unknown) => (v === "savebox" || v === "archive" ? "archive" : "inbox");

/** How the other member is shown: a name, the board's, or the deleted-user label. */
async function namesFor(locals: App.Locals, ids: (Id | null)[]) {
  const people = await locals.ctx.db.repos.users.getMany(ids.filter((i): i is Id => i !== null));
  const t = translator(locals.locale);
  return (id: Id | null, board = false) => {
    if (id === null && board) return locals.ctx.settings.get(boardName);
    const user = id === null ? undefined : people.get(id);
    return user && user.status !== "deleted" ? user.username : t("deleted-user");
  };
}

async function loadThread({ locals, url }: Pick<RequestEvent, "locals" | "url">, user: User) {
  const { ctx } = locals;
  const { repos } = ctx.db;
  const censor = ctx.censor.text;
  const mode = url.searchParams.get("mode");
  const messageId = idOf(url.searchParams.get("p"));
  const conversationId = idOf(url.searchParams.get("c"));
  const start = normaliseStart(url.searchParams.get("start"), MESSAGES_PER_PAGE, Number.MAX_SAFE_INTEGER);
  const opened = await openConversation(
    repos,
    user,
    messageId ? { messageId } : { conversationId, page: start / MESSAGES_PER_PAGE + 1 },
    MESSAGES_PER_PAGE,
  );
  // Not theirs, deleted or withdrawn: no word on which.
  if (!opened) error(404, "Not found");
  const { conversation: c, messages } = opened;
  const target = messageId ? messages.items.find((m) => m.id === messageId) : undefined;
  if (messageId && !target) error(404, "Not found");

  const other = otherMember(c, user.id);
  const recipient = other === null ? undefined : await repos.users.get(other);
  const name = await namesFor(locals, [other, user.id]);
  const maySend = locals.perms.can("pm.send", null);
  const noReply = c.board
    ? ("board" as const)
    : other === user.id
      ? ("self" as const)
      : !recipient || recipient.status === "deleted"
        ? ("deleted" as const)
        : maySend
          ? null
          : ("forbidden" as const);
  const unread = (m: { senderId: Id | null; readAt: number | null }) =>
    m.senderId === user.id && m.readAt === null;
  const editing = mode === "edit" && target && maySend && unread(target) ? target : undefined;
  const slots = forRequest(locals);
  return {
    mode: "read" as const,
    conversation: {
      id: c.id,
      subject: censor(c.subject),
      board: c.board,
      other: name(other, c.board),
      otherRef:
        recipient && recipient.status !== "deleted" ? { id: recipient.id, slug: recipient.slug } : null,
      archived: await repos.messages.isArchived(c.id, user.id),
      shown: `${c.id}:${messages.upTo}`,
    },
    noReply,
    // The reply form's start: a quote, else empty.
    quote:
      mode === "quote" && target && !noReply
        ? quoteSource(
            target.senderId === user.id ? user.username : name(target.senderId),
            target.source,
            censor,
          )
        : "",
    editing: editing
      ? {
          id: editing.id,
          source: editing.source,
          subject: (await repos.messages.isOnly(editing.id)) ? c.subject : null,
        }
      : null,
    /** They followed an edit link too late. */
    late: mode === "edit" && !!target && target.senderId === user.id && target.readAt !== null,
    messages: await Promise.all(
      messages.items.map(async (m) => ({
        id: m.id,
        mine: m.senderId === user.id,
        author: name(m.senderId, c.board),
        at: m.createdAt,
        editedAt: m.editedAt,
        fresh: messages.fresh.has(m.id),
        // Whether, not when: that is the other member's business.
        read: m.readAt !== null,
        canEdit: maySend && unread(m),
        canWithdraw: unread(m),
        html: await ctx.renderer.preview(m.source, readerOf(locals)),
        slot: await slots.slot("message.actions", { message: m }),
      })),
    ),
    total: messages.total,
    start: (messages.page - 1) * MESSAGES_PER_PAGE,
    perPage: MESSAGES_PER_PAGE,
    smilies: await editorSmilies(ctx),
    maxLength: ctx.settings.get(maxPostLength),
    // The root layout counted while this marked messages read.
    unreadMessages: await repos.messages.unreadCount(user.id),
  };
}

async function loadList({ locals, url }: Pick<RequestEvent, "locals" | "url">, user: User) {
  const { repos } = locals.ctx.db;
  const censor = locals.ctx.censor.text;
  const folder = folderOf(url.searchParams.get("folder"));
  const start = normaliseStart(url.searchParams.get("start"), PER_PAGE, Number.MAX_SAFE_INTEGER);
  const list = (at: number) =>
    repos.messages.list(user.id, folder === "archive", { page: at / PER_PAGE + 1, perPage: PER_PAGE });
  let page = await list(start);
  // Everything on the last page was archived or deleted: back to what is the last page now.
  const last = normaliseStart(start, PER_PAGE, page.total);
  if (last !== start) page = await list(last);
  const others = page.items.map((row) => otherMember(row.conversation, user.id));
  const name = await namesFor(locals, others);
  return {
    mode: "list" as const,
    folder,
    start: last,
    perPage: PER_PAGE,
    total: page.total,
    conversations: page.items
      // Nothing left to see: a replica of the previous release deleted it a moment ago.
      .filter((row) => row.upTo > 0)
      .map(({ conversation: c, ...row }) => {
        const mine = row.last?.senderId === user.id;
        return {
          id: c.id,
          shown: `${c.id}:${row.upTo}`,
          subject: censor(c.subject),
          other: name(otherMember(c, user.id), c.board),
          href: row.openAt
            ? `/privmsg.php?mode=read&p=${row.openAt}#m${row.openAt}`
            : `/privmsg.php?mode=read&c=${c.id}`,
          at: row.lastAt,
          unread: row.unread > 0,
          /** Their own latest message, still waiting to be opened. */
          waiting: mine && row.last?.readAt === null,
          mine,
          // Nobody reads a text that can still change (ADR 0035): no preview until it is opened.
          snippet:
            row.last && (mine || row.last.readAt !== null)
              ? excerpt(row.last.source, SNIPPET, undefined, censor)
              : null,
        };
      }),
  };
}

const DONE = ["archived", "unarchived", "deleted", "withdrawn", "sent", "edited"] as const;
/** What the last form did, from the address: only words the page knows. */
function noticeOf(url: URL) {
  const done = DONE.find((d) => d === url.searchParams.get("done")) ?? null;
  if (!done && url.searchParams.get("newer") !== "1") return null;
  const undo = shownOf((url.searchParams.get("undo") ?? "").split(",")).map((s) => `${s.id}:${s.upTo}`);
  return { done, undo: done === "archived" ? undo : [], newer: url.searchParams.get("newer") === "1" };
}

export const load: PageServerLoad = async (event) => {
  const user = signedIn(event);
  const { url, locals } = event;
  const mode = url.searchParams.get("mode");
  const notice = noticeOf(url);
  // The previous release's reply links, in e-mails and bookmarks.
  const oldReply = mode === "post" ? idOf(url.searchParams.get("reply")) : 0;
  if (oldReply) redirect(303, `/privmsg.php?mode=quote&p=${oldReply}#reply`);
  if (mode === "read" || mode === "reply" || mode === "quote" || mode === "edit")
    return { notice, ...(await loadThread(event, user)) };
  if (mode === "post") {
    if (!locals.perms.can("pm.send", null)) error(403, "Forbidden");
    const u = (url.searchParams.get("u") ?? "").slice(0, 100);
    const byNumber = /^\d+$/.test(u) ? await locals.ctx.db.repos.users.get(idOf(u)) : undefined;
    return {
      mode: "post" as const,
      notice,
      to: byNumber?.status === "active" ? byNumber.username : u,
      smilies: await editorSmilies(locals.ctx),
      maxLength: locals.ctx.settings.get(maxPostLength),
    };
  }
  return { notice, ...(await loadList(event, user)) };
};

const STATUS: Record<MessageProblem, number> = {
  "sign-in": 401,
  forbidden: 403,
  "recipient-unknown": 400,
  self: 400,
  "subject-missing": 400,
  "subject-long": 400,
  "body-missing": 400,
  "body-long": 400,
  "new-member": 403,
  "not-found": 404,
  "no-reply": 409,
  read: 409,
  refused: 403,
};

const sourceOf = (form: FormData) => String(form.get("source") ?? "").replace(/\r\n/g, "\n");

/** The posting limit, the command, then everybody who hears about it: for a first message and replies. */
async function send(
  { locals }: RequestEvent,
  user: User,
  command: (rules: MessageRules) => Promise<SendResult>,
): Promise<{ sent: Extract<SendResult, { ok: true }> } | { status: number; failure: Failure }> {
  const { ctx } = locals;
  const now = Date.now();
  const key = String(user.id);
  const wait = await ctx.throttles.posting.wait(key, now);
  if (wait > 0)
    return { status: 429, failure: { problem: "flood", seconds: Math.ceil(wait / 1000), refusal: null } };
  const result = await command({
    maxLength: ctx.settings.get(maxPostLength),
    newMemberPosts: ctx.settings.get(newMemberPosts),
    now,
    hooks: ctx.packages.contentHooks(),
  });
  if (!result.ok)
    return {
      status: STATUS[result.problem],
      failure: { problem: result.problem, seconds: 0, refusal: result.refusal ?? null },
    };
  await ctx.throttles.posting.fail(key, now);
  await afterMessage(ctx, result, result.recipient, user);
  const ids = {
    messageId: result.message.id,
    conversationId: result.conversation.id,
    senderId: user.id,
    recipientId: result.recipient.id,
  };
  await ctx.packages.emit("message.sent", ids, locals.requestContext);
  ctx.log.info("private message sent", { messageId: ids.messageId, from: user.id });
  return { sent: result };
}
interface Failure {
  problem: MessageProblem | "flood";
  seconds: number;
  refusal: Extract<SendResult, { ok: false }>["refusal"] | null;
}

const to = (query: Record<string, string | number | undefined>, hash = "") => {
  const q = Object.entries(query).flatMap(([k, v]) =>
    v === undefined || v === "" || v === 0 ? [] : [`${k}=${encodeURIComponent(v)}`],
  );
  return `/privmsg.php?${q.join("&")}${hash}`;
};

/** Where archiving and deleting lead: the list the form was on, or the thread's. */
const listOf = (form: FormData) => ({
  folder: folderOf(form.get("folder")) === "archive" ? "savebox" : "inbox",
  start: normaliseStart(form.get("start"), PER_PAGE, Number.MAX_SAFE_INTEGER),
});

async function otherOf(event: RequestEvent, conversation: Conversation | undefined, user: User) {
  if (!conversation) return "";
  const id = otherMember(conversation, user.id);
  return (await namesFor(event.locals, [id]))(id, conversation.board);
}

export const actions: Actions = {
  send: async (event) => {
    const user = signedIn(event);
    const { locals } = event;
    const form = await event.request.formData();
    const values = {
      to: String(form.get("to") ?? "").slice(0, 100),
      subject: String(form.get("subject") ?? ""),
      source: sourceOf(form),
    };
    if (form.get("intent") === "preview")
      return {
        form: "new" as const,
        values,
        preview: await locals.ctx.renderer.preview(values.source, readerOf(locals)),
      };
    const r = await send(event, user, (rules) =>
      sendMessage(locals.ctx.db.repos, locals.perms, user, values, rules),
    );
    if ("failure" in r) return fail(r.status, { form: "new" as const, values, ...r.failure });
    redirect(303, to({ folder: "inbox", done: "sent" }));
  },

  reply: async (event) => {
    const user = signedIn(event);
    const { locals } = event;
    const form = await event.request.formData();
    const values = { source: sourceOf(form) };
    if (form.get("intent") === "preview")
      return {
        form: "reply" as const,
        values,
        preview: await locals.ctx.renderer.preview(values.source, readerOf(locals)),
      };
    const conversationId = idOf(form.get("c"));
    const r = await send(event, user, (rules) =>
      replyMessage(locals.ctx.db.repos, locals.perms, user, { conversationId, source: values.source }, rules),
    );
    if ("failure" in r) return fail(r.status, { form: "reply" as const, values, ...r.failure });
    redirect(303, to({ mode: "read", p: r.sent.message.id, done: "sent" }, `#m${r.sent.message.id}`));
  },

  edit: async (event) => {
    const user = signedIn(event);
    const { locals } = event;
    const { ctx } = locals;
    const form = await event.request.formData();
    const id = idOf(form.get("p"));
    const values = {
      source: sourceOf(form),
      subject: form.has("subject") ? String(form.get("subject")) : undefined,
    };
    if (form.get("intent") === "preview")
      return {
        form: "edit" as const,
        values,
        preview: await ctx.renderer.preview(values.source, readerOf(locals)),
      };
    const r = await editMessage(
      ctx.db.repos,
      locals.perms,
      user,
      { id, ...values },
      { maxLength: ctx.settings.get(maxPostLength) },
    );
    if (r.ok) redirect(303, to({ mode: "read", p: id, done: "edited" }, `#m${id}`));
    const failure = { problem: r.problem, seconds: 0, refusal: null };
    // Too late: what they typed goes into the reply form.
    if (r.problem === "read")
      return fail(STATUS.read, { form: "reply" as const, values: { source: values.source }, ...failure });
    return fail(STATUS[r.problem], { form: "edit" as const, values, ...failure });
  },

  withdraw: async (event) => {
    const user = signedIn(event);
    const { locals } = event;
    const { repos } = locals.ctx.db;
    const form = await event.request.formData();
    const id = idOf(form.get("p"));
    if (form.get("confirm") !== "yes") return { withdraw: id };
    const before = await repos.messages.get(id, user.id);
    const r = await withdrawMessage(repos, user, id);
    if (!r.ok) {
      if (r.problem === "not-found") error(404, "Not found");
      return fail(STATUS[r.problem], {
        form: "withdraw" as const,
        problem: r.problem,
        seconds: 0,
        refusal: null,
      });
    }
    // The recipient's header counted it.
    if (before) await live(locals.ctx, "core.user", before.recipientId, "message.withdrawn");
    redirect(
      303,
      r.conversationId === null
        ? to({ folder: "inbox", done: "withdrawn" })
        : to({ mode: "read", c: r.conversationId, done: "withdrawn", start: listStart(form) }),
    );
  },

  archive: async (event) => {
    const user = signedIn(event);
    const form = await event.request.formData();
    const shown = shownOf(form.getAll("c"));
    if (!shown.length) return fail(400, { problem: "none-ticked" as const, seconds: 0, refusal: null });
    const { messages } = event.locals.ctx.db.repos;
    const done = await messages.setArchived(user.id, shown, true);
    const undo = shown.filter((s) => done.includes(s.id)).map((s) => `${s.id}:${s.upTo}`);
    // Something came in since the page was made: those stay, and the page says why.
    let newer = 0;
    for (const { id } of shown)
      if (
        !done.includes(id) &&
        (await messages.conversation(id, user.id)) &&
        !(await messages.isArchived(id, user.id))
      )
        newer = 1;
    redirect(
      303,
      to({
        ...listOf(form),
        done: done.length ? "archived" : undefined,
        undo: undo.join(","),
        newer,
      }),
    );
  },

  unarchive: async (event) => {
    const user = signedIn(event);
    const form = await event.request.formData();
    const shown = shownOf(form.getAll("c"));
    if (!shown.length) return fail(400, { problem: "none-ticked" as const, seconds: 0, refusal: null });
    await event.locals.ctx.db.repos.messages.setArchived(user.id, shown, false);
    redirect(303, to({ ...listOf(form), done: "unarchived" }));
  },

  delete: async (event) => {
    const user = signedIn(event);
    const { repos } = event.locals.ctx.db;
    const form = await event.request.formData();
    const shown = shownOf(form.getAll("c"));
    if (!shown.length) return fail(400, { problem: "none-ticked" as const, seconds: 0, refusal: null });
    if (form.get("confirm") !== "yes") {
      const one = shown.length === 1 ? await repos.messages.conversation(shown[0]!.id, user.id) : undefined;
      return {
        // What was on the page when they asked, not what is there when they confirm.
        remove: shown.map((s) => `${s.id}:${s.upTo}`),
        other: await otherOf(event, one, user),
        board: !!one?.board,
      };
    }
    const r = await repos.messages.deleteFor(user.id, shown, Date.now());
    redirect(303, to({ ...listOf(form), done: "deleted", newer: r.kept.length ? 1 : undefined }));
  },
};

const listStart = (form: FormData) =>
  normaliseStart(form.get("start"), MESSAGES_PER_PAGE, Number.MAX_SAFE_INTEGER);
