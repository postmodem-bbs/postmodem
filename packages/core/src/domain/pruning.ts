// SPDX-License-Identifier: AGPL-3.0-or-later
// Forum pruning (#145), as phpBB2 had it: topics nobody has replied to for N days go, by hand or
// on a schedule. Stickies, announcements, polls and "moved" shadows stay. A topic goes exactly as
// when a moderator deletes it (removeTopics): hidden, or to the trash bin, never erased.
//
//   by hand: preview ──► requestPrune ──┐
//   on a schedule: scheduleDuePruning ──┴─► job "forum.prune" ──► pruneBatch, again until none
//
// The cut-off is fixed when the run is asked for, so what the preview listed is the most that can
// go. A run works in small transactions: a job's lease is two minutes and isn't renewed, and
// SQLite serves pages from the same thread.
import type { ContentHooks } from "./hooks.ts";
import { removeTopics } from "./moderation.ts";
import type { Page, PruningRule, Repositories } from "./ports.ts";
import type { Id, Millis, Topic } from "./types.ts";

export const PRUNE_JOB = "forum.prune";
export const PRUNE_DAYS_MAX = 36_500;
/** One batch: at most this many topics, and no more once they hold this many posts. */
export const BATCH_TOPICS = 50;
export const BATCH_POSTS = 1_000;
/** How long a preview can be confirmed. */
export const PREVIEW_MS = 24 * 3600_000;

const DAY = 86_400_000;

export interface PrunePayload {
  nodeId: Id;
  days: number;
  /** Topics last active before this go. */
  before: Millis;
  /** The admin who asked; null: the schedule. */
  actorId: Id | null;
  scheduled: boolean;
}

export type PruningProblem = "not-found" | "days" | "expired";

export const validPruneDays = (days: number) =>
  Number.isSafeInteger(days) && days >= 1 && days <= PRUNE_DAYS_MAX;

export const pruneCutoff = (days: number, now: Millis): Millis => now - days * DAY;

/** Whether `before` is a cut-off for `days` that was issued within the last PREVIEW_MS. */
export function freshCutoff(before: number, days: number, now: Millis): boolean {
  const latest = pruneCutoff(days, now);
  return Number.isSafeInteger(before) && before <= latest && before >= latest - PREVIEW_MS;
}

class Rollback extends Error {}

/** What would go and where to: `destination` is a forum's id, or null when topics are deleted. */
export async function previewPrune(
  repos: Repositories,
  input: { nodeId: Id; before: Millis; page: { page: number; perPage: number } },
  hooks?: ContentHooks,
): Promise<Page<Topic> & { posts: number; destination: Id | null }> {
  const found = await repos.topics.prunable(input.nodeId, input.before, input.page);
  let destination: Id | null = null;
  const topic = found.items[0];
  const node = topic && (await repos.nodes.get(topic.nodeId));
  if (topic && node && hooks?.beforeDelete) {
    // A hook may write; a preview never does. Asked in a transaction that is always undone.
    try {
      await repos.transaction(async (r) => {
        destination = (await hooks.beforeDelete!({ topic, node, actor: null }, r))?.nodeId ?? null;
        throw new Rollback();
      });
    } catch (e) {
      if (!(e instanceof Rollback)) throw e;
    }
  }
  return { ...found, destination };
}

/** Queues a run by hand. `topics` is how many the admin was shown, for the audit log. */
export async function requestPrune(
  repos: Repositories,
  input: { nodeId: Id; days: number; before: Millis; topics: number; actorId: Id },
  now: Millis = Date.now(),
): Promise<PruningProblem | null> {
  const { nodeId, days, before, topics, actorId } = input;
  if (!validPruneDays(days)) return "days";
  if (!freshCutoff(before, days, now)) return "expired";
  return repos.transaction(async (r) => {
    if ((await r.nodes.get(nodeId))?.kind !== "forum") return "not-found";
    const payload: PrunePayload = { nodeId, days, before, actorId, scheduled: false };
    await r.jobs.enqueue(PRUNE_JOB, payload);
    await r.audit.append({
      actorId,
      action: "node.prune-requested",
      targetType: "node",
      targetId: String(nodeId),
      details: { days, before, topics },
    });
    return null;
  });
}

