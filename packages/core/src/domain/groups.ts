// SPDX-License-Identifier: AGPL-3.0-or-later
// phpBB2's group control panel (#141): who sees a group, joins it and looks after it.
//   open    anyone signed in joins at once
//   closed  a member asks, and a group moderator answers (phpBB2 called this one "open")
//   hidden  seen by its members and administrators only; its moderators add people
//   system  the board's own: never here
// Groups carry permissions, so every way in or out is checked here and not in the pages.

import type { Permissions } from "./core-permissions.ts";
import { boardAdmins } from "./hooks.ts";
import type { Repositories } from "./ports.ts";
import type { Group, Id, Membership, User } from "./types.ts";

export type GroupProblem =
  | "sign-in"
  | "not-found"
  | "forbidden"
  /** Already a member, or already waiting. */
  | "already"
  /** Not a member (any more), or the request is gone: withdrawn or answered. */
  | "not-member"
  /** No active member has that name. */
  | "user"
  /** It would leave the board without an administrator. */
  | "last-admin";

export type GroupResult =
  | { ok: true; group: Group; user: User; membership: Membership }
  | { ok: false; problem: GroupProblem };

const fail = (problem: GroupProblem): GroupResult => ({ ok: false, problem });

const managesAll = (perms: Permissions) => perms.can("admin.access", null) && perms.can("admin.users", null);

export const mayGroup = {
  /** Asking to join doesn't open a hidden group, and nobody can ask for one. */
  see: (perms: Permissions, group: Group, membership: Membership | undefined) =>
    group.kind !== "system" &&
    (group.kind !== "hidden" || managesAll(perms) || (!!membership && !membership.pending)),
  moderate: (perms: Permissions, group: Group, membership: Membership | undefined) =>
    group.kind !== "system" &&
    (managesAll(perms) || (membership?.role === "moderator" && !membership.pending)),
  /** Group moderators are appointed by administrators, so only they remove one. */
  remove: (perms: Permissions, target: Pick<Membership, "role">) =>
    target.role !== "moderator" || managesAll(perms),
};

/** Joins an open group, or asks to join a closed one. */
export async function joinGroup(
  repos: Repositories,
  perms: Permissions,
  user: User | null,
  groupId: Id,
): Promise<GroupResult> {
  if (user?.status !== "active") return fail("sign-in");
  const group = await repos.groups.get(groupId);
  const mine = group && (await repos.groups.membership(group.id, user.id));
  if (!group || !mayGroup.see(perms, group, mine)) return fail("not-found");
  if (mine) return fail("already");
  if (group.kind === "hidden") return fail("forbidden");
  const membership: Membership = {
    groupId: group.id,
    userId: user.id,
    role: "member",
    pending: group.kind !== "open",
  };
  // Never over a membership made meanwhile.
  if (!(await repos.groups.addNew(membership))) return fail("already");
  return { ok: true, group, user, membership };
}

class LastAdmin extends Error {}

/**
 * Takes someone out of a group, unless that leaves the board without an administrator. Only a
 * membership that is still as `was` says: a moderator who refuses a request doesn't throw out a
 * member whom another moderator has just accepted.
 */
export async function takeOut(repos: Repositories, was: Membership): Promise<GroupProblem | null> {
  try {
    return await repos.transaction(async (r) => {
      const admins = was.pending ? null : await boardAdmins(r);
      if (!(await r.groups.removeMember(was.groupId, was.userId, was))) return "not-member";
      if (admins?.has(was.userId) && !(await boardAdmins(r)).size) throw new LastAdmin();
      return null;
    });
  } catch (e) {
    if (e instanceof LastAdmin) return "last-admin";
    throw e;
  }
}

/** Leaves a group, or withdraws the request. */
export async function leaveGroup(repos: Repositories, user: User | null, groupId: Id): Promise<GroupResult> {
  if (!user) return fail("sign-in");
  const group = await repos.groups.get(groupId);
  const membership = group && (await repos.groups.membership(group.id, user.id));
  if (!group || group.kind === "system") return fail("not-found");
  if (!membership) return fail(group.kind === "hidden" ? "not-found" : "not-member");
  const problem = await takeOut(repos, membership);
  return problem ? fail(problem) : { ok: true, group, user, membership };
}

/** The group, for someone who looks after it. */
async function managed(repos: Repositories, perms: Permissions, actor: User | null, groupId: Id) {
  if (!actor) return { problem: "sign-in" as const };
  const group = await repos.groups.get(groupId);
  const mine = group && (await repos.groups.membership(group.id, actor.id));
  if (!group || !mayGroup.see(perms, group, mine)) return { problem: "not-found" as const };
  if (!mayGroup.moderate(perms, group, mine)) return { problem: "forbidden" as const };
  return { group };
}

/** Accepts or refuses a request to join. */
export async function answerRequest(
  repos: Repositories,
  perms: Permissions,
  actor: User | null,
  input: { groupId: Id; userId: Id; accept: boolean },
): Promise<GroupResult> {
  const found = await managed(repos, perms, actor, input.groupId);
  if ("problem" in found) return fail(found.problem!);
  const { group } = found;
  const user = (await repos.users.getMany([input.userId])).get(input.userId);
  const membership = await repos.groups.membership(group.id, input.userId);
  if (!user || !membership?.pending) return fail("not-member");
  if (input.accept) {
    if (user.status !== "active") return fail("user");
    if (!(await repos.groups.approve(group.id, user.id))) return fail("not-member");
    return { ok: true, group, user, membership: { ...membership, pending: false } };
  }
  const problem = await takeOut(repos, membership);
  return problem ? fail(problem) : { ok: true, group, user, membership };
}

/** Adds a member by name; someone who had asked is accepted. */
export async function addToGroup(
  repos: Repositories,
  perms: Permissions,
  actor: User | null,
  input: { groupId: Id; username: string },
): Promise<GroupResult> {
  const found = await managed(repos, perms, actor, input.groupId);
  if ("problem" in found) return fail(found.problem!);
  const { group } = found;
  const user = await repos.users.byUsername(input.username.trim());
  if (user?.status !== "active") return fail("user");
  const membership: Membership = { groupId: group.id, userId: user.id, role: "member", pending: false };
  if (!(await repos.groups.addNew(membership)) && !(await repos.groups.approve(group.id, user.id)))
    return fail("already");
  return { ok: true, group, user, membership };
}

export async function removeFromGroup(
  repos: Repositories,
  perms: Permissions,
  actor: User | null,
  input: { groupId: Id; userId: Id },
): Promise<GroupResult> {
  const found = await managed(repos, perms, actor, input.groupId);
  if ("problem" in found) return fail(found.problem!);
  const { group } = found;
  const user = (await repos.users.getMany([input.userId])).get(input.userId);
  const membership = await repos.groups.membership(group.id, input.userId);
  if (!user || !membership || membership.pending) return fail("not-member");
  if (!mayGroup.remove(perms, membership)) return fail("forbidden");
  const problem = await takeOut(repos, membership);
  return problem ? fail(problem) : { ok: true, group, user, membership };
}
