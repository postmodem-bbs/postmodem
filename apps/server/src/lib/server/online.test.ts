// SPDX-License-Identifier: AGPL-3.0-or-later
// Who's online (#142, #134, ADR 0033): what a request leaves in memory, what is saved, and what
// each viewer learns from the index and /viewonline.php. The SQL is tested in packages/db.
import {
  coreRegistry,
  hideOnline,
  installCorePermissions,
  loadSnapshot,
  MEMBER_PREFERENCES,
  type OnlineRepository,
  type Permissions,
  type Place,
  Preferences,
  permissionsFor,
  viewerFor,
} from "@postmodem/core";
import type { Database } from "@postmodem/db";
import { openTestDatabase } from "@postmodem/db/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clientAddressResolver } from "../../cli/client-address.ts";
import { loadIndex, loadOnlinePage } from "./board.ts";
import {
  guestKey,
  hiddenMembers,
  MAX_GUESTS,
  MAX_SESSIONS,
  mayShowOnline,
  OnlineTracker,
  placeOf,
} from "./online.ts";

const SECRET = "a secret key that is long enough for the board";
const topic = (id: number): Place => ({ kind: "topic", id });
const index: Place = { kind: "index", id: null };

let db: Database;
let statements: string[] = [];
beforeEach(async () => {
  statements = [];
  db = await openTestDatabase("sqlite", { onQuery: (q) => void statements.push(q) });
  await db.migrate();
  await installCorePermissions(db.repos);
});
afterEach(() => db.close());

const member = async (username: string, place?: Place, at = Date.now()) => {
  const u = await db.repos.users.create({ username, email: null, status: "active" });
  await db.repos.sessions.create({
    id: `s${u.id}`,
    userId: u.id,
    createdAt: at,
    lastSeenAt: at,
    expiresAt: at + 3_600_000,
    userAgent: "",
    ip: "",
  });
  if (place) await db.repos.online.saveMembers([{ sessionId: `s${u.id}`, place, at }]);
  return u;
};
const hide = (userId: number) => db.platform.preferences.save(userId, hideOnline.key, true);
const as = async (userId: number | null) =>
  permissionsFor(coreRegistry(), await loadSnapshot(db.repos), await viewerFor(db.repos, userId));
const makeAdmin = async (userId: number) =>
  db.repos.grants.create((await db.repos.roles.byKey("core:admin"))!.id, { type: "user", id: userId }, null);

describe("hidden members (#134)", () => {
  /** A viewer who may read everything, and may or may not see hidden members. */
  const viewer = (userId: number | null, seeHidden: boolean) =>
    ({
      viewer: { userId },
      can: (capability: string) => capability !== "members.seeHidden" || seeHidden,
    }) as unknown as Permissions;

  it("are online only to themselves and to those who may see them", async () => {
    expect(mayShowOnline(viewer(1, false), 2, false)).toBe(true);
    expect(mayShowOnline(viewer(1, false), 2, true)).toBe(false);
    expect(mayShowOnline(viewer(null, false), 2, true)).toBe(false);
    expect(mayShowOnline(viewer(2, false), 2, true)).toBe(true);
    expect(mayShowOnline(viewer(1, true), 2, true)).toBe(true);
    const [ola, kasia] = [await member("Ola"), await member("Kasia")];
    await hide(kasia.id);
    const platform = { preferences: new Preferences(db.platform.preferences, MEMBER_PREFERENCES) };
    expect(await hiddenMembers(platform, [ola.id, kasia.id])).toEqual(new Set([kasia.id]));
  });

  it("are counted for everyone and named only to themselves and administrators, on both pages", async () => {
    const forum = await db.repos.nodes.create({ parentId: null, kind: "forum", title: "Open forum" });
    const read = await db.repos.topics.create({
      nodeId: forum.id,
      title: "Kasia's secret read",
      authorId: null,
    });
    const [ola, kasia, tom] = [
      await member("Ola"),
      await member("Kasia", topic(read.id)),
      await member("Tom"),
    ];
    await hide(kasia.id);
    await makeAdmin(ola.id);
    const both = async (userId: number | null) => {
      const perms = await as(userId);
      const online = (await loadIndex(db.repos, perms))!.stats.online;
      return { online, page: await loadOnlinePage(db.repos, perms, 0) };
    };
    for (const id of [tom.id, null]) {
      const { online, page } = await both(id);
      expect(online).toMatchObject({ total: 3, members: 2, hidden: 1, guests: 0, more: 0 });
      expect(page.counts).toMatchObject({ total: 3, members: 2, hidden: 1, guests: 0 });
      expect(online.users.map((u) => u.name).sort()).toEqual(["Ola", "Tom"]);
      expect(page.listed).toBe(2);
      // Not in any page of the data the browser gets, whatever start= says: name, id or place.
      for (const start of [0, 50, 1e99, -1, "abc"])
        expect(JSON.stringify(await loadOnlinePage(db.repos, await as(id), start))).not.toMatch(
          new RegExp(`Kasia|secret|"id":${kasia.id}\\b|${kasia.slug}`),
        );
      expect(JSON.stringify(online)).not.toMatch(/Kasia/);
    }
    for (const id of [kasia.id, ola.id]) {
      const { online, page } = await both(id);
      expect(online).toMatchObject({ total: 3, members: 2, hidden: 1, more: 0 });
      expect(online.users.filter((u) => u.hidden).map((u) => u.name)).toEqual(["Kasia"]);
      expect(page.members.find((m) => m.hidden)).toMatchObject({
        name: "Kasia",
        place: { kind: "topic", title: "Kasia's secret read" },
      });
    }
  });
});

