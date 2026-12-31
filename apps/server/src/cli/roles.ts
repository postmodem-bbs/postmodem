// SPDX-License-Identifier: AGPL-3.0-or-later
// What the worker and scheduler roles start (CONTAINERS.md §2.2), and how every role stops. Apart
// from postmodem.ts, which runs a command as soon as it is loaded, so that tests can load it.
import type { Server } from "node:http";
import type { AppContext } from "../lib/server/bootstrap.ts";
import { startMessageUpkeep } from "../lib/server/message-upkeep.ts";
import { sendDigests } from "../lib/server/notifications.ts";
import { ONLINE_WINDOW_MS } from "../lib/server/online.ts";
import { startPruningSchedule } from "../lib/server/pruning.ts";

const SHUTDOWN_GRACE_MS = 25_000;

export function startRole(ctx: AppContext, role: "worker" | "scheduler") {
  if (role === "worker") {
    ctx.worker.start();
    ctx.externalSearch?.start();
    return;
  }
  ctx.log.info("scheduler started");
  // Housekeeping only: expired rows are already refused on use.
  const purge = async () => {
    const now = Date.now();
    try {
      const sessions = await ctx.db.repos.sessions.purgeExpired(now);
      const jobs = await ctx.db.repos.jobs.purgeFinished(now - 7 * 24 * 3600_000);
      const throttle = await ctx.db.repos.throttle.purge(now - 24 * 3600_000);
      const documents = await ctx.platform.collections.applyRetention(now);
      const emailTokens = await ctx.db.repos.emailTokens.purgeExpired(now);
      const packages = await ctx.packages.housekeeping(now);
      if (sessions + jobs + throttle + documents + emailTokens + packages)
        ctx.log.info("housekeeping", { sessions, jobs, throttle, documents, emailTokens, packages });
    } catch (e) {
      ctx.log.warn("housekeeping failed", { error: (e as Error).message });
    }
  };
  setInterval(purge, 3600_000).unref();
  // Daily digests go out at each member's chosen hour; checking every ten minutes keeps them close to it.
  const digests = async () => {
    try {
      for (let sent = await sendDigests(ctx); sent > 0; sent = await sendDigests(ctx))
        ctx.log.info("digests queued", { emails: sent });
    } catch (e) {
      ctx.log.warn("digests failed", { error: (e as Error).message });
    }
  };
  void digests();
  setInterval(digests, 10 * 60_000).unref();
  startPruningSchedule(ctx);
  startMessageUpkeep(ctx);
  // Who's online (ADR 0033): guests and last pages go about 20 minutes after they were last seen,
  // and at start after a stop. The hourly purge would leave them for longer than that.
  const forgetOnline = async () => {
    try {
      await ctx.db.repos.online.forget(Date.now() - ONLINE_WINDOW_MS);
    } catch (e) {
      ctx.log.warn("could not clear who's online", { error: (e as Error).message });
    }
  };
  void forgetOnline();
  setInterval(forgetOnline, ONLINE_WINDOW_MS).unref();
}

/** Finishes what is running and saves what is in memory, then closes the database. */
export async function closeAll(ctx: AppContext, servers: Server[], signal: string): Promise<void> {
  ctx.log.info("shutting down", { signal });
  const force = setTimeout(() => {
    ctx.log.warn("grace period over, closing remaining connections");
    for (const s of servers) s.closeAllConnections();
  }, SHUTDOWN_GRACE_MS);
  force.unref();
  ctx.platform.endStreams(); // live streams would otherwise hold the server open
  await Promise.all([
    ...servers.map((s) => new Promise((r) => s.close(r))),
    ctx.worker.stop(),
    ctx.externalSearch?.stop(),
  ]);
  await ctx.platform.close();
  await ctx.online.close();
  await ctx.db.close();
}

export function onShutdown(ctx: AppContext, servers: Server[]) {
  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    await closeAll(ctx, servers, signal);
    ctx.log.info("bye");
    process.exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}
