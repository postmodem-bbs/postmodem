// SPDX-License-Identifier: AGPL-3.0-or-later
// The group control panel's rules and e-mails (#141), against a real board.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  addToGroup,
  answerRequest,
  type GroupKind,
  joinGroup,
  leaveGroup,
  mayGroup,
  removeFromGroup,
  type User,
} from "@postmodem/core";
import { afterEach, describe, expect, it } from "vitest";
import { type AppContext, createContext } from "./bootstrap.ts";
import { groupAnswered, groupRequested } from "./notifications.ts";

describe("groups", () => {
  const saved = { ...process.env };
  let ctx: AppContext | undefined;
  afterEach(async () => {
    await ctx?.db.close();
    ctx = undefined;
    process.env = { ...saved };
  });

  async function board() {
    process.env.POSTMODEM_DATA_DIR = mkdtempSync(join(tmpdir(), "pm-groups-"));
    process.env.POSTMODEM_LOG_LEVEL = "error";
    const c = await createContext({ migrate: true });
    ctx = c;
    const { repos } = c.db;
    const member = (username: string, status: User["status"] = "active") =>
      repos.users.create({ username, email: `${username}@example.org`, status });
    const [root, mod, ann, ben] = [
      await member("root"),
      await member("mod"),
      await member("ann"),
      await member("ben"),
    ];
    const adminRole = (await repos.roles.byKey("core:admin"))!;
    const group = async (name: string, kind: GroupKind) => {
      const g = await repos.groups.create({ name, description: "", kind });
      await repos.groups.addMember({ groupId: g.id, userId: mod.id, role: "moderator", pending: false });
      return g;
    };
    const mail = async () => {
      const out: { to: string; subject: string; text: string }[] = [];
      for (;;) {
        const job = await repos.jobs.claim(["mail.send"], "test", Date.now() + 1, 60_000);
        if (!job) return out;
        out.push(job.payload as (typeof out)[number]);
        await repos.jobs.complete(job.id, Date.now());
      }
    };
    return { c, repos, member, root, mod, ann, ben, adminRole, group, mail };
  }

  it("lets anyone into an open group, and takes requests for a closed one", async () => {
    const { c, repos, member, ann, ben, mod, group } = await board();
    const open = await group("Open", "open");
    const closed = await group("Closed", "closed");
    const perms = await c.permissions(ann.id);

    expect(await joinGroup(repos, perms, null, open.id)).toMatchObject({ problem: "sign-in" });
    const banned = await member("off", "inactive");
    expect(await joinGroup(repos, perms, banned, open.id)).toMatchObject({ problem: "sign-in" });
    expect(await joinGroup(repos, perms, ann, open.id)).toMatchObject({ membership: { pending: false } });
    expect(await joinGroup(repos, perms, ann, open.id)).toMatchObject({ problem: "already" });

    // A request gives nothing until it is accepted.
    expect(await joinGroup(repos, perms, ann, closed.id)).toMatchObject({ membership: { pending: true } });
    expect(await repos.groups.groupsOf(ann.id)).toEqual([open.id]);
    const answer = async (actor: User, userId: number, accept: boolean) =>
      answerRequest(repos, await c.permissions(actor.id), actor, { groupId: closed.id, userId, accept });
    // Not by the one who asked, nor by a plain member.
    expect(await answer(ann, ann.id, true)).toMatchObject({ problem: "forbidden" });
    expect(await answer(mod, ben.id, true)).toMatchObject({ problem: "not-member" });
    expect(await answer(mod, ann.id, true)).toMatchObject({ ok: true });
    expect(await answer(mod, ann.id, false)).toMatchObject({ problem: "not-member" });
    expect(await repos.groups.groupsOf(ann.id)).toEqual([open.id, closed.id]);
    expect(await leaveGroup(repos, ann, closed.id)).toMatchObject({ ok: true });
    expect(await leaveGroup(repos, ann, closed.id)).toMatchObject({ problem: "not-member" });
  });

  it("keeps a hidden group to its members and administrators", async () => {
    const { c, repos, root, mod, ann, adminRole, group } = await board();
    const hidden = await group("Hidden", "hidden");
    await repos.grants.create(adminRole.id, { type: "user", id: root.id }, null);
    const annPerms = await c.permissions(ann.id);
    const input = { groupId: hidden.id, username: "ann" };
    for (const r of [
      await joinGroup(repos, annPerms, ann, hidden.id),
      await leaveGroup(repos, ann, hidden.id),
      await addToGroup(repos, annPerms, ann, input),
      await removeFromGroup(repos, annPerms, ann, { groupId: hidden.id, userId: mod.id }),
      await joinGroup(repos, annPerms, ann, 999),
    ])
      expect(r).toEqual({ ok: false, problem: "not-found" });
    // A request left from an import doesn't show the group.
    const asked = { groupId: hidden.id, userId: ann.id, role: "member" as const, pending: true };
    expect(mayGroup.see(annPerms, hidden, asked)).toBe(false);
    expect(mayGroup.see(await c.permissions(root.id), hidden, undefined)).toBe(true);
    expect(await addToGroup(repos, await c.permissions(mod.id), mod, input)).toMatchObject({ ok: true });
    expect(mayGroup.see(annPerms, hidden, { ...asked, pending: false })).toBe(true);
  });

  it("leaves appointing and removing moderators to administrators", async () => {
    const { c, repos, member, root, mod, ann, adminRole, group } = await board();
    const g = await group("Closed", "closed");
    await repos.grants.create(adminRole.id, { type: "user", id: root.id }, null);
    const modPerms = await c.permissions(mod.id);
    await member("gone", "inactive");
    for (const username of ["gone", "nobody"])
      expect(await addToGroup(repos, modPerms, mod, { groupId: g.id, username })).toMatchObject({
        problem: "user",
      });
    expect(await addToGroup(repos, modPerms, mod, { groupId: g.id, username: " ann " })).toMatchObject({
      membership: { role: "member" },
    });
    // Adding a moderator again doesn't make them a plain member.
    expect(await addToGroup(repos, modPerms, mod, { groupId: g.id, username: "mod" })).toMatchObject({
      problem: "already",
    });
    const out = (userId: number) => ({ groupId: g.id, userId });
    expect(await removeFromGroup(repos, modPerms, mod, out(mod.id))).toMatchObject({ problem: "forbidden" });
    expect(await removeFromGroup(repos, modPerms, mod, out(ann.id))).toMatchObject({ ok: true });
    const rootPerms = await c.permissions(root.id);
    expect(await removeFromGroup(repos, rootPerms, root, out(mod.id))).toMatchObject({ ok: true });
  });

  it("never leaves the board without an administrator", async () => {
    const { repos, mod, ann, ben, adminRole, group } = await board();
    const admins = await group("Admins", "hidden");
    for (const u of [ann, ben])
      await repos.groups.addMember({ groupId: admins.id, userId: u.id, role: "member", pending: false });
    await repos.grants.create(adminRole.id, { type: "group", id: admins.id }, null);
    expect(await leaveGroup(repos, mod, admins.id)).toMatchObject({ ok: true });
    expect(await leaveGroup(repos, ann, admins.id)).toMatchObject({ ok: true });
    expect(await leaveGroup(repos, ben, admins.id)).toMatchObject({ problem: "last-admin" });
    expect(await repos.groups.groupsOf(ben.id)).toEqual([admins.id]);
  });

  it("e-mails the moderators about a request and the member about the answer", async () => {
    const { c, repos, root, mod, ann, adminRole, group, mail } = await board();
    const g = await group("Closed", "closed");
    await repos.grants.create(adminRole.id, { type: "user", id: root.id }, null);
    await groupRequested(c, g, ann);
    const [asked, ...more] = await mail();
    expect(more).toEqual([]);
    expect(asked).toMatchObject({ to: "mod@example.org", subject: 'ann asks to join "Closed"' });
    expect(asked!.text).toContain(`/groupcp.php?g=${g.id}`);

    for (const answer of ["accepted", "refused", "added"] as const) await groupAnswered(c, g, ann, answer);
    const answers = await mail();
    expect(answers.map((m) => m.to)).toEqual(Array(3).fill("ann@example.org"));
    expect(answers[0]!.text).toContain("was accepted");
    expect(answers[1]!.text).toContain("was refused");

    // Without a moderator only administrators can answer, so they hear about it.
    await repos.groups.removeMember(g.id, mod.id);
    await groupRequested(c, g, ann);
    expect((await mail()).map((m) => m.to)).toEqual(["root@example.org"]);
    // Asking over and over doesn't flood anyone.
    for (let i = 0; i < 10; i++) await groupRequested(c, g, ann);
    expect((await mail()).length).toBeLessThan(6);
  });
});
