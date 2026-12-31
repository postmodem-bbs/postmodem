// SPDX-License-Identifier: AGPL-3.0-or-later
// Who's online (#142, ADR 0033) needs the scheduler to clear it and the shutdown to save it.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { type AppContext, createContext } from "../lib/server/bootstrap.ts";
import { ONLINE_WINDOW_MS } from "../lib/server/online.ts";
import { closeAll, startRole } from "./roles.ts";

const saved = { ...process.env };
let ctx: AppContext;
beforeEach(async () => {
  process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-roles-"));
  process.env.POSTMODEM_LOG_LEVEL = "error";
  ctx = await createContext({ migrate: true });
});
afterEach(() => {
  vi.useRealTimers();
  process.env = { ...saved };
});
const stored = async (c: AppContext) =>
  (await c.db.kysely.selectFrom("onlineGuests").select("id").execute()).map((g) => g.id);

it("the scheduler clears guests who left, at start and every ten minutes", async () => {
  const leave = (id: string) =>
    ctx.db.repos.online.saveGuests([{ id, at: Date.now() - ONLINE_WINDOW_MS - 1000, present: true }]);
  const cleared = async () => {
    for (let i = 0; i < 100 && (await stored(ctx)).length; i++) await new Promise((r) => setTimeout(r, 10));
    return stored(ctx);
  };
  // Only the interval is ours to move; the database works in real time.
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
  try {
    await leave("before-start");
    startRole(ctx, "scheduler");
    expect(await cleared()).toEqual([]);
    await leave("later");
    vi.advanceTimersByTime(ONLINE_WINDOW_MS - 1);
    await new Promise((r) => setTimeout(r, 30));
    expect(await stored(ctx)).toEqual(["later"]);
    vi.advanceTimersByTime(1);
    expect(await cleared()).toEqual([]);
  } finally {
    vi.clearAllTimers();
    await ctx.db.close();
  }
});

it("saves the last page views before the database closes", async () => {
  ctx.online.visited({ sessionId: null, ip: "192.0.2.1", place: undefined, now: Date.now() });
  await closeAll(ctx, [], "SIGTERM");
  const again = await createContext({ migrate: false });
  try {
    expect(await stored(again)).toHaveLength(1);
  } finally {
    await again.db.close();
  }
});
