// SPDX-License-Identifier: AGPL-3.0-or-later
// Polls (#137): phpBB2's single-choice topic polls, created and changed with the topic's first
// post (posting.ts), voted on from the topic page. Everything Przemo added (multiple choice,
// changing a vote, the poster hiding results, members adding options) is polls-plus (#54).
//
// phpBB2 behaviour kept on purpose:
// - One vote per member; guests don't vote. Who chose which option isn't stored.
// - Results can be seen at any time; voting needs the poll to be running and the topic open.
// - The author changes or deletes the poll until the first vote; moderators at any time.
// - The length is counted in days from the poll's start; 0 runs it for ever.
// Postmodem's own: moderators can end a poll now, and changes a moderator makes to a poll that
// has votes go into the admin audit log, as other moderation does.

import type { Permissions } from "./core-permissions.ts";
import type { Repositories } from "./ports.ts";
import type { Id, Millis, Node, Poll, Topic, User } from "./types.ts";
import { cleanTitle, poster, readableTopic } from "./writers.ts";

/** phpBB2's vote_text and vote_option_text were varchar(255). */
export const POLL_TEXT_MAX = 255;
/** phpBB2 set no limit; ten years is plenty, and keeps the end date a sane number. */
export const POLL_DAYS_MAX = 3650;
const DAY = 86_400_000;

export type PollProblem =
  | "poll-question-missing"
  | "poll-question-long"
  | "poll-options-few"
  | "poll-options-many"
  | "poll-option-long"
  | "poll-days"
  /** The author may no longer change the poll: someone has voted. */
  | "poll-locked";

/** A poll as the posting form sends it. Options carrying a `position` are existing ones. */
export interface PollDraft {
  question: string;
  options: { position?: number; text: string }[];
  /** Length in days from the poll's start; 0: no end. */
  days: number;
  /** Editing: the length field wasn't touched, so the stored end stays (it may be "ended now"). */
  keepEnd?: boolean;
}

/** What an edit of the first post does to its topic's poll. */
export type PollChange = { draft: PollDraft } | { remove: true };

export interface CleanPoll {
  question: string;
  options: { position?: number; text: string }[];
  days: number;
  keepEnd: boolean;
}

/**
 * Checks a draft against phpBB2's rules. `null`: the draft is empty (no question, no options),
 * which on a new topic means "no poll", as in phpBB2.
 */
export function cleanPoll(
  draft: PollDraft,
  maxOptions: number,
): { ok: true; poll: CleanPoll | null } | { ok: false; problem: PollProblem } {
  const question = cleanTitle(draft.question);
  const seen = new Set<number>();
  const options = draft.options.flatMap((o) => {
    const text = cleanTitle(o.text);
    if (!text) return [];
    // A position appears once; a repeated one is a new option (the form was tampered with).
    if (o.position === undefined || seen.has(o.position)) return [{ text }];
    seen.add(o.position);
    return [{ position: o.position, text }];
  });
  if (!question && !options.length) return { ok: true, poll: null };
  const fail = (problem: PollProblem) => ({ ok: false as const, problem });
  if (!question) return fail("poll-question-missing");
  if ([...question].length > POLL_TEXT_MAX) return fail("poll-question-long");
  if (options.length < 2) return fail("poll-options-few");
  if (options.length > maxOptions) return fail("poll-options-many");
  if (options.some((o) => [...o.text].length > POLL_TEXT_MAX)) return fail("poll-option-long");
  if (!Number.isInteger(draft.days) || draft.days < 0 || draft.days > POLL_DAYS_MAX) return fail("poll-days");
  return { ok: true, poll: { question, options, days: draft.days, keepEnd: !!draft.keepEnd } };
}

export const pollEndsAt = (startsAt: Millis, days: number): Millis | null =>
  days ? startsAt + days * DAY : null;

/** The length field's value for a stored poll: whole days from its start, at least one if it ends. */
export const pollDays = (poll: Pick<Poll, "startsAt" | "endsAt">): number =>
  poll.endsAt === null
    ? 0
    : Math.min(POLL_DAYS_MAX, Math.max(1, Math.round((poll.endsAt - poll.startsAt) / DAY)));

export const pollEnded = (poll: Pick<Poll, "endsAt">, now: Millis) =>
  poll.endsAt !== null && poll.endsAt <= now;

/** Someone has voted: counted votes, or voters (an import may carry either without the other). */
export const pollHasVotes = (poll: Pick<Poll, "options" | "voterCount">) =>
  poll.voterCount > 0 || poll.options.some((o) => o.votes > 0);

const moderates = (perms: Permissions, node: Node) => perms.can("moderate.edit", node);

/**
 * What the viewer may do with a poll, by the rules the commands enforce: for showing forms and
 * buttons. The commands check everything again.
 */
export const mayPoll = {
  create: (perms: Permissions, node: Node) => perms.can("poll.create", node),
  /** The ballot: whether a member may vote here, before asking whether they already have. */
  vote: (perms: Permissions, node: Node, topic: Topic, poll: Pick<Poll, "endsAt">, now: Millis) =>
    perms.viewer.userId !== null &&
    perms.can("poll.vote", node) &&
    !node.locked &&
    !topic.locked &&
    !pollEnded(poll, now),
  /** Change or delete the poll, for someone who may edit the topic's first post. */
  change: (perms: Permissions, node: Node, poll: Pick<Poll, "options" | "voterCount">, author: boolean) =>
    moderates(perms, node) || (author && perms.can("poll.create", node) && !pollHasVotes(poll)),
  end: (perms: Permissions, node: Node, poll: Pick<Poll, "endsAt">, now: Millis) =>
    moderates(perms, node) && !pollEnded(poll, now),
};

