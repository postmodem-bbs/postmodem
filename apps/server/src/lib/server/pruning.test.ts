// SPDX-License-Identifier: AGPL-3.0-or-later
// Pruning through the running board's parts (#145): the scheduler's check, the job queue and the
// trash bin, across processes that don't share memory.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  BATCH_TOPICS,
  enabledPackagesSetting,
  type Id,
  pruneCutoff,
  requestPrune,
  savePruning,
} from "@postmodem/core";
import { TRASHED, trashDestination } from "@postmodem/modules";
import { afterEach, beforeEach, expect, it } from "vitest";
import { type AppContext, createContext } from "./bootstrap.ts";
import { schedulePruning } from "./pruning.ts";

const DAY = 86_400_000;
const saved = { ...process.env };
let open: AppContext[] = [];
let forumId: Id;
let trashId: Id;
let adminId: Id;

/** Another process of the same board. */
async function start(): Promise<AppContext> {
  const ctx = await createContext({ migrate: true });
  open.push(ctx);
  return ctx;
}
async function topics(ctx: AppContext, count: number) {
  const { repos } = ctx.db;
  const createdAt = Date.now() - 100 * DAY;
  return repos.transaction(async (r) => {
    const ids: Id[] = [];
    for (let i = 0; i < count; i++) {
      const t = await r.topics.create({ nodeId: forumId, title: `T${i}`, authorId: adminId, createdAt });
      await r.posts.create({
        topicId: t.id,
        authorId: adminId,
        source: "x",
        format: "bbcode-phpbb2",
        createdAt,
      });
      await r.topics.recount(t.id);
      ids.push(t.id);
    }
    await r.nodes.recount(forumId);
    return ids;
  });
}
/** A list made in the same millisecond as the topics leaves them out. */
const later = () => new Promise((done) => setTimeout(done, 5));
const states = async (ctx: AppContext, ids: Id[]) => [
  ...new Set([...(await ctx.db.repos.topics.getMany(ids)).values()].map((t) => t.visibility)),
];
const ask = async (ctx: AppContext, count: number, destination: Id | null = null) => {
  await later();
  return requestPrune(ctx.db.repos, {
    nodeId: forumId,
    days: 30,
    before: pruneCutoff(30, Date.now()),
    topics: count,
    destination,
    actorId: adminId,
  });
};
async function untilIdle(ctx: AppContext) {
  let runs = 0;
  while (await ctx.worker.runOnce()) expect(++runs).toBeLessThan(20);
  return runs;
}

beforeEach(async () => {
  process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-prune-"));
  process.env.POSTMODEM_LOG_LEVEL = "error";
  const { repos } = (await start()).db;
  forumId = (await repos.nodes.create({ parentId: null, kind: "forum", title: "Forum" })).id;
  trashId = (await repos.nodes.create({ parentId: null, kind: "forum", title: "Trash" })).id;
  adminId = (await repos.users.create({ username: "admin", email: null })).id;
});
afterEach(async () => {
  for (const ctx of open) await ctx.db.close();
  open = [];
  process.env = { ...saved };
});

it("a run by hand goes through the worker until nothing is left", async () => {
  const [ctx] = open as [AppContext];
  const ids = await topics(ctx, 2 * BATCH_TOPICS + 1);
  expect(await ask(ctx, ids.length)).toBeNull();
  expect(await states(ctx, ids)).toEqual(["core:public"]);
  expect(await untilIdle(ctx)).toBe(3);
  expect(await states(ctx, ids)).toEqual(["core:deleted"]);
});

it("another process finishes a run that was interrupted", async () => {
  const [ctx] = open as [AppContext];
  const ids = await topics(ctx, BATCH_TOPICS + 5);
  await ask(ctx, ids.length);
  await ctx.worker.runOnce();
  expect((await states(ctx, ids)).toSorted()).toEqual(["core:deleted", "core:public"]);
  await untilIdle(await start());
  expect(await states(ctx, ids)).toEqual(["core:deleted"]);
});

it("uses a trash bin that was switched on after the worker started", async () => {
  const [web] = open as [AppContext];
  const worker = await start();
  expect(worker.packages.isEnabled("trash-bin")).toBe(false);
  const ids = await topics(web, 3);
  await web.settings.set(enabledPackagesSetting, ["trash-bin"]);
  await web.db.repos.fields.save("forum", forumId, trashDestination.key, trashId);
  await ask(web, ids.length, trashId);
  await untilIdle(worker);
  expect(await states(web, ids)).toEqual([TRASHED]);
  expect((await web.db.repos.audit.recent(1))[0]).toMatchObject({
    action: "moderation.pruned",
    details: { trashed: 3, deleted: 0, to: [trashId] },
  });
});

it("deletes nothing when the trash bin it was confirmed with is switched off before the run", async () => {
  const [web] = open as [AppContext];
  const worker = await start();
  const ids = await topics(web, 3);
  await web.settings.set(enabledPackagesSetting, ["trash-bin"]);
  await web.db.repos.fields.save("forum", forumId, trashDestination.key, trashId);
  await ask(web, ids.length, trashId);
  await web.settings.set(enabledPackagesSetting, []);
  expect(await untilIdle(worker)).toBe(1);
  expect(await states(web, ids)).toEqual(["core:public"]);
  expect((await web.db.repos.audit.recent(1))[0]).toMatchObject({
    actorId: adminId,
    action: "moderation.prune-stopped",
    details: { confirmed: trashId, found: null },
  });
});

it("the scheduler queues a due forum once and logs a failure instead of stopping", async () => {
  const [ctx] = open as [AppContext];
  const other = await start();
  const ids = await topics(ctx, 2);
  const rule = { nodeId: forumId, days: 30, everyDays: 7, actorId: adminId };
  expect(await schedulePruning(ctx)).toBe(0);
  await savePruning(ctx.db.repos, { ...rule, enabled: true });
  expect(await schedulePruning(ctx)).toBe(0);
  const due = Date.now() + 8 * DAY;
  // One after the other: at once, two SQLite connections in one process can block each other until
  // the busy timeout. Schedulers at the same moment are tested in packages/db, on Postgres too.
  expect(await schedulePruning(ctx, due)).toBe(1);
  expect(await schedulePruning(other, due)).toBe(0);
  expect(await untilIdle(ctx)).toBe(1);
  expect(await states(ctx, ids)).toEqual(["core:deleted"]);
  expect((await ctx.db.repos.audit.recent(1))[0]).toMatchObject({
    actorId: null,
    details: { scheduled: true },
  });

  const broken = { ...ctx, db: { ...ctx.db, repos: { ...ctx.db.repos, pruning: null } } };
  expect(await schedulePruning(broken as unknown as AppContext, due)).toBe(0);
});
