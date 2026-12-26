// SPDX-License-Identifier: AGPL-3.0-or-later
// Forum pruning in the running board (#145): the scheduler queues what is due, the worker prunes.
// The rules are in the core (domain/pruning.ts).
import {
  type ContentHooks,
  type Logger,
  type PrunePayload,
  pruneBatch,
  type Repositories,
  type Settings,
  scheduleDuePruning,
} from "@postmodem/core";

const CHECK_MS = 10 * 60_000;

/** The part of AppContext the scheduler needs (bootstrap.ts imports this file). */
interface Board {
  db: { repos: Repositories };
  worker: { nudge(): void };
  log: Logger;
}

/** Queues the forums whose pruning is due. A failure is logged and tried again at the next check. */
export async function schedulePruning(ctx: Board, now = Date.now()): Promise<number> {
  try {
    const forums = await scheduleDuePruning(ctx.db.repos, now);
    if (forums) {
      ctx.log.info("pruning queued", { forums });
      ctx.worker.nudge();
    }
    return forums;
  } catch (e) {
    ctx.log.warn("could not schedule pruning", { error: (e as Error).message });
    return 0;
  }
}

/** For the scheduler role: now (a run missed while the board was down) and every ten minutes. */
export function startPruningSchedule(ctx: Board) {
  void schedulePruning(ctx);
  setInterval(() => void schedulePruning(ctx), CHECK_MS).unref();
}

/**
 * The "forum.prune" job. A worker process doesn't watch the settings, so it reads them first:
 * with an old copy it would delete topics that belong in a trash bin switched on since.
 */
export const pruneJob =
  (repos: Repositories, settings: Settings, contentHooks: () => ContentHooks) => async (payload: unknown) => {
    await settings.reload();
    await pruneBatch(repos, payload as PrunePayload, contentHooks());
  };
