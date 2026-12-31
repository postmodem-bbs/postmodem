// SPDX-License-Identifier: AGPL-3.0-or-later
// The start-up job of ADR 0035: during a rolling update, replicas of the previous release write
// private messages without a conversation and delete copies without telling the member's list.
// This brings both in line, right after the start and a few more times, by when the old replicas
// are gone. Several replicas may run it at once: the repository locks each pair it works on.
import type { AppContext } from "./bootstrap.ts";

const MINUTE = 60_000;
const RUNS_AT = [0, 2 * MINUTE, 10 * MINUTE, 60 * MINUTE];

export async function tidyMessages(ctx: Pick<AppContext, "db" | "log">, now = Date.now()) {
  const { messages } = ctx.db.repos;
  const done = { messages: 0, conversations: 0, repaired: 0 };
  try {
    for (;;) {
      const batch = await messages.group(100);
      if (!batch.messages) break;
      done.messages += batch.messages;
      done.conversations += batch.conversations;
    }
    done.repaired = await messages.repair(now);
    if (done.messages + done.repaired) ctx.log.info("private messages brought in line", done);
  } catch (e) {
    ctx.log.warn("could not bring private messages in line", { error: (e as Error).message });
  }
  return done;
}

export function startMessageUpkeep(ctx: AppContext) {
  for (const after of RUNS_AT) setTimeout(() => void tidyMessages(ctx), after).unref();
}