describe("the index with more people than it names", () => {
  it("counts exactly and says how many more (hidden, switched-off and deleted ones included)", async () => {
    let last = 0;
    for (let i = 0; i < 106; i++) last = (await member(`m${i}`)).id;
    await hide(last);
    await hide(last - 1);
    await db.repos.users.update(last - 2, { status: "inactive" });
    await db.repos.users.update(last - 3, { status: "deleted" });
    const online = async (userId: number | null) =>
      (await loadIndex(db.repos, await as(userId)))!.stats.online;
    const guest = await online(null);
    expect(guest).toMatchObject({ total: 104, members: 102, hidden: 2, more: 2 });
    expect(guest.users).toHaveLength(100);
    expect(await online(last)).toMatchObject({ total: 104, members: 102, hidden: 2, more: 3 });
    const page = await loadOnlinePage(db.repos, await as(null), 1e99);
    expect(page).toMatchObject({ start: 100, listed: 102 });
    expect(page.members).toHaveLength(2);
  });
});

describe("where a member is", () => {
  /** An open forum, and "Moderatornia": seen and read by administrators only, or seen but closed. */
  async function board(deny: "node.view" | "node.read") {
    const r = db.repos;
    const open = await r.nodes.create({ parentId: null, kind: "forum", title: "Open forum" });
    const secret = await r.nodes.create({ parentId: null, kind: "forum", title: "Moderatornia" });
    const closed = await r.roles.upsert({
      key: "test:closed",
      name: "closed",
      builtin: false,
      capabilities: { [deny]: "deny", "node.read": "deny" },
    });
    await r.grants.create(closed.id, { type: "everyone" }, secret.id);
    const t = (nodeId: number, title: string) => r.topics.create({ nodeId, title, authorId: null });
    return { r, open, secret, t };
  }
  const placeSeenBy = async (userId: number | null, name: string) =>
    (
      await loadOnlinePage(db.repos, await as(userId), 0, (s) => s.replace(/fiddlesticks/g, "****"))
    ).members.find((m) => m.name === name)!.place;

  it("is a readable forum or topic, or the name of a general page", async () => {
    const { open, t } = await board("node.view");
    const read = await t(open.id, "Hello");
    await member("InTopic", topic(read.id));
    await member("InForum", { kind: "forum", id: open.id });
    await member("Searching", { kind: "search", id: null });
    await member("New"); // signed in, no page yet
    expect(await placeSeenBy(null, "InTopic")).toEqual({
      kind: "topic",
      ref: { id: read.id, slug: read.slug },
      title: "Hello",
    });
    expect(await placeSeenBy(null, "InForum")).toMatchObject({ kind: "forum", title: "Open forum" });
    expect(await placeSeenBy(null, "Searching")).toEqual({ kind: "search" });
    expect(await placeSeenBy(null, "New")).toEqual({ kind: "elsewhere" });
  });

  for (const deny of ["node.view", "node.read"] as const)
    it(`is the same "elsewhere" for a forum without ${deny} as for private messages`, async () => {
      const { secret, t } = await board(deny);
      const hiddenTopic = await t(secret.id, "Who to ban next");
      await member("Mod1", topic(hiddenTopic.id));
      await member("Mod2", { kind: "forum", id: secret.id });
      await member("Writer", { kind: "other", id: null });
      const data = await loadOnlinePage(db.repos, await as(null), 0);
      expect(data.members.map((m) => m.place)).toEqual(Array(3).fill({ kind: "elsewhere" }));
      expect(JSON.stringify(data)).not.toMatch(
        /Moderatornia|moderatornia|ban next|who-to-ban|"topic"|"forum"/,
      );
    });

  it("is elsewhere in a readable forum under a category the viewer can't see", async () => {
    const { r } = await board("node.view");
    const cat = await r.nodes.create({ parentId: null, kind: "category", title: "Staff" });
    const sub = await r.nodes.create({ parentId: cat.id, kind: "forum", title: "Staff room" });
    const role = async (key: string, effect: "allow" | "deny") =>
      r.roles.upsert({
        key,
        name: key,
        builtin: false,
        capabilities: { "node.view": effect, "node.read": effect },
      });
    await r.grants.create((await role("test:no", "deny")).id, { type: "everyone" }, cat.id);
    await r.grants.create((await role("test:yes", "allow")).id, { type: "everyone" }, sub.id);
    await member("InSub", { kind: "forum", id: sub.id });
    expect((await as(null)).can("node.read", (await r.nodes.get(sub.id))!)).toBe(true);
    expect(await placeSeenBy(null, "InSub")).toEqual({ kind: "elsewhere" });
  });

  it("goes by where the topic is now: moved, deleted, waiting for approval, a shadow", async () => {
    const { r, open, secret, t } = await board("node.view");
    const read = await t(open.id, "Hello");
    await member("Ann", topic(read.id));
    expect(await placeSeenBy(null, "Ann")).toMatchObject({ kind: "topic" });
    const set = (values: Record<string, unknown>) =>
      db.kysely.updateTable("topics").set(values).where("id", "=", read.id).execute();
    for (const values of [
      { nodeId: secret.id },
      { visibility: "core:deleted" },
      { visibility: "core:pending" },
      { movedToTopicId: (await t(secret.id, "Moved here")).id },
    ]) {
      await set(values);
      expect(await placeSeenBy(null, "Ann"), JSON.stringify(values)).toEqual({ kind: "elsewhere" });
      await set({ nodeId: open.id, visibility: "core:public", movedToTopicId: null });
    }
    expect(await placeSeenBy(null, "Ann")).toMatchObject({ kind: "topic" });
    await r.online.saveMembers([{ sessionId: "s1", place: topic(999_999), at: Date.now() + 5 }]);
    expect(await placeSeenBy(null, "Ann")).toEqual({ kind: "elsewhere" });
  });

  it("follows the viewer's permissions as they are now", async () => {
    const { r, open, t } = await board("node.view");
    await member("Ann", topic((await t(open.id, "Hello")).id));
    const viewer = await member("Viewer");
    expect(await placeSeenBy(viewer.id, "Ann")).toMatchObject({ kind: "topic" });
    const closed = (await r.roles.byKey("test:closed"))!;
    await r.grants.create(closed.id, { type: "user", id: viewer.id }, open.id);
    expect(await placeSeenBy(viewer.id, "Ann")).toEqual({ kind: "elsewhere" });
    expect(await placeSeenBy(null, "Ann")).toMatchObject({ kind: "topic" });
  });

  it("passes the word censor", async () => {
    const { open, t } = await board("node.view");
    await member("Ann", topic((await t(open.id, "Oh fiddlesticks")).id));
    expect(await placeSeenBy(null, "Ann")).toMatchObject({ title: "Oh ****" });
  });
});

