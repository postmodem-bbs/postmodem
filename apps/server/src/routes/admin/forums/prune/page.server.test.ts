// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/forums/prune (#145): who may, and every form that must not start a run.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { censorWords, enabledPackagesSetting, type Id, PRUNE_JOB, type PrunePayload } from "@postmodem/core";
import { trashDestination } from "@postmodem/modules";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type AppContext, createContext } from "#lib/server/bootstrap.ts";
import { actions, load } from "./+page.server.ts";

const DAY = 86_400_000;
const saved = { ...process.env };
let ctx: AppContext;
let forum: Id;
let category: Id;
let link: Id;
let user: { id: Id };
let topicId: Id;

const EVERYTHING = ["admin.access", "admin.forums", "node.read"];
function event(
  query: string,
  { can = EVERYTHING, form, guest }: { can?: string[]; form?: Record<string, string>; guest?: boolean } = {},
) {
  const url = new URL(`http://board/admin/forums/prune?${query}`);
  const body = new FormData();
  for (const [key, value] of Object.entries(form ?? {})) body.set(key, value);
  return {
    locals: { ctx, user: guest ? null : user, perms: { can: (c: string) => can.includes(c) } },
    url,
    request: new Request(url, form ? { method: "POST", body } : {}),
  } as never; // only the fields the page reads
}
type Loaded = Exclude<Awaited<ReturnType<typeof load>>, void>;
const page = async (query: string, opts?: Parameters<typeof event>[1]) =>
  (await load(event(query, opts))) as Loaded;
/** What an action answers, redirects and errors included. */
const post = async (
  name: "prune" | "schedule",
  form: Record<string, string>,
  opts: Parameters<typeof event>[1] = {},
  query = `forum=${forum}`,
) => {
  try {
    return await actions[name]!(event(query, { ...opts, form }));
  } catch (e) {
    return e;
  }
};
const jobs = async () => {
  const out: PrunePayload[] = [];
  for (;;) {
    const job = await ctx.db.repos.jobs.claim([PRUNE_JOB], "test", Date.now() + DAY, 1);
    if (!job) return out;
    out.push(job.payload as PrunePayload);
    await ctx.db.repos.jobs.complete(job.id, Date.now());
  }
};
const untouched = async () => {
  expect(await jobs()).toEqual([]);
  expect(await ctx.db.repos.audit.recent(10)).toEqual([]);
  expect(await ctx.db.repos.pruning.all()).toEqual([]);
};

beforeEach(async () => {
  process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-prune-page-"));
  process.env.POSTMODEM_LOG_LEVEL = "error";
  ctx = await createContext({ migrate: true });
  const { repos } = ctx.db;
  forum = (await repos.nodes.create({ parentId: null, kind: "forum", title: "Forum" })).id;
  category = (await repos.nodes.create({ parentId: null, kind: "category", title: "C" })).id;
  link = (
    await repos.nodes.create({ parentId: null, kind: "link", title: "L", linkUrl: "https://x.example" })
  ).id;
  user = await repos.users.create({ username: "admin", email: null });
  topicId = (
    await repos.topics.create({
      nodeId: forum,
      title: "Oh fiddlesticks",
      authorId: null,
      createdAt: Date.now() - 100 * DAY,
    })
  ).id;
});
afterEach(async () => {
  await ctx.db.close();
  process.env = { ...saved };
});

describe("who may", () => {
  const forms = { prune: { days: "30", confirm: "on" }, schedule: { enabled: "on", days: "30", every: "7" } };
  it("sends guests to sign in and refuses members and admins without admin.forums", async () => {
    const before = String(Date.now() - 30 * DAY);
    for (const [who, status] of [
      [{ guest: true, can: [] }, 303],
      [{ can: ["node.read"] }, 403],
      [{ can: ["admin.access", "node.read"] }, 403],
      [{ can: ["admin.forums", "node.read"] }, 403],
    ] as const) {
      const opts = { ...who, can: [...who.can] };
      await expect(page(`forum=${forum}&days=30`, opts)).rejects.toMatchObject({ status });
      expect(await post("prune", { ...forms.prune, before }, opts)).toMatchObject({ status });
      expect(await post("schedule", forms.schedule, opts)).toMatchObject({ status });
    }
    await untouched();
  });

  it("knows only forums: 404 for anything else", async () => {
    const before = String(Date.now() - 30 * DAY);
    for (const id of [category, link, 9999, 0, -1, "1e0", "abc", "", ` ${forum}`, "99999999999999999999"]) {
      const query = `forum=${encodeURIComponent(id)}`;
      await expect(page(query), String(id)).rejects.toMatchObject({ status: 404 });
      expect(await post("prune", { ...forms.prune, before }, {}, query)).toMatchObject({ status: 404 });
      expect(await post("schedule", forms.schedule, {}, query)).toMatchObject({ status: 404 });
    }
    await expect(page("")).rejects.toMatchObject({ status: 404 });
    await untouched();
  });
});