/**
 * Saves a forum's schedule. Switched on, its first run is a full period away, so there is time to
 * look at the preview. Saving again never postpones a run.
 */
export async function savePruning(
  repos: Repositories,
  input: { nodeId: Id; enabled: boolean; days: number; everyDays: number; actorId: Id },
  now: Millis = Date.now(),
): Promise<PruningProblem | null> {
  const { nodeId, enabled, days, everyDays, actorId } = input;
  if (!validPruneDays(days) || !validPruneDays(everyDays)) return "days";
  return repos.transaction(async (r) => {
    if ((await r.nodes.get(nodeId))?.kind !== "forum") return "not-found";
    const old = await r.pruning.get(nodeId, { forUpdate: true });
    const first = now + everyDays * DAY;
    const rule: PruningRule = {
      nodeId,
      enabled,
      days,
      everyDays,
      nextRunAt: enabled ? Math.min(old?.nextRunAt ?? first, first) : null,
    };
    await r.pruning.save(rule);
    await r.audit.append({
      actorId,
      action: "node.pruning",
      targetType: "node",
      targetId: String(nodeId),
      details: { enabled, days, everyDays },
    });
    return null;
  });
}

/**
 * Queues a run for every forum whose time has come; returns how many. Safe with several
 * schedulers: the one that moves the date on queues the run, in the same transaction. A board that
 * was down for several periods gets one run, not one for each.
 */
export async function scheduleDuePruning(repos: Repositories, now: Millis = Date.now()): Promise<number> {
  let queued = 0;
  for (const rule of await repos.pruning.due(now)) {
    const { nodeId, days, everyDays, nextRunAt } = rule;
    if (nextRunAt === null) continue;
    const ours = await repos.transaction(async (r) => {
      if (!(await r.pruning.advance(nodeId, nextRunAt, now + everyDays * DAY))) return false;
      const payload: PrunePayload = {
        nodeId,
        days,
        before: pruneCutoff(days, now),
        actorId: null,
        scheduled: true,
      };
      await r.jobs.enqueue(PRUNE_JOB, payload);
      return true;
    });
    if (ours) queued++;
  }
  return queued;
}

/**
 * One batch of a run, in one transaction with its audit entry and the job for the next batch: a
 * crash leaves whole batches done or not done. Run twice, it finds only what is left. Returns how
 * many topics went.
 */
export async function pruneBatch(
  repos: Repositories,
  payload: PrunePayload,
  hooks?: ContentHooks,
): Promise<number> {
  const { nodeId, days, before, actorId, scheduled } = payload;
  return repos.transaction(async (r) => {
    const node = await r.nodes.get(nodeId);
    if (node?.kind !== "forum") return 0;
    if (scheduled) {
      // Switched off or changed since: an admin's change stops a run between batches.
      const rule = await r.pruning.get(nodeId);
      if (!rule?.enabled || rule.days !== days) return 0;
    }
    const topics: Topic[] = [];
    let posts = 0;
    for (const topic of await r.topics.takePrunable(nodeId, before, BATCH_TOPICS)) {
      if (topics.length && posts + topic.replyCount + 1 > BATCH_POSTS) break;
      topics.push(topic);
      posts += topic.replyCount + 1;
    }
    if (topics.length) {
      const actor = actorId === null ? null : ((await r.users.get(actorId)) ?? null);
      const gone = await removeTopics(r, { node, topics, actor, hooks });
      await r.audit.append({
        actorId,
        action: "moderation.pruned",
        targetType: "node",
        targetId: String(nodeId),
        details: {
          scheduled,
          days,
          before,
          topics: topics.length,
          posts: gone.posts,
          trashed: gone.trashed,
          deleted: gone.deleted,
          to: gone.destinations,
          topicIds: topics.map((t) => t.id),
        },
      });
    }
    // Asked again rather than told from the batch's size: on Postgres a topic that got a reply
    // while we waited for it drops out, and a short batch doesn't mean the last one.
    const left = await r.topics.prunable(nodeId, before, { page: 1, perPage: 1 });
    if (left.total) await r.jobs.enqueue(PRUNE_JOB, payload);
    return topics.length;
  });
}
