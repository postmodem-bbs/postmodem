// SPDX-License-Identifier: AGPL-3.0-or-later
// Private messages (ADR 0035; phpBB2's privmsg.php without its folders): conversations between
// two members with one subject, each member with their own copy. Sending needs `pm.send` (members
// have it); the posting limit counts messages too (the web layer applies it). Until the other
// member opens a message, its author can change it or take it back (phpBB2's outbox).
import type { Permissions } from "./core-permissions.ts";
import type { ContentHooks, MessageDraft, Refusal } from "./hooks.ts";
import type { PageRequest, Repositories } from "./ports.ts";
import { bodyProblem, TITLE_MAX } from "./posting.ts";
import type { Conversation, Id, Millis, PrivateMessage, User } from "./types.ts";
import { cleanTitle } from "./writers.ts";

export type MessageProblem =
  | "sign-in"
  | "forbidden"
  | "recipient-unknown"
  | "self"
  | "subject-missing"
  | "subject-long"
  | "body-missing"
  | "body-long"
  | "new-member"
  /** The conversation isn't theirs, or is gone. */
  | "not-found"
  /** The board wrote it, or the other member's account was deleted. */
  | "no-reply"
  /** Too late to change it: the other member has read it. */
  | "read"
  /** A package's before-filter; `refusal` says why. */
  | "refused";

type Failure = { ok: false; problem: MessageProblem; refusal?: Refusal };
export type SendResult =
  | {
      ok: true;
      message: PrivateMessage;
      conversation: Conversation;
      recipient: User;
      /** The recipient had nothing unread in it: the one time an e-mail goes out. */
      first: boolean;
    }
  | Failure;

export interface MessageRules {
  maxLength: number;
  newMemberPosts?: number;
  now?: Millis;
  hooks?: ContentHooks;
}

/** The other member of a conversation; null: the board, or a member an import couldn't find. */
export const otherMember = (c: Conversation, viewerId: Id): Id | null =>
  c.starterId === viewerId ? c.otherId : c.starterId;

function senderProblem(sender: User | null, perms: Permissions, rules: MessageRules): MessageProblem | null {
  if (!sender) return "sign-in";
  if (sender.status !== "active" || !perms.can("pm.send", null)) return "forbidden";
  // New members can't message anyone yet: private messages are where spam goes first.
  if (rules.newMemberPosts && sender.postCount < rules.newMemberPosts && !perms.can("moderate.edit", null))
    return "new-member";
  return null;
}

const subjectProblem = (subject: string): MessageProblem | null =>
  !subject ? "subject-missing" : [...subject].length > TITLE_MAX ? "subject-long" : null;

/** The packages' say, and the result checked again: a filter may have changed the text. */
async function filtered(
  sender: User,
  recipient: User,
  conversation: Conversation | null,
  draft: MessageDraft,
  rules: MessageRules,
): Promise<{ draft: MessageDraft } | Failure> {
  const checked = (d: MessageDraft): Failure | null => {
    const problem =
      (conversation ? null : subjectProblem(d.subject)) ??
      (bodyProblem(d.source, rules.maxLength) as MessageProblem | null);
    return problem && { ok: false, problem };
  };
  const wrong = checked(draft);
  if (wrong || !rules.hooks?.beforeMessage) return wrong ?? { draft };
  const r = await rules.hooks.beforeMessage({ sender, recipient, conversation, draft });
  if ("veto" in r) return { ok: false, problem: "refused", refusal: r.veto };
  const changed = { subject: cleanTitle(r.draft.subject), source: r.draft.source };
  return checked(changed) ?? { draft: changed };
}

/**
 * Locks both accounts, in id order, and says whether the message may still go: an account
 * deleted in the meantime must not be left with a new copy.
 */
async function bothStillHere(r: Repositories, sender: Id, recipient: Id, may: (recipient: User) => boolean) {
  const people = new Map<Id, User | undefined>();
  for (const id of [sender, recipient].sort((x, y) => x - y))
    people.set(id, await r.users.get(id, { forUpdate: true }));
  if (people.get(sender)?.status !== "active") return "forbidden" as const;
  const to = people.get(recipient);
  return to && may(to) ? null : ("gone" as const);
}

/** Starts a conversation. It never joins one by its subject: the reply form does that. */
export async function sendMessage(
  repos: Repositories,
  perms: Permissions,
  sender: User | null,
  input: { to: string; subject: string; source: string },
  rules: MessageRules,
): Promise<SendResult> {
  const problem = senderProblem(sender, perms, rules);
  if (problem) return { ok: false, problem };
  const recipient = await repos.users.byUsername(input.to.trim());
  const reachable = (u: User) => u.status === "active" && u.origin === "local";
  if (!recipient || !reachable(recipient)) return { ok: false, problem: "recipient-unknown" };
  if (recipient.id === sender!.id) return { ok: false, problem: "self" };
  const draft = { subject: cleanTitle(input.subject), source: input.source };
  const f = await filtered(sender!, recipient, null, draft, rules);
  if (!("draft" in f)) return f;
  return repos.transaction(async (r): Promise<SendResult> => {
    const gone = await bothStillHere(r, sender!.id, recipient.id, reachable);
    if (gone) return { ok: false, problem: gone === "gone" ? "recipient-unknown" : gone };
    const started = await r.messages.start({
      starterId: sender!.id,
      otherId: recipient.id,
      subject: f.draft.subject,
      source: f.draft.source,
      createdAt: rules.now ?? Date.now(),
    });
    return { ok: true, ...started, recipient, first: true };
  });
}