const BAD_DAYS = ["", "0", "-1", "1.5", "1e2", " 7", "7 ", "0x10", "36501", "99999", "NaN", "٣"];

describe("the list", () => {
  it("is asked for, writes nothing, and says what would go", async () => {
    expect(await page(`forum=${forum}`)).toMatchObject({
      preview: null,
      badDays: false,
      rule: { enabled: false, days: 365, everyDays: 7, nextRunAt: null },
    });
    const now = Date.now();
    const { preview } = await page(`forum=${forum}&days=30`);
    expect(preview).toMatchObject({ total: 1, posts: 0, destination: null, topics: [{ id: topicId }] });
    expect(preview!.before).toBeGreaterThanOrEqual(now - 30 * DAY);
    expect((await page(`forum=${forum}&days=101`)).preview).toMatchObject({ total: 0, topics: [] });
    await untouched();
  });

  it("refuses days that aren't a plain whole number", async () => {
    for (const days of BAD_DAYS)
      expect(await page(`forum=${forum}&days=${encodeURIComponent(days)}`), days).toMatchObject({
        badDays: true,
        preview: null,
      });
    expect(await page(`forum=${forum}&days=36500`)).toMatchObject({ badDays: false, preview: { total: 0 } });
  });

  it("keeps a cut-off it issued and replaces any other", async () => {
    const mine = Date.now() - 30 * DAY - 3600_000;
    const at = async (before: unknown) =>
      (await page(`forum=${forum}&days=30&before=${before}`)).preview!.before;
    expect(await at(mine)).toBe(mine);
    for (const other of [Date.now(), Date.now() - 32 * DAY, "x", "1e12", ""])
      expect(Math.abs((await at(other)) - (Date.now() - 30 * DAY)), String(other)).toBeLessThan(60_000);
  });

  it("falls back to a page there is", async () => {
    for (const start of ["25", "999999999", "-25", "Infinity", "1e999", "x"])
      expect((await page(`forum=${forum}&days=30&start=${start}`)).preview, start).toMatchObject({
        start: 0,
        topics: [{ id: topicId }],
      });
  });

  it("shows only the numbers to an admin who can't read the forum", async () => {
    const seen = await page(`forum=${forum}&days=30`, { can: ["admin.access", "admin.forums"] });
    expect(seen.preview).toMatchObject({ total: 1, readable: false, topics: [] });
    expect(JSON.stringify(seen)).not.toContain("fiddlesticks");
  });

  it("censors the titles", async () => {
    await ctx.settings.set(censorWords, [{ word: "fiddlesticks", replacement: "****" }]);
    expect((await page(`forum=${forum}&days=30`)).preview!.topics[0]!.title).toBe("Oh ****");
  });
});

