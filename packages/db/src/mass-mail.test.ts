// SPDX-License-Identifier: AGPL-3.0-or-later
// Mass e-mail (#146, ADR 0036) on every engine: who gets it, that nobody gets it twice whatever
// crashes, stopping, retries and pauses. Races need a real Postgres (PM_TEST_PG_URL).
import {
  boardMail,
  deleteAccount,
  type Id,
  LATE_MS,
  LOST_AFTER_MS,
  MASS_MAIL_ATTEMPTS,
  MASS_MAIL_JOB,
  type MailOutcome,
  type MassMailPayload,
  type MassMailTools,
  massMailAudience,
  massMailPace,
  OUTAGES_MAX,
  REFUSALS_MAX,
  type Repositories,
  RUN_BUDGET_MS,
  runMassMail,
  startMassMail,
  stopMassMail,
  tendMassMail,
  type User,
} from "@postmodem/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "./database.ts";
import { openTestDatabase, testEngines } from "./testing.ts";

const START = Date.UTC(2026, 11, 31, 12);
const MINUTE = 60_000;

describe.each(testEngines())("mass e-mail on %s", (engine) => {
  let db: Database;
  let r: Repositories;
  let now: number;
  let admin: User;
  /** Addresses in the order they were written to. */
  let got: string[];
  let answer: (to: User) => MailOutcome | Promise<MailOutcome>;
  let tools: MassMailTools;

  const member = (name: string, over: Parameters<Repositories["users"]["create"]>[0] | object = {}) =>
    r.users.create({ username: name, email: `${name}@example.org`, ...over });
  const optOut = (id: Id) => db.platform.preferences.save(id, boardMail.key, false);
  const start = async (over: Partial<Parameters<typeof startMassMail>[1]> = {}) => {
    const { recipients } = await massMailAudience(r, over.groupId ?? null, now);
    return startMassMail(
      r,
      {
        token: `form-${now}`,
        subject: "News",
        body: "Hello",
        groupId: null,
        confirmed: recipients,
        actorId: admin.id,
        ...over,
      },
      now,
    );
  };
  const started = async (over: Parameters<typeof start>[0] = {}) => {
    const s = await start(over);
    if (typeof s === "string") throw new Error(s);
    return s.id;
  };
  const mailing = async (id: Id) => (await r.massMail.get(id))!;
  /** Runs the next queued run at its time; false when none is queued. */
  const step = async () => {
    const job = await r.jobs.claim([MASS_MAIL_JOB], "test", now + 100 * 24 * 60 * MINUTE, 1);
    if (!job) return false;
    now = Math.max(now, job.runAt);
    await runMassMail(r, job.payload as MassMailPayload, tools);
    await r.jobs.complete(job.id, now);
    return true;
  };
  const drain = async () => {
    for (let i = 0; i < 2_000; i++) if (!(await step())) return;
    throw new Error("never ends");
  };
  const audit = async () =>
    (await r.audit.recent(50)).filter((e) => e.action.startsWith("mass-mail.")).reverse();

  beforeEach(async () => {
    db = await openTestDatabase(engine);
    await db.migrate();
    r = db.repos;
    now = START;
    got = [];
    answer = () => "sent";
    admin = await member("admin");
    tools = {
      perMinute: 60,
      maySend: async () => true,
      ready: async () => true,
      now: () => now,
      async send(_mailing, to) {
        got.push(to.email!);
        return answer(to);
      },
    };
  });
  afterEach(() => db.close());

  describe("who gets it", () => {
    it("counts and writes to active members with an address, and to nobody else", async () => {
      await member("ann");
      await member("pending", { status: "pending" });
      await member("inactive", { status: "inactive" });
      await member("gone", { status: "deleted" });
      await member("remote", { origin: "remote" });
      await member("noaddress", { email: null });
      await member("broken", { email: "not an address" });
      const out = await member("optedout");
      await optOut(out.id);
      const banned = await member("banned");
      await r.bans.create({
        kind: "user",
        value: String(banned.id),
        reason: "",
        createdBy: null,
        expiresAt: null,
      });
      await member("spammer", { email: "x@spam.example" });
      await r.bans.create({
        kind: "email",
        value: "*@spam.example",
        reason: "",
        createdBy: null,
        expiresAt: null,
      });
      const once = await member("oncebanned");
      await r.bans.create({
        kind: "user",
        value: String(once.id),
        reason: "",
        createdBy: null,
        expiresAt: now - 1,
      });
      expect((await massMailAudience(r, null, now)).recipients).toBe(3);
      const id = await started();
      await drain();
      expect(got).toEqual(["admin@example.org", "ann@example.org", "oncebanned@example.org"]);
      expect(await mailing(id)).toMatchObject({
        status: "done",
        recipients: 3,
        sent: 3,
        failed: 0,
        unclear: 0,
      });
    });

    it("writes to approved members of the group only", async () => {
      const [ann, bob] = [await member("ann"), await member("bob")];
      await member("cid");
      const g = await r.groups.create({ name: "Crew", description: "", kind: "closed" });
      await r.groups.addMember({ groupId: g.id, userId: ann.id, role: "member", pending: false });
      await r.groups.addMember({ groupId: g.id, userId: bob.id, role: "member", pending: true });
      await started({ groupId: g.id });
      await drain();
      expect(got).toEqual(["ann@example.org"]);
    });

    it("decides at each message: opting out, a ban, leaving or an erased account all count", async () => {
      tools.perMinute = 6; // one a run
      const names = ["outs", "bans", "erased", "left", "stays"];
      const people = new Map<string, User>();
      const g = await r.groups.create({ name: "Crew", description: "", kind: "closed" });
      for (const name of names) {
        const u = await member(name);
        people.set(name, u);
        await r.groups.addMember({ groupId: g.id, userId: u.id, role: "member", pending: false });
      }
      const id = await started({ groupId: g.id });
      await member("later");
      await optOut(people.get("outs")!.id);
      await r.bans.create({
        kind: "user",
        value: String(people.get("bans")!.id),
        reason: "",
        createdBy: null,
        expiresAt: null,
      });
      await deleteAccount(r, people.get("erased")!, { posts: "keep", deletedName: "x" });
      await r.groups.removeMember(g.id, people.get("left")!.id);
      await drain();
      expect(got).toEqual(["stays@example.org"]);
      expect(await mailing(id)).toMatchObject({ status: "done", recipients: 5, sent: 1 });
    });

    it("someone who opts out between two tries isn't written to again", async () => {
      const ann = await member("ann");
      answer = (to) => (to.id === ann.id ? "later" : "sent");
      const id = await started();
      await step();
      await optOut(ann.id);
      await drain();
      expect(got.filter((a) => a.startsWith("ann"))).toHaveLength(1);
      expect(await mailing(id)).toMatchObject({ status: "done", sent: 1, failed: 0 });
    });

    it("leaves out who registers after it began", async () => {
      const id = await started();
      await member("newcomer");
      await drain();
      expect(got).toEqual(["admin@example.org"]);
      expect((await mailing(id)).status).toBe("done");
    });
  });

  describe("starting", () => {
    it("refuses a number that is no longer right, an empty audience and an unknown group", async () => {
      expect(await start({ confirmed: 2 })).toBe("count");
      expect(await start({ groupId: 999, confirmed: 0 })).toBe("group");
      const g = await r.groups.create({ name: "Empty", description: "", kind: "closed" });
      expect(await start({ groupId: g.id })).toBe("nobody");
      expect(await audit()).toEqual([]);
      expect(await step()).toBe(false);
    });

    it("one form starts one mailing, and only one is sent at a time", async () => {
      const id = await started({ token: "a" });
      expect(await start({ token: "a" })).toEqual({ id });
      expect(await start({ token: "b" })).toBe("running");
      await drain();
      expect(await start({ token: "a" })).toEqual({ id });
      expect(got).toHaveLength(1);
      expect(await audit()).toMatchObject([
        { action: "mass-mail.started", actorId: admin.id, details: { recipients: 1, groupId: null } },
        { action: "mass-mail.finished", actorId: null, details: { recipients: 1, sent: 1 } },
      ]);
      expect(await started({ token: "b" })).not.toBe(id);
    });

    it("started twice at the same moment, it is one mailing", async () => {
      const both = await Promise.all([start({ token: "a" }), start({ token: "a" }), start({ token: "b" })]);
      const ids = new Set(both.filter((x) => typeof x !== "string").map((x) => (x as { id: Id }).id));
      expect(ids.size).toBe(1);
      await drain();
      expect(got).toHaveLength(1);
    });

    it("leaves no name or address in the audit log or the jobs", async () => {
      await member("ann");
      await started();
      const jobs = await db.kysely.selectFrom("jobs").select("payload").execute();
      await drain();
      const text = JSON.stringify([jobs, await audit()]);
      expect(text).not.toMatch(/example\.org|ann|News|Hello/);
      expect(await db.kysely.selectFrom("massMailPending").selectAll().execute()).toEqual([]);
    });
  });

  describe("once each", () => {
    it("a job run twice, or by two workers, writes to nobody twice", async () => {
      for (let i = 0; i < 25; i++) await member(`m${i}`);
      const id = await started();
      for (let i = 0; i < 100 && (await mailing(id)).status === "sending"; i++) {
        const { run } = await mailing(id);
        const payload = { mailingId: id, run };
        await Promise.all([
          runMassMail(r, payload, tools),
          runMassMail(r, payload, tools),
          runMassMail(r, { mailingId: id, run: run - 1 }, tools),
        ]);
        now += 10_000;
      }
      expect(got).toHaveLength(26);
      expect(new Set(got).size).toBe(26);
      expect(await mailing(id)).toMatchObject({ status: "done", sent: 26 });
    });

    it("runs that overlap share the members out", async () => {
      for (let i = 0; i < 25; i++) await member(`m${i}`);
      const id = await started();
      answer = async (): Promise<MailOutcome> => {
        // The first message is still on its way when the next run starts, and ends, elsewhere.
        answer = () => "sent";
        await runMassMail(r, { mailingId: id, run: (await mailing(id)).run }, tools);
        return "sent";
      };
      await step();
      await drain();
      expect(new Set(got).size).toBe(26);
      expect(got).toHaveLength(26);
      expect(await mailing(id)).toMatchObject({ status: "done", sent: 26 });
    });

    it("a worker that looked a moment too early takes nobody in hand again", async () => {
      const ann = await member("ann");
      const id = await started();
      const { cursor } = await mailing(id);
      expect(await r.massMail.take(id, cursor, admin.id, now)).toBe(true);
      expect(await r.massMail.take(id, cursor, admin.id, now)).toBe(false);
      await r.massMail.settle(id, admin.id);
      // Dealt with, so no row says so any more: only the cursor does.
      expect(await r.massMail.take(id, cursor, admin.id, now)).toBe(false);
      expect(await r.massMail.anyPending(id)).toBe(false);
      await stopMassMail(r, { id, actorId: admin.id }, now);
      expect(await r.massMail.take(id, admin.id, ann.id, now)).toBe(false);
      expect(await r.massMail.anyPending(id)).toBe(false);
    });

    it("a member waiting for another try isn't taken once it was stopped", async () => {
      const id = await started();
      await r.massMail.take(id, 0, admin.id, now);
      await r.massMail.wait(id, admin.id, now, 1);
      await r.massMail.update(id, { status: "stopped" });
      expect(await r.massMail.retake(id, admin.id, now)).toBe(false);
      await r.massMail.update(id, { status: "sending" });
      expect(await r.massMail.retake(id, admin.id, now)).toBe(true);
      expect(await r.massMail.retake(id, admin.id, now)).toBe(false);
    });

    it("a crash with a message in hand: the chain goes on, that member is unclear and not repeated", async () => {
      await member("ann");
      await member("bob");
      const id = await started();
      answer = (to) => {
        if (to.username === "ann") throw new Error("killed");
        return "sent";
      };
      const job = await r.jobs.claim([MASS_MAIL_JOB], "w", now, 1);
      await expect(runMassMail(r, job!.payload as MassMailPayload, tools)).rejects.toThrow("killed");
      // Its lease runs out and another worker takes the same job.
      expect(await runMassMail(r, job!.payload as MassMailPayload, tools)).toBe(0);
      await r.jobs.complete(job!.id, now);
      await drain();
      expect(got).toEqual(["admin@example.org", "ann@example.org", "bob@example.org"]);
      expect(await mailing(id)).toMatchObject({ status: "done", sent: 2, unclear: 1, failed: 0 });
      expect((await mailing(id)).finishedAt! - START).toBeGreaterThanOrEqual(LOST_AFTER_MS);
    });

    it("the scheduler picks up a chain whose job was lost", async () => {
      const id = await started();
      await db.kysely.deleteFrom("jobs").execute();
      expect(await tendMassMail(r, now)).toBe(false);
      now += LOST_AFTER_MS;
      expect(await tendMassMail(r, now)).toBe(true);
      expect(await tendMassMail(r, now)).toBe(true); // harmless
      await drain();
      expect(got).toEqual(["admin@example.org"]);
      expect((await mailing(id)).status).toBe("done");
    });

    it("a board restored from an old backup doesn't go on", async () => {
      const id = await started();
      now += LATE_MS + 1;
      await drain();
      expect(got).toEqual([]);
      expect(await mailing(id)).toMatchObject({ status: "stopped", reason: "late" });
    });
  });

  describe("stopping", () => {
    it("an admin stops it: nobody else is written to, and that is final", async () => {
      await member("ann");
      await member("bob");
      const id = await started();
      answer = async (to): Promise<MailOutcome> => {
        if (to.username === "ann") await stopMassMail(r, { id, actorId: admin.id }, now);
        return "sent";
      };
      await drain();
      expect(got).toEqual(["admin@example.org", "ann@example.org"]);
      expect(await mailing(id)).toMatchObject({ status: "stopped", reason: "admin", sent: 2 });
      expect(await stopMassMail(r, { id, actorId: admin.id }, now)).toBe(false);
      expect((await audit()).at(-1)).toMatchObject({
        action: "mass-mail.stopped",
        actorId: admin.id,
        details: { reason: "admin", recipients: 3 },
      });
      expect(await audit()).toHaveLength(2);
    });

    it("whoever waits for another try gets none", async () => {
      await member("ann");
      answer = (to) => (to.username === "ann" ? "later" : "sent");
      const id = await started();
      await step();
      await stopMassMail(r, { id, actorId: admin.id }, now);
      now += 60 * MINUTE;
      await drain();
      expect(got).toHaveLength(2);
      expect(await mailing(id)).toMatchObject({ sent: 1, failed: 1 });
      expect(await r.massMail.anyPending(id)).toBe(false);
    });

    it("by itself when its author may no longer send or is gone, or its group is", async () => {
      let id = await started({ token: "a" });
      tools.maySend = async (user) => user !== admin.id;
      await drain();
      expect(await mailing(id)).toMatchObject({ status: "stopped", reason: "sender" });
      expect((await audit()).at(-1)).toMatchObject({ actorId: null, details: { reason: "sender" } });

      tools.maySend = async () => true;
      const boss = await member("boss");
      id = await started({ token: "b", actorId: boss.id });
      await deleteAccount(r, boss, { posts: "keep", deletedName: "x" });
      await drain();
      expect(await mailing(id)).toMatchObject({ status: "stopped", reason: "sender", createdBy: null });

      const g = await r.groups.create({ name: "Crew", description: "", kind: "closed" });
      await r.groups.addMember({ groupId: g.id, userId: admin.id, role: "member", pending: false });
      id = await started({ token: "c", groupId: g.id });
      await db.kysely.deleteFrom("memberships").execute();
      await db.kysely.deleteFrom("groups").where("id", "=", g.id).execute();
      await drain();
      expect(await mailing(id)).toMatchObject({ status: "stopped", reason: "group" });
      expect(got).toEqual([]);
    });
  });

  describe("the mail server", () => {
    it("a refusal for now is tried again, a few times; one for good isn't", async () => {
      await member("ann");
      await member("bob");
      await member("cid");
      let tries = 0;
      answer = (to) =>
        to.username === "ann"
          ? "refused"
          : to.username === "bob"
            ? "later"
            : to.username === "cid" && tries++ < 2
              ? "later"
              : "sent";
      const id = await started();
      await drain();
      const count = (name: string) => got.filter((a) => a.startsWith(name)).length;
      expect([count("ann"), count("bob"), count("cid")]).toEqual([1, MASS_MAIL_ATTEMPTS, 3]);
      expect(await mailing(id)).toMatchObject({ status: "done", sent: 2, failed: 2 });
    });

    it("an outage pauses everyone and costs nobody their message", async () => {
      await member("ann");
      let down = 7;
      answer = () => (down-- > 0 ? "unreachable" : "sent");
      const id = await started();
      await step();
      expect(got).toHaveLength(1);
      expect((await mailing(id)).pausedUntil).toBe(now + MINUTE);
      await drain();
      expect(await mailing(id)).toMatchObject({ status: "done", sent: 2, failed: 0, outages: 0 });
      expect(now - START).toBeGreaterThan(90 * MINUTE);
    });

    it("gives up after about a day without a server", async () => {
      answer = () => "unreachable";
      const id = await started();
      await drain();
      expect(got).toHaveLength(OUTAGES_MAX);
      expect(await mailing(id)).toMatchObject({
        status: "stopped",
        reason: "unreachable",
        sent: 0,
        failed: 1,
      });
      expect(now - START).toBeGreaterThan(20 * 60 * MINUTE);
      expect(now - START).toBeLessThan(28 * 60 * MINUTE);
    });

    it("after an outage, takes nobody in hand until the server answers", async () => {
      await member("ann");
      let looks = 0;
      answer = (to) => (to.id === admin.id ? "unclear" : "sent");
      tools.ready = async () => ++looks > 4;
      let id = await started({ token: "a" });
      await drain();
      expect(looks).toBe(5);
      expect(await mailing(id)).toMatchObject({ status: "done", sent: 1, unclear: 1 });

      tools.ready = async () => false;
      id = await started({ token: "b" });
      await drain();
      expect(await mailing(id)).toMatchObject({ status: "stopped", reason: "unreachable", unclear: 1 });
    });

    it("a connection lost half-way isn't tried again, and pauses the rest", async () => {
      await member("ann");
      answer = (to) => (to.id === admin.id ? "unclear" : "sent");
      const id = await started();
      await step();
      expect(got).toHaveLength(1);
      await drain();
      expect(got).toEqual(["admin@example.org", "ann@example.org"]);
      expect(await mailing(id)).toMatchObject({ status: "done", sent: 1, unclear: 1 });
    });

    it("stops when the message itself is refused by everyone", async () => {
      for (let i = 0; i < REFUSALS_MAX + 5; i++) await member(`m${i}`);
      answer = () => "refused";
      const id = await started();
      await drain();
      expect(got).toHaveLength(REFUSALS_MAX);
      expect(await mailing(id)).toMatchObject({ status: "stopped", reason: "refused", failed: REFUSALS_MAX });
    });
  });

  describe("the pace", () => {
    it("keeps to the rate", async () => {
      for (const perMinute of [1, 5, 6, 7, 59, 60, 300]) {
        const { batch, everyMs } = massMailPace(perMinute);
        expect((batch * MINUTE) / everyMs).toBeLessThanOrEqual(perMinute);
        expect((batch * MINUTE) / everyMs).toBeGreaterThan(perMinute * 0.99);
      }
      for (let i = 0; i < 25; i++) await member(`m${i}`);
      await started();
      await step();
      expect(got).toHaveLength(10);
    });

    it("lets go of the worker after a few seconds, however slow the server", async () => {
      for (let i = 0; i < 25; i++) await member(`m${i}`);
      answer = () => {
        now += 2_000;
        return "sent";
      };
      await started();
      await step();
      expect(got).toHaveLength(Math.ceil(RUN_BUDGET_MS / 2_000));
    });
  });

  it("an erased account leaves nothing behind, and the export has what there was", async () => {
    const ann = await member("ann");
    answer = (to) => (to.id === ann.id ? "later" : "sent");
    const id = await started({ actorId: ann.id });
    await step();
    expect(await r.massMail.ofMember(ann.id)).toMatchObject({
      written: [{ id, subject: "News" }],
      pending: [id],
    });
    await deleteAccount(r, ann, { posts: "keep", deletedName: "x" });
    expect(await r.massMail.ofMember(ann.id)).toEqual({ written: [], pending: [] });
  });
});
