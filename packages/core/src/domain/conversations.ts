// SPDX-License-Identifier: AGPL-3.0-or-later
// Which conversation an existing message belongs to (ADR 0035, "Import" and "Migration"):
// phpBB2 and the previous release kept single messages. Within a pair of members, oldest first,
// a subject with "Re:" joins the latest conversation with the same subject; anything else starts
// its own. phpBB2 wrote a second row when a message was read (the sent copy), with the same
// sender, recipient, time and subject: it goes where the first one went. No guessing from quotes
// or dates. Migration 0030 has a copy of this rule, as it was when it shipped.
import type { Id, Millis } from "./types.ts";

const REPLY = /^(re:\s*)+/i;

export const isReplySubject = (subject: string) => /^re:/i.test(subject.trim());
/** What makes two subjects the same: without "Re:", in any case. */
export const subjectKey = (subject: string) => subject.trim().replace(REPLY, "").trim().toLowerCase();

/** "Re: subject", once. */
export const replySubject = (subject: string, max: number) =>
  [...(isReplySubject(subject) ? subject : `Re: ${subject}`)].slice(0, max).join("");

export interface MessageHeading {
  id: Id;
  senderId: Id | null;
  recipientId: Id;
  subject: string;
  createdAt: Millis;
}

/** The same message, whichever copy of it. */
export const copyKey = (m: Omit<MessageHeading, "id">) =>
  JSON.stringify([m.senderId, m.recipientId, m.createdAt, m.subject]);

export interface GroupingPlan {
  /** New conversations, oldest first, each with the messages in it. */
  started: { starterId: Id | null; otherId: Id; subject: string; messages: Id[] }[];
  /** Messages for conversations that exist already. */
  joined: Map<Id, Id[]>;
  /** Replies that found no conversation (they started one). */
  unmatched: number;
}

/**
 * Plans the messages of one pair. `existing`: the pair's conversations, oldest first, and
 * `copies`: the conversation of messages that have one, by `copyKey`. A message whose sender is
 * unknown joins nothing but its own copy: there is no saying who the pair is.
 */
export function planConversations(
  messages: MessageHeading[],
  existing: { id: Id; subject: string }[] = [],
  copies: ReadonlyMap<string, Id> = new Map(),
): GroupingPlan {
  type Target = { id: Id } | { started: GroupingPlan["started"][number] };
  const plan: GroupingPlan = { started: [], joined: new Map(), unmatched: 0 };
  const bySubject = new Map<string, Target>(existing.map((c) => [subjectKey(c.subject), { id: c.id }]));
  const byCopy = new Map<string, Target>([...copies].map(([key, id]) => [key, { id }]));
  const ordered = [...messages].sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
  for (const m of ordered) {
    const copy = copyKey(m);
    const reply = isReplySubject(m.subject);
    let target =
      byCopy.get(copy) ?? (reply && m.senderId !== null ? bySubject.get(subjectKey(m.subject)) : undefined);
    if (!target) {
      if (reply) plan.unmatched++;
      const started = { starterId: m.senderId, otherId: m.recipientId, subject: m.subject, messages: [] };
      plan.started.push(started);
      target = { started };
      if (m.senderId !== null) bySubject.set(subjectKey(m.subject), target);
    }
    byCopy.set(copy, target);
    if ("started" in target) target.started.messages.push(m.id);
    else {
      const joined = plan.joined.get(target.id);
      if (joined) joined.push(m.id);
      else plan.joined.set(target.id, [m.id]);
    }
  }
  return plan;
}