/**
 * Applies a checked change to a topic's poll, inside the first post's edit transaction. The
 * caller has checked `mayPoll.change` (or `mayPoll.create` for a new poll).
 */
export async function savePoll(
  r: Repositories,
  input: {
    topic: Topic;
    poll: Poll | undefined;
    change: { poll: CleanPoll } | { remove: true };
    actor: User;
    now: Millis;
  },
): Promise<void> {
  const { topic, poll, change, actor, now } = input;
  const audit = async (action: string, details: Record<string, unknown>) => {
    // A poll others have voted in is no longer only its author's business (#137).
    if (poll && pollHasVotes(poll))
      await r.audit.append({
        actorId: actor.id,
        action: `moderation.${action}`,
        targetType: "topic",
        targetId: String(topic.id),
        details,
      });
  };
  if ("remove" in change) {
    if (!poll) return;
    await r.polls.remove(poll.id);
    await audit("poll-deleted", { question: poll.question, votes: totalVotes(poll) });
    return;
  }
  const clean = change.poll;
  if (!poll) {
    await r.polls.create({
      topicId: topic.id,
      question: clean.question,
      startsAt: now,
      endsAt: pollEndsAt(now, clean.days),
      hideResults: false,
      options: clean.options.map((o, i) => ({ position: i + 1, text: o.text, votes: 0 })),
    });
    return;
  }
  // Positions that aren't this poll's are new options, not someone else's.
  const known = new Set(poll.options.map((o) => o.position));
  const options = clean.options.map((o) =>
    o.position !== undefined && known.has(o.position) ? o : { text: o.text },
  );
  const endsAt = clean.keepEnd ? poll.endsAt : pollEndsAt(poll.startsAt, clean.days);
  await r.polls.update(poll.id, { question: clean.question, endsAt, options });
  const kept = new Set(options.flatMap((o) => (o.position !== undefined ? [o.position] : [])));
  await audit("poll-edited", {
    question: clean.question,
    ...(clean.question !== poll.question ? { was: poll.question } : {}),
    removed: poll.options.filter((o) => !kept.has(o.position)).map((o) => ({ text: o.text, votes: o.votes })),
    ...(endsAt !== poll.endsAt ? { endsAt } : {}),
  });
}

const totalVotes = (poll: Pick<Poll, "options">) => poll.options.reduce((s, o) => s + o.votes, 0);

export type VoteProblem =
  | "sign-in"
  | "not-found"
  | "forbidden"
  | "locked"
  | "ended"
  | "already-voted"
  | "no-option";

export type VoteResult = { ok: true; topic: Topic; poll: Poll } | { ok: false; problem: VoteProblem };

/**
 * One member's vote. Shaped for the `poll.vote` before-filter (EXTENSION-POINTS §3.1) that
 * polls-plus adds: the checks, then the draft (`position`), then one write.
 */
export async function votePoll(
  repos: Repositories,
  perms: Permissions,
  user: User | null,
  input: { topicId: Id; position: number | null },
  options: { now?: Millis } = {},
): Promise<VoteResult> {
  const fail = (problem: VoteProblem): VoteResult => ({ ok: false, problem });
  const who = poster(user);
  if (who) return fail(who);
  const found = await readableTopic(repos, perms, input.topicId);
  if (!found) return fail("not-found");
  const { topic, node } = found;
  const poll = await repos.polls.forTopic(topic.id);
  if (!poll) return fail("not-found");
  if (!perms.can("poll.vote", node)) return fail("forbidden");
  // phpBB2: a locked topic shows the results, even to moderators.
  if (node.locked || topic.locked) return fail("locked");
  const now = options.now ?? Date.now();
  if (pollEnded(poll, now)) return fail("ended");
  const draft = { position: input.position };
  if (draft.position === null || !poll.options.some((o) => o.position === draft.position))
    return fail("no-option");
  if (!(await repos.polls.castVote(poll.id, user!.id, draft.position)))
    // The option was there a moment ago, so the voter row refused it.
    return fail((await repos.polls.hasVoted(poll.id, user!.id)) ? "already-voted" : "no-option");
  return { ok: true, topic, poll: (await repos.polls.forTopic(topic.id))! };
}

export type EndPollResult =
  | { ok: true; topic: Topic; poll: Poll }
  | { ok: false; problem: "sign-in" | "not-found" | "forbidden" | "ended" };

/** A moderator ends a running poll now; audited. */
export async function endPoll(
  repos: Repositories,
  perms: Permissions,
  user: User | null,
  topicId: Id,
  options: { now?: Millis } = {},
): Promise<EndPollResult> {
  const who = poster(user);
  if (who) return { ok: false, problem: who };
  const found = await readableTopic(repos, perms, topicId);
  const poll = found ? await repos.polls.forTopic(found.topic.id) : undefined;
  if (!found || !poll) return { ok: false, problem: "not-found" };
  if (!moderates(perms, found.node)) return { ok: false, problem: "forbidden" };
  const now = options.now ?? Date.now();
  if (pollEnded(poll, now)) return { ok: false, problem: "ended" };
  return repos.transaction(async (r) => {
    await r.polls.setEnd(poll.id, now);
    await r.audit.append({
      actorId: user!.id,
      action: "moderation.poll-ended",
      targetType: "topic",
      targetId: String(found.topic.id),
      details: { question: poll.question, endsAt: poll.endsAt },
    });
    return { ok: true as const, topic: found.topic, poll: (await r.polls.forTopic(found.topic.id))! };
  });
}
