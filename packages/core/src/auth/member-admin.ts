// SPDX-License-Identifier: AGPL-3.0-or-later
// What an admin changes on a member's account (#136), as phpBB2's admin_users did: the name,
// the e-mail address, and whether the account is switched on. Each change is written with its
// audit entry in one transaction. A rename goes through registration's checks, and the old
// name stays in the audit log.
import type { Repositories } from "../domain/ports.ts";
import type { Id, User } from "../domain/types.ts";
import { cleanUsername, emailProblem, type UsernameProblem, usernameProblem } from "./usernames.ts";

export type RenameProblem = UsernameProblem | "taken" | "gone";

/** Renames a member. Unchanged names are a no-op; the problem, if any, otherwise. */
export async function renameMember(
  repos: Repositories,
  userId: Id,
  raw: string,
  opts: { disallowed: readonly string[]; actorId: Id | null },
): Promise<RenameProblem | null> {
  const name = cleanUsername(raw);
  const problem = usernameProblem(name, opts.disallowed);
  return repos.transaction(async (r) => {
    const holder = await r.users.get(userId, { forUpdate: true });
    if (!holder || holder.status === "deleted" || holder.origin !== "local") return "gone";
    if (name === holder.username) return null;
    if (problem) return problem;
    // The exact name, then any lookalike: a member may change only the case of their own.
    for (const other of [await r.users.byUsername(name), await r.users.lookalike(name)])
      if (other && other.id !== userId) return "taken";
    await r.users.update(userId, { username: name });
    await r.audit.append({
      actorId: opts.actorId,
      action: "user.renamed",
      targetType: "user",
      targetId: String(userId),
      details: { from: holder.username, to: name },
    });
    return null;
  });
}

/**
 * Sets a member's e-mail address without the confirmation a member's own change needs. A change
 * the member had asked for and not confirmed is dropped.
 */
export async function setMemberEmail(
  repos: Repositories,
  userId: Id,
  raw: string,
  actorId: Id | null,
): Promise<"invalid" | "taken" | "gone" | null> {
  const email = raw.trim();
  if (emailProblem(email)) return "invalid";
  return repos.transaction(async (r) => {
    const holder = await r.users.get(userId, { forUpdate: true });
    if (!holder || holder.status === "deleted") return "gone";
    if (email === holder.email) return null;
    const other = await r.users.byEmail(email);
    if (other && other.id !== userId) return "taken";
    await r.users.update(userId, { email });
    await r.emailTokens.revoke(userId, "change-email", Date.now());
    await r.audit.append({
      actorId,
      action: "user.email-changed",
      targetType: "user",
      targetId: String(userId),
      details: {},
    });
    return null;
  });
}

/**
 * Switches an account off ("inactive": signed out everywhere, can't sign in, no link brings it
 * back) or on again. Only an active account is switched off, and never by its own member.
 * Returns whether anything changed.
 */
export async function setMemberActive(
  repos: Repositories,
  userId: Id,
  active: boolean,
  actorId: Id | null,
): Promise<boolean> {
  if (!active && actorId === userId) return false;
  return repos.transaction(async (r) => {
    const holder = await r.users.get(userId, { forUpdate: true });
    if (holder?.status !== (active ? "inactive" : "active")) return false;
    await r.users.update(userId, { status: active ? "active" : "inactive" });
    if (!active) await r.sessions.removeForUser(userId);
    await r.audit.append({
      actorId,
      action: active ? "user.reactivated" : "user.deactivated",
      targetType: "user",
      targetId: String(userId),
      details: {},
    });
    return true;
  });
}