it("a route gives a place from the allowlist, a forum or topic only what its load said, else other", () => {
  expect(placeOf("/", undefined)).toEqual(index);
  expect(placeOf("/-/category/[ref]", index)).toEqual(index);
  expect(placeOf("/faq/bbcode", undefined)).toEqual({ kind: "faq", id: null });
  expect(placeOf("/-/topic/[ref]", topic(7))).toEqual(topic(7));
  expect(placeOf("/-/topic/[ref]", undefined)).toBeUndefined();
  expect(placeOf("/-/forum/[ref]", undefined)).toBeUndefined();
  expect(placeOf("/smilies", undefined)).toBeUndefined();
  for (const route of ["/privmsg.php", "/admin/users/[id]", "/account", "/a-later-page", "constructor"])
    expect(placeOf(route, topic(7)), route).toEqual({ kind: "other", id: null });
});

it("a guest is an IPv4 address or an IPv6 /56 network, however it is written", () => {
  expect(guestKey("1.2.3.4")).toBe("1.2.3.4");
  expect(guestKey("::ffff:1.2.3.4")).toBe("1.2.3.4");
  expect(guestKey("::ffff:102:304")).toBe("1.2.3.4");
  const home = guestKey("2001:db8:12:3400::1");
  expect(home).toBe("2001:db8:12:3400::/56");
  expect(guestKey("2001:0DB8:0012:34ff:ffff:ffff:ffff:ffff")).toBe(home);
  expect(guestKey("2001:db8:12:3500::1")).not.toBe(home);
  expect(guestKey("fe80::1%eth0")).toBe("fe80:0:0:0::/56");
  expect(guestKey("::1")).toBe("0:0:0:0::/56");
  for (const bad of ["", "unknown", "1.2.3", "1.2.3.4, 5.6.7.8", "'; drop table"])
    expect(guestKey(bad), bad).toBeUndefined();
});