/**
 * Answers in a conversation the member still has. A banned member can be answered, as nothing
 * changes for the other one; the board and a deleted member can't.
 */
export async function replyMessage(
  repos: Repositories,
  perms: Permissions,
  sender: User | null,
  input: { conversationId: Id; source: string },
  rules: MessageRules,
): Promise<SendResult> {
  const problem = senderProblem(sender, perms, rules);
  if (problem) return { ok: false, problem };
  const conversation = await repos.messages.conversation(input.conversationId, sender!.id);
  if (!conversation) return { ok: false, problem: "not-found" };
  const other = otherMember(conversation, sender!.id);
  const recipient = other === null || other === sender!.id ? undefined : await repos.users.get(other);
  const answerable = (u: User) => u.status !== "deleted";
  if (conversation.board || !recipient || !answerable(recipient)) return { ok: false, problem: "no-reply" };
  const draft = { subject: conversation.subject, source: input.source };
  const f = await filtered(sender!, recipient, conversation, draft, rules);
  if (!("draft" in f)) return f;
  return repos.transaction(async (r): Promise<SendResult> => {
    const gone = await bothStillHere(r, sender!.id, recipient.id, answerable);
    if (gone) return { ok: false, problem: gone === "gone" ? "no-reply" : gone };
    // Deleted or withdrawn on another tab in the meantime: there is nothing to answer in.
    const locked = await r.messages.conversation(conversation.id, sender!.id, { lock: true });
    if (!locked) return { ok: false, problem: "not-found" };
    const sent = await r.messages.reply({
      conversationId: locked.id,
      senderId: sender!.id,
      recipientId: recipient.id,
      source: f.draft.source,
      createdAt: rules.now ?? Date.now(),
    });
    return { ok: true, ...sent, conversation: locked, recipient };
  });
}

/** Changes a message nobody has read yet. No e-mail and no new time: it is the same message. */
export async function editMessage(
  repos: Repositories,
  perms: Permissions,
  author: User,
  input: { id: Id; subject?: string; source: string },
  rules: Pick<MessageRules, "maxLength" | "now">,
): Promise<{ ok: true; message: PrivateMessage } | Failure> {
  if (!perms.can("pm.send", null)) return { ok: false, problem: "forbidden" };
  const before = await repos.messages.get(input.id, author.id);
  if (!before || before.senderId !== author.id) return { ok: false, problem: "not-found" };
  if (before.readAt !== null) return { ok: false, problem: "read" };
  const subject = input.subject === undefined ? undefined : cleanTitle(input.subject);
  const problem =
    (subject === undefined ? null : subjectProblem(subject)) ??
    (bodyProblem(input.source, rules.maxLength) as MessageProblem | null);
  if (problem) return { ok: false, problem };
  const changed = await repos.messages.edit(input.id, author.id, {
    source: input.source,
    subject,
    editedAt: rules.now ?? Date.now(),
  });
  const message = await repos.messages.get(input.id, author.id);
  // Withdrawn on another tab, or read between the page and the click.
  if (!message) return { ok: false, problem: "not-found" };
  return changed ? { ok: true, message } : { ok: false, problem: "read" };
}

/** Takes an unread message back, for both. */
export async function withdrawMessage(
  repos: Repositories,
  author: User,
  id: Id,
): Promise<{ ok: true; conversationId: Id | null } | Failure> {
  const before = await repos.messages.get(id, author.id);
  if (!before || before.senderId !== author.id) return { ok: false, problem: "not-found" };
  const done = await repos.messages.withdraw(id, author.id);
  if (!done) return { ok: false, problem: (await repos.messages.get(id, author.id)) ? "read" : "not-found" };
  return { ok: true, conversationId: done === "gone" ? null : before.conversationId };
}

/** Opens a page of a conversation the viewer has: at a message, or from `start`. */
export async function openConversation(
  repos: Repositories,
  viewer: User,
  at: { messageId: Id } | { conversationId: Id; page: number },
  perPage: number,
  now: Millis = Date.now(),
) {
  let page: PageRequest;
  let conversationId: Id;
  if ("messageId" in at) {
    let m = await repos.messages.get(at.messageId, viewer.id);
    // Written by the previous release a moment ago, and its e-mail was quicker than the job.
    if (m && m.conversationId === null) {
      while ((await repos.messages.group(100)).messages) {}
      m = await repos.messages.get(at.messageId, viewer.id);
    }
    if (!m || m.conversationId === null) return null;
    conversationId = m.conversationId;
    page = { page: Math.floor((await repos.messages.position(m, viewer.id)) / perPage) + 1, perPage };
  } else {
    conversationId = at.conversationId;
    page = { page: at.page, perPage };
  }
  if (!(await repos.messages.conversation(conversationId, viewer.id))) return null;
  const messages = await repos.messages.open(conversationId, viewer.id, page, now);
  // Read after the messages: withdrawn or renamed in between, it is as they are.
  const conversation = await repos.messages.conversation(conversationId, viewer.id);
  return conversation ? { conversation, messages } : null;
}

/** A message from the board itself (e.g. "your report was closed"); skips limits and checks. */
export function systemMessage(
  repos: Repositories,
  input: { recipientId: Id; subject: string; source: string },
): Promise<{ conversation: Conversation; message: PrivateMessage } | null> {
  return repos.transaction(async (r) => {
    const to = await r.users.get(input.recipientId, { forUpdate: true });
    if (to?.status !== "active") return null;
    return r.messages.start({
      starterId: null,
      otherId: to.id,
      board: true,
      subject: cleanTitle(input.subject).slice(0, TITLE_MAX),
      source: input.source,
      createdAt: Date.now(),
    });
  });
}
