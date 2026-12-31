// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/forums/prune?forum=N (#145): what pruning a forum would take, a run by hand, and the
// forum's schedule. The page only lists and queues; the worker prunes (core domain/pruning.ts).
import {
  freshCutoff,
  type PruningProblem,
  previewPrune,
  pruneCutoff,
  requestPrune,
  savePruning,
  validPruneDays,
} from "@postmodem/core";
import { error, fail, redirect } from "@sveltejs/kit";
import { normaliseStart } from "#lib/pagination.ts";
import { requireAdmin } from "#lib/server/admin.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

const PER_PAGE = 25;
/** With no rule yet. phpBB2 offered 7 days, every day: too eager for something that deletes. */
const DEFAULT = { enabled: false, days: 365, everyDays: 7, nextRunAt: null };

type Field = FormDataEntryValue | null;

/** Strictly a whole number of days: "", " 7", "1e2" and "0x10" are not, though Number() takes them. */
function readDays(value: Field): number | null {
  const days = typeof value === "string" && /^[1-9]\d{0,4}$/.test(value) ? Number(value) : 0;
  return validPruneDays(days) ? days : null;
}

/** A cut-off this page issued for these days, and not too long ago; otherwise null. */
function readCutoff(value: Field, days: number, now: number): number | null {
  // Before 1970 it is negative: 36,500 days ago is.
  if (typeof value !== "string" || !/^-?\d{1,15}$/.test(value)) return null;
  return freshCutoff(Number(value), days, now) ? Number(value) : null;
}

/** Where topics go, as the page and its form write it: a forum's id, or "" for deleted. */
const written = (destination: number | null) => (destination === null ? "" : String(destination));

/** What was typed, to show it again next to the message. */
const typed = (value: Field) => (typeof value === "string" ? value.slice(0, 20) : "");

async function forumOf({ locals, url }: Pick<RequestEvent, "locals" | "url">) {
  const id = url.searchParams.get("forum") ?? "";
  const node = /^[1-9]\d{0,15}$/.test(id) ? await locals.ctx.db.repos.nodes.get(Number(id)) : undefined;
  if (node?.kind !== "forum") error(404, "Not found");
  return node;
}

export const load: PageServerLoad = async ({ locals, url }) => {
  requireAdmin(locals, url, "admin.forums");
  const forum = await forumOf({ locals, url });
  const { ctx } = locals;
  const { repos } = ctx.db;
  const rule = (await repos.pruning.get(forum.id)) ?? DEFAULT;
  const asked = url.searchParams.get("days");
  const days = readDays(asked);
  const page = {
    forum: { id: forum.id, title: forum.title },
    rule: { enabled: rule.enabled, days: rule.days, everyDays: rule.everyDays, nextRunAt: rule.nextRunAt },
    asked: asked === null ? null : typed(asked),
    badDays: asked !== null && days === null,
    started: url.searchParams.get("started") === "1",
    preview: null,
  };
  if (days === null) return page;

  const now = Date.now();
  const before = readCutoff(url.searchParams.get("before"), days, now) ?? pruneCutoff(days, now);
  const offset = url.searchParams.get("start") ?? "";
  const wanted = /^\d{1,9}$/.test(offset) ? Number(offset) : 0;
  const list = (start: number) =>
    previewPrune(
      repos,
      { nodeId: forum.id, days, before, page: { page: start / PER_PAGE + 1, perPage: PER_PAGE } },
      ctx.packages.contentHooks(),
    );
  // A run in progress shortens the list, so the page asked for may be gone.
  let start = normaliseStart(wanted, PER_PAGE, Number.MAX_SAFE_INTEGER);
  let found = await list(start);
  if (start && !found.items.length) {
    start = normaliseStart(wanted, PER_PAGE, found.total);
    found = await list(start);
  }
  // Managing forums doesn't include reading them: without node.read, only the numbers.
  const readable = locals.perms.can("node.read", forum);
  const destination = found.destination === null ? null : await repos.nodes.get(found.destination);
  // The run this page follows stops: its topics would go elsewhere than confirmed.
  const stopped = page.started && url.searchParams.get("to") !== written(found.destination);
  return {
    ...page,
    // The page links on with it, and with today's destination: after a stop that would look like a new run.
    started: page.started && !stopped,
    preview: {
      days,
      before,
      total: found.total,
      posts: found.posts,
      start,
      perPage: PER_PAGE,
      readable,
      destination: destination?.title ?? null,
      to: written(found.destination),
      stopped,
      topics: readable
        ? found.items.map((topic) => ({
            id: topic.id,
            slug: topic.slug,
            title: ctx.censor.text(topic.title),
            at: topic.lastPostAt ?? topic.createdAt,
          }))
        : [],
    },
  };
};

async function guarded(event: RequestEvent) {
  const admin = requireAdmin(event.locals, event.url, "admin.forums");
  const forum = await forumOf(event);
  return { admin, forum, form: await event.request.formData(), ctx: event.locals.ctx };
}

export const actions: Actions = {
  schedule: async (event) => {
    const { admin, forum, form, ctx } = await guarded(event);
    const values = {
      enabled: form.get("enabled") === "on",
      days: typed(form.get("days")),
      everyDays: typed(form.get("every")),
    };
    const days = readDays(form.get("days"));
    const everyDays = readDays(form.get("every"));
    if (days === null || everyDays === null)
      return fail(400, {
        action: "schedule" as const,
        errors: { days: days === null, every: everyDays === null },
        values,
      });
    const problem = await savePruning(ctx.db.repos, {
      nodeId: forum.id,
      enabled: values.enabled,
      days,
      everyDays,
      actorId: admin.id,
    });
    if (problem) error(404, "Not found"); // deleted meanwhile
    return { action: "schedule" as const, saved: true };
  },
  prune: async (event) => {
    const { admin, forum, form, ctx } = await guarded(event);
    const refuse = (problem: PruningProblem | "confirm" | "nothing" | "destination") =>
      fail(400, { action: "prune" as const, error: problem });
    const days = readDays(form.get("days"));
    if (days === null) return refuse("days");
    const before = readCutoff(form.get("before"), days, Date.now());
    if (before === null) return refuse("expired");
    if (form.get("confirm") !== "on") return refuse("confirm");
    const { repos } = ctx.db;
    const { total, destination } = await previewPrune(
      repos,
      { nodeId: forum.id, days, before, page: { page: 1, perPage: 1 } },
      ctx.packages.contentHooks(),
    );
    if (!total) return refuse("nothing");
    // Only compared: where topics go is always what the server finds.
    if (form.get("to") !== written(destination)) return refuse("destination");
    const problem = await requestPrune(repos, {
      nodeId: forum.id,
      days,
      before,
      topics: total,
      destination,
      actorId: admin.id,
    });
    if (problem) return refuse(problem);
    ctx.worker.nudge();
    redirect(
      303,
      `/admin/forums/prune?forum=${forum.id}&days=${days}&before=${before}&to=${written(destination)}&started=1`,
    );
  },
};