describe("the tracker", () => {
  const setup = (over: { repo?: Partial<OnlineRepository>; hash?: (k: string) => string } = {}) => {
    let now = Date.now();
    const warnings: string[] = [];
    const tracker = new OnlineTracker(
      { ...db.repos.online, ...over.repo },
      {
        secretKey: SECRET,
        log: { warn: (msg, fields) => void warnings.push(`${msg} ${JSON.stringify(fields)}`) },
        now: () => now,
        ...(over.hash ? { hash: over.hash } : {}),
      },
    );
    const guest = (ip: string) => tracker.visited({ sessionId: null, ip, place: index, now });
    const at = (ms: number) => {
      now += ms;
      return now;
    };
    const count = async () => (await db.repos.online.summary(now - 600_000, now)).guests;
    return { tracker, warnings, guest, at, count, now: () => now };
  };

  it("does no query and no hash while a page is served, and none at all on an idle board", async () => {
    const hash = vi.fn((k: string) => `h${k}`);
    const { tracker, guest, now } = setup({ hash });
    const u = await member("Ola");
    const before = statements.length;
    guest("192.0.2.1");
    tracker.visited({ sessionId: `s${u.id}`, ip: "192.0.2.1", place: index, now: now() });
    await new Promise((r) => setTimeout(r, 20));
    expect(statements.length).toBe(before);
    expect(hash).not.toHaveBeenCalled();
    await tracker.flush();
    expect(hash).toHaveBeenCalledTimes(1);
    const after = statements.length;
    expect(after).toBeGreaterThan(before);
    await tracker.flush();
    expect(statements.length).toBe(after);
  });

  it("saves the member's latest page, and touches neither the session's expiry nor its last_seen_at", async () => {
    const { tracker, at, now } = setup();
    const u = await member("Ola", undefined, now());
    const session = await db.repos.sessions.get(`s${u.id}`);
    const visit = (place: Place | undefined) =>
      tracker.visited({ sessionId: `s${u.id}`, ip: "192.0.2.1", place, now: at(1000) });
    visit(topic(1));
    visit({ kind: "forum", id: 2 });
    visit(undefined);
    await tracker.flush();
    const places = await db.repos.online.places([u.id], now() - 600_000, now());
    expect(places.get(u.id)).toEqual({ kind: "forum", id: 2 });
    expect(await db.repos.sessions.get(`s${u.id}`)).toEqual(session);
  });

  it("counts an address once, until its visitor signs in, and again when someone else is there", async () => {
    const { tracker, guest, at, count } = setup();
    guest("192.0.2.1");
    at(1);
    guest("::ffff:192.0.2.1");
    for (let i = 0; i < 300; i++) guest(`2001:db8:0:${i.toString(16).padStart(2, "0")}::${i + 1}`);
    await tracker.flush();
    // 1 IPv4 address, and 300 /64 networks in two /56 ones.
    expect(await count()).toBe(3);
    at(1000);
    await tracker.signedIn("192.0.2.1");
    expect(await count()).toBe(2);
    at(1000);
    guest("192.0.2.1");
    await tracker.flush();
    expect(await count()).toBe(3);
    at(601_000);
    expect(await count()).toBe(0);
  });

  it("counts a guest once who is served by two replicas with one key", async () => {
    const [a, b] = [setup(), setup()];
    a.guest("192.0.2.1");
    b.guest("192.0.2.1");
    await Promise.all([a.tracker.flush(), b.tracker.flush()]);
    expect(await b.count()).toBe(1);
  });

  it("never counts someone signing in twice, whichever replica saves first", async () => {
    const [a, b] = [setup(), setup()];
    a.guest("192.0.2.1");
    await a.tracker.flush();
    const both = async () => {
      const { members, guests, record } = await db.repos.online.summary(b.now() - 600_000, b.now());
      return { members, guests, record: record?.total };
    };
    expect(await both()).toEqual({ members: 0, guests: 1, record: 1 });
    // A signs the visitor in; B saves something of its own before A's timer comes round.
    a.at(1000);
    b.at(2000);
    await a.tracker.signedIn("192.0.2.1");
    const u = await member("Ola", undefined, a.now());
    b.tracker.visited({ sessionId: `s${u.id}`, ip: "", place: index, now: b.now() });
    await b.tracker.flush();
    expect(await both()).toEqual({ members: 1, guests: 0, record: 1 });
    // A page view from before the sign-in, still in B's memory, changes nothing.
    b.tracker.visited({ sessionId: null, ip: "192.0.2.1", place: index, now: b.now() - 1500 });
    await b.tracker.flush();
    expect(await both()).toEqual({ members: 1, guests: 0, record: 1 });
  });

  it("marks a sign-in in the middle of a flood", async () => {
    const { tracker, guest, at, count } = setup();
    guest("192.0.2.1");
    await tracker.flush();
    at(1000);
    for (let i = 0; i < MAX_GUESTS; i++) guest(`10.1.${i >> 8}.${i & 255}`);
    await tracker.signedIn("192.0.2.1");
    expect(await count()).toBe(0);
  });

  it("doesn't fail a sign-in it couldn't save: it warns without the address and tries again", async () => {
    let broken = false;
    const { tracker, guest, at, count, warnings } = setup({
      repo: {
        saveGuests: async (rows) => {
          if (broken) throw new Error("database is down");
          await db.repos.online.saveGuests(rows);
        },
      },
    });
    guest("192.0.2.1");
    await tracker.flush();
    at(1000);
    broken = true;
    await tracker.signedIn("192.0.2.1");
    expect(warnings).toHaveLength(1);
    expect(warnings.join()).not.toMatch(/192\.0\.2/);
    broken = false;
    await tracker.flush();
    expect(await count()).toBe(0);
  });

  it("a forged X-Forwarded-For makes no second guest", async () => {
    const { tracker, guest, count } = setup();
    const address = clientAddressResolver({ proxyHops: 0, trustedProxies: [] });
    for (const forged of [undefined, "203.0.113.1", "203.0.113.2, 203.0.113.3"])
      guest(address("192.0.2.1", forged));
    await tracker.flush();
    expect(await count()).toBe(1);
  });

  it("a flood of addresses fills no more than the cap, and warns once a minute without any address", async () => {
    const { tracker, guest, count, warnings, at, now } = setup();
    for (let i = 0; i < 5000; i++) guest(`10.1.${i >> 8}.${i & 255}`);
    expect(warnings).toHaveLength(1);
    await tracker.flush();
    expect(await count()).toBe(MAX_GUESTS);
    at(61_000);
    for (let i = 0; i < MAX_SESSIONS + 10; i++)
      tracker.visited({ sessionId: `x${i}`, ip: "", place: index, now: now() });
    expect(warnings).toHaveLength(2);
    expect(warnings.join()).not.toMatch(/10\.1\./);
  });

  it("keeps what couldn't be saved, but nothing newer is lost to it", async () => {
    let broken = true;
    const { tracker, at, now, guest, count, warnings } = setup({
      repo: {
        saveMembers: async (rows) => {
          if (broken) {
            // Seen again while the save was failing.
            tracker.visited({ sessionId: "s1", ip: "", place: topic(2), now: at(1000) });
            throw new Error("database is down");
          }
          await db.repos.online.saveMembers(rows);
        },
        saveGuests: async (rows) => {
          if (broken) throw new Error("database is down");
          await db.repos.online.saveGuests(rows);
        },
      },
    });
    const [a, b] = [await member("A", undefined, now() - 1), await member("B", undefined, now() - 1)];
    for (const u of [a, b]) tracker.visited({ sessionId: `s${u.id}`, ip: "", place: topic(1), now: now() });
    guest("192.0.2.1");
    await tracker.flush();
    expect(warnings).toHaveLength(1);
    broken = false;
    await tracker.flush();
    const places = await db.repos.online.places([a.id, b.id], now() - 600_000, now());
    expect(places.get(a.id)).toEqual(topic(2));
    expect(places.get(b.id)).toEqual(topic(1));
    expect(await count()).toBe(1);
  });

  it("raises the record when more are online than ever, with that moment's date, and never lowers it", async () => {
    const { tracker, guest, at, now } = setup();
    const record = async () => (await db.repos.online.summary(0, now())).record;
    expect(await record()).toBeNull();
    const u = await member("Kasia", undefined, now());
    await hide(u.id);
    guest("192.0.2.1");
    guest("192.0.2.2");
    await tracker.flush();
    const first = { total: 3, at: now() };
    expect(await record()).toEqual(first);
    at(5000);
    guest("192.0.2.1"); // still three: equal changes nothing
    await tracker.flush();
    expect(await record()).toEqual(first);
    at(700_000);
    guest("192.0.2.9");
    await tracker.flush();
    expect(await record()).toEqual(first);
    for (let i = 0; i < 4; i++) guest(`198.51.100.${i}`);
    await tracker.flush();
    expect(await record()).toEqual({ total: 5, at: now() });
  });

  it("leaves no raw address in the database", async () => {
    const { tracker, guest } = setup();
    guest("203.0.113.77");
    guest("2001:db8:77::1");
    await tracker.flush();
    const { rows } = await db.kysely
      .withoutPlugins()
      .selectFrom("sqlite_master" as never)
      .select("name" as never)
      .where("type" as never, "=", "table" as never)
      .execute()
      .then((r) => ({ rows: r as { name: string }[] }));
    expect(rows.map((r) => r.name)).toContain("online_guests");
    for (const { name } of rows)
      expect(
        JSON.stringify(
          await db.kysely
            .withoutPlugins()
            .selectFrom(name as never)
            .selectAll()
            .execute(),
        ),
        name,
      ).not.toMatch(/203\.0\.113|2001:db8/);
    const ids = await db.kysely.selectFrom("onlineGuests").select("id").execute();
    expect(ids).toHaveLength(2);
    for (const { id } of ids) expect(id).toMatch(/^[0-9a-f]{32}$/);
    // Another key gives another hash: without the key, addresses can't be tried one by one.
    const other = new OnlineTracker(db.repos.online, { secretKey: `${SECRET}!`, log: { warn() {} } });
    other.visited({ sessionId: null, ip: "203.0.113.77", place: index, now: Date.now() });
    await other.flush();
    expect(await db.kysely.selectFrom("onlineGuests").select("id").execute()).toHaveLength(3);
  });

  it("saves what is left when it closes", async () => {
    const { tracker, guest, count } = setup();
    tracker.start();
    guest("192.0.2.1");
    await tracker.close();
    expect(await count()).toBe(1);
  });
});
