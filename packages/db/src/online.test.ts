// SPDX-License-Identifier: AGPL-3.0-or-later
// Who's online (#142, ADR 0033) on every engine: who counts, hidden members, places, guests, the
// record and what is forgotten.
import { hideOnline, type Place, startSession } from "@postmodem/core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "./database.ts";
import { openTestDatabase, testEngines } from "./testing.ts";

const MIN = 60_000;
const WINDOW = 10 * MIN;
const topic = (id: number): Place => ({ kind: "topic", id });

describe.each(testEngines())("who's online (%s)", (engine) => {
  let db: Database;
  const now = 1_800_000_000_000;
  const since = now - WINDOW;
  beforeAll(async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
  });
  afterAll(() => db.close());
  beforeEach(async () => {
    await db.kysely.deleteFrom("sessions").execute();
    await db.kysely.deleteFrom("onlineGuests").execute();
    await db.kysely.deleteFrom("onlineRecord").execute();
  });

  let made = 0;
  const member = (status: "active" | "inactive" | "deleted" = "active") => {
    made++;
    return db.repos.users.create({ username: `member${made}`, email: null, status });
  };
  const session = (id: string, userId: number, lastSeenAt = now, expiresAt = now + MIN) =>
    db.repos.sessions.create({
      id,
      userId,
      createdAt: lastSeenAt,
      lastSeenAt,
      expiresAt,
      userAgent: "",
      ip: "",
    });
  const page = (viewer: number | null, seeHidden = false, offset = 0, limit = 50) =>
    db.repos.online.members({ since, now, viewer, seeHidden, offset, limit });
  const list = async (...args: Parameters<typeof page>) => (await page(...args)).items;

  it("is empty on an empty board", async () => {
    expect(await page(null)).toEqual({ items: [], total: 0 });
    expect(await db.repos.online.summary(since, now)).toEqual({
      members: 0,
      hidden: 0,
      guests: 0,
      record: null,
    });
  });

  it("counts each active member with a live session once", async () => {
    const [a, off, gone, late] = [
      await member(),
      await member("inactive"),
      await member("deleted"),
      await member(),
    ];
    await session("a1", a.id, now - 1000);
    await session("a2", a.id, now - 2000);
    await session("off", off.id);
    await session("gone", gone.id);
    await session("late", late.id, now, now - 1); // expired
    expect(await db.repos.online.summary(since, now)).toEqual({
      members: 1,
      hidden: 0,
      guests: 0,
      record: null,
    });
    expect((await list(null)).map((m) => m.user.id)).toEqual([a.id]);
    expect(await db.repos.sessions.activeUserIds(since, now)).toEqual([a.id]);
    // Signed out on both devices.
    await db.repos.sessions.removeForUser(a.id);
    expect((await db.repos.online.summary(since, now)).members).toBe(0);
  });

  it("goes by the last page, since the session row itself is touched only every 5 minutes", async () => {
    const [reading, idle] = [await member(), await member()];
    await session("reading", reading.id, now - 12 * MIN);
    await session("idle", idle.id, now - 12 * MIN);
    await db.repos.online.saveMembers([{ sessionId: "reading", place: topic(3), at: now - 8 * MIN }]);
    expect(await db.repos.sessions.activeUserIds(since, now)).toEqual([reading.id]);
    expect(await list(null)).toMatchObject([{ user: { id: reading.id }, seenAt: now - 8 * MIN }]);
    // The place doesn't count as activity of the session itself: its expiry still slides (ADR 0016).
    expect((await db.repos.sessions.get("reading"))?.lastSeenAt).toBe(now - 12 * MIN);
  });

  it("counts hidden members for everyone, and lists them only for themselves and seeHidden", async () => {
    const [open, hidden] = [await member(), await member()];
    await session("open", open.id, now - 1000);
    await session("hidden", hidden.id, now);
    await db.platform.preferences.save(hidden.id, hideOnline.key, true);
    expect(await db.repos.online.summary(since, now)).toMatchObject({ members: 1, hidden: 1 });
    expect((await list(null)).map((m) => m.user.id)).toEqual([open.id]);
    expect((await list(open.id)).map((m) => m.user.id)).toEqual([open.id]);
    expect((await list(hidden.id)).map((m) => [m.user.id, m.hidden])).toEqual([
      [hidden.id, true],
      [open.id, false],
    ]);
    expect((await list(open.id, true)).map((m) => m.user.id)).toEqual([hidden.id, open.id]);
    expect([
      (await page(null)).total,
      (await page(hidden.id)).total,
      (await page(open.id, true)).total,
    ]).toEqual([1, 2, 2]);
  });

  it("lists the most recent first, in pages", async () => {
    const ids = [];
    for (let i = 0; i < 5; i++) {
      const m = await member();
      ids.push(m.id);
      await session(`p${i}`, m.id, now - i * 1000);
    }
    expect((await list(null, false, 0, 2)).map((m) => m.user.id)).toEqual(ids.slice(0, 2));
    expect((await list(null, false, 4, 2)).map((m) => m.user.id)).toEqual(ids.slice(4));
    // Past the end there are no rows, but still the count.
    expect(await page(null, false, 50, 2)).toEqual({ items: [], total: 5 });
  });

  it("keeps one place per session, the latest, and shows the latest page of all", async () => {
    const m = await member();
    await session("phone", m.id, now - 4000);
    await session("laptop", m.id, now - 4000);
    const { saveMembers, places } = db.repos.online;
    await saveMembers([
      { sessionId: "phone", place: topic(1), at: now - 3000 },
      { sessionId: "laptop", place: { kind: "forum", id: 2 }, at: now - 2000 },
    ]);
    expect(await places([m.id], since, now)).toEqual(new Map([[m.id, { kind: "forum", id: 2 }]]));
    // Another replica saves an older page late: the newer one stays.
    await saveMembers([{ sessionId: "laptop", place: topic(9), at: now - 2500 }]);
    expect((await places([m.id], since, now)).get(m.id)).toEqual({ kind: "forum", id: 2 });
    await saveMembers([{ sessionId: "phone", place: { kind: "index", id: null }, at: now - 1000 }]);
    expect((await places([m.id], since, now)).get(m.id)).toEqual({ kind: "index", id: null });
    expect(await places([], since, now)).toEqual(new Map());
    // For the member's data export: each session's own.
    expect(await db.repos.online.lastPages(m.id)).toEqual(
      new Map([
        ["phone", { place: { kind: "index", id: null }, at: now - 1000 }],
        ["laptop", { place: { kind: "forum", id: 2 }, at: now - 2000 }],
      ]),
    );
  });

  it("shows the page opened last, not that of a session touched later in the background", async () => {
    const m = await member();
    await session("old-tab", m.id, now); // its polling just touched it
    await session("reading", m.id, now - 4 * MIN);
    await session("no-page", m.id, now); // has opened none: sorted last, on Postgres too
    await db.repos.online.saveMembers([
      { sessionId: "old-tab", place: topic(1), at: now - 8 * MIN },
      { sessionId: "reading", place: topic(2), at: now - MIN },
    ]);
    expect((await db.repos.online.places([m.id], since, now)).get(m.id)).toEqual(topic(2));
  });

  it("a late save doesn't bring an ended session back", async () => {
    const m = await member();
    await session("ended", m.id);
    await db.repos.sessions.remove("ended");
    await db.repos.online.saveMembers([{ sessionId: "ended", place: topic(1), at: now }]);
    expect(await db.repos.sessions.get("ended")).toBeUndefined();
    expect((await db.repos.online.summary(since, now)).members).toBe(0);
  });

  it("a kind this version doesn't know is read as somewhere else, without its id", async () => {
    const m = await member();
    const { session: s } = await startSession(db.repos, m.id, { userAgent: "", ip: "" }, now);
    await db.kysely
      .updateTable("sessions")
      .set({ place: "secret", placeId: 7, placeAt: now })
      .where("id", "=", s.id)
      .execute();
    expect((await db.repos.online.places([m.id], since, now)).get(m.id)).toEqual({ kind: "other", id: null });
  });

  it("counts guests by their latest event, whatever order replicas save in", async () => {
    const { saveGuests, summary } = db.repos.online;
    await saveGuests([
      { id: "g1", at: now - 1000, present: true },
      { id: "g2", at: now - 1000, present: true },
      { id: "old", at: now - 11 * MIN, present: true },
    ]);
    expect((await summary(since, now)).guests).toBe(2);
    await saveGuests([{ id: "g2", at: now - 500, present: false }]); // signed in
    await saveGuests([{ id: "g2", at: now - 900, present: true }]); // an earlier page, saved late
    expect((await summary(since, now)).guests).toBe(1);
    await saveGuests([{ id: "g2", at: now, present: true }]); // someone else at that address
    expect((await summary(since, now)).guests).toBe(2);
    await saveGuests([]);
  });

  it("raises the record only when the total is higher", async () => {
    const { raiseRecord, summary } = db.repos.online;
    const record = async () => (await summary(since, now)).record;
    await raiseRecord(5, 100);
    await raiseRecord(5, 200);
    await raiseRecord(3, 300);
    expect(await record()).toEqual({ total: 5, at: 100 });
    await Promise.all([raiseRecord(9, 400), raiseRecord(7, 500), raiseRecord(8, 600)]);
    expect(await record()).toEqual({ total: 9, at: 400 });
  });

  it("forgets guests and places last seen before a time, and keeps the sessions", async () => {
    const m = await member();
    await session("away", m.id);
    await session("here", m.id);
    const { saveMembers, saveGuests, forget } = db.repos.online;
    await saveMembers([
      { sessionId: "away", place: topic(4), at: since - 1 },
      { sessionId: "here", place: topic(5), at: since },
    ]);
    await saveGuests([
      { id: "g1", at: since - 1, present: true },
      { id: "g2", at: since - 1, present: false },
      { id: "g3", at: since, present: true },
    ]);
    expect(await forget(since)).toBe(3);
    expect((await db.kysely.selectFrom("onlineGuests").select("id").execute()).map((g) => g.id)).toEqual([
      "g3",
    ]);
    const rows = await db.kysely
      .selectFrom("sessions")
      .select(["id", "place", "placeId", "placeAt"])
      .orderBy("id")
      .execute();
    expect(rows).toEqual([
      { id: "away", place: "", placeId: null, placeAt: null },
      { id: "here", place: "topic", placeId: 5, placeAt: since },
    ]);
    expect(await forget(since)).toBe(0);
  });
});