describe("a run by hand", () => {
  it("refuses bad days, a stale or made-up cut-off, a missing tick, and an empty list", async () => {
    const good = { days: "30", before: String(Date.now() - 30 * DAY - 1000), confirm: "on", to: "" };
    const refused = async (form: Record<string, string>, error: string) =>
      expect(await post("prune", form), JSON.stringify(form)).toMatchObject({ status: 400, data: { error } });
    for (const days of BAD_DAYS) await refused({ ...good, days }, "days");
    const { before: _, ...without } = good;
    await refused(without, "expired");
    for (const before of [
      "",
      "x",
      "1e12",
      String(Date.now()), // everything
      String(Date.now() - 29 * DAY), // too recent for 30 days
      String(Date.now() - 31 * DAY - 3600_000), // issued 25 hours ago
      "9".repeat(20),
    ])
      await refused({ ...good, before }, "expired");
    const { confirm: _c, ...unticked } = good;
    await refused(unticked, "confirm");
    await refused({ ...good, confirm: "" }, "confirm");
    await refused({ ...good, days: "101", before: String(Date.now() - 101 * DAY - 1000) }, "nothing");
    await untouched();
  });

  it("queues exactly the list that was shown", async () => {
    const before = (await page(`forum=${forum}&days=30`)).preview!.before;
    const answer = await post("prune", { days: "30", before: String(before), confirm: "on", to: "" });
    expect(answer).toMatchObject({
      status: 303,
      location: `/admin/forums/prune?forum=${forum}&days=30&before=${before}&to=&started=1`,
    });
    expect((await ctx.db.repos.topics.get(topicId))?.visibility).toBe("core:public");
    expect(await jobs()).toEqual([
      { nodeId: forum, days: 30, before, actorId: user.id, scheduled: false, destination: null },
    ]);
    expect((await ctx.db.repos.audit.recent(1))[0]).toMatchObject({
      actorId: user.id,
      action: "node.prune-requested",
      details: { days: 30, before, topicsWhenConfirmed: 1, destination: null },
    });
  });

  it("asks again when topics would go elsewhere than the page said, and never obeys the form", async () => {
    const trash = (await ctx.db.repos.nodes.create({ parentId: null, kind: "forum", title: "Trash" })).id;
    const form = { days: "30", before: String(Date.now() - 30 * DAY), confirm: "on" };
    const refused = async (to: { to?: string }) => {
      expect(await post("prune", { ...form, ...to })).toMatchObject({
        status: 400,
        data: { error: "destination" },
      });
      expect(await jobs()).toEqual([]);
    };
    // Topics would be deleted: a forum the form names is no target.
    for (const to of [{}, { to: String(trash) }, { to: "null" }, { to: " " }, { to: "0" }]) await refused(to);
    await ctx.settings.set(enabledPackagesSetting, ["trash-bin"]);
    await ctx.db.repos.fields.save("forum", forum, trashDestination.key, trash);
    expect((await page(`forum=${forum}&days=30`)).preview).toMatchObject({
      destination: "Trash",
      to: String(trash),
    });
    for (const to of [{}, { to: "" }, { to: String(forum) }, { to: ` ${trash}` }, { to: `${trash}.0` }])
      await refused(to);
    expect(await post("prune", { ...form, to: String(trash) })).toMatchObject({ status: 303 });
    expect(await jobs()).toMatchObject([{ destination: trash }]);
  });

  it("the page that follows a run says when it stops", async () => {
    const at = async (rest: string) => {
      const { started, preview } = await page(`forum=${forum}&days=30${rest}`);
      return { started, stopped: preview!.stopped };
    };
    expect(await at("")).toEqual({ started: false, stopped: false });
    expect(await at("&to=&started=1")).toEqual({ started: true, stopped: false });
    // Not started any more: the links to the list's other pages would say that a run goes on.
    expect(await at("&to=5&started=1")).toEqual({ started: false, stopped: true });
  });
});

describe("the schedule", () => {
  it("refuses bad numbers and keeps what was typed", async () => {
    for (const bad of BAD_DAYS) {
      expect(await post("schedule", { enabled: "on", days: bad, every: "7" })).toMatchObject({
        status: 400,
        data: { errors: { days: true, every: false }, values: { enabled: true, days: bad, everyDays: "7" } },
      });
      expect(await post("schedule", { enabled: "on", days: "30", every: bad })).toMatchObject({
        status: 400,
        data: { errors: { days: false, every: true } },
      });
    }
    await untouched();
  });

  it("switches on a period ahead, and off with its numbers kept", async () => {
    const now = Date.now();
    expect(await post("schedule", { enabled: "on", days: "30", every: "7" })).toMatchObject({ saved: true });
    const { rule } = await page(`forum=${forum}`);
    expect(rule).toMatchObject({ enabled: true, days: 30, everyDays: 7 });
    expect(rule.nextRunAt).toBeGreaterThanOrEqual(now + 7 * DAY);
    expect(await post("schedule", { days: "40", every: "8" })).toMatchObject({ saved: true });
    expect((await page(`forum=${forum}`)).rule).toEqual({
      enabled: false,
      days: 40,
      everyDays: 8,
      nextRunAt: null,
    });
    expect(await jobs()).toEqual([]);
  });
});
