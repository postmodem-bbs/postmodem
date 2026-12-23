// SPDX-License-Identifier: AGPL-3.0-or-later
// /groupcp.php: phpBB2's group control panel (#141), at its old address: the list of groups, and
// with ?g=N one group, its members (&start=N) and, for its moderators, the requests to join.
// The rules are in the core (domain/groups.ts); this only asks them and shows the answer.
import {
  addToGroup,
  answerRequest,
  type GroupResult,
  joinGroup,
  leaveGroup,
  mayGroup,
  memberlistForGuests,
  removeFromGroup,
  type User,
} from "@postmodem/core";
import { error, fail, redirect } from "@sveltejs/kit";
import { normaliseStart } from "#lib/pagination.ts";
import { adminAudit } from "#lib/server/admin.ts";
import { groupAnswered, groupRequested } from "#lib/server/notifications.ts";
import type { Actions, PageServerLoad, RequestEvent } from "./$types";

const PER_PAGE = 50;
/** Requests and moderators shown at once; the next requests move up as these are answered. */
const AT_ONCE = 50;

const groupId = (url: URL) => {
  const g = url.searchParams.get("g") ?? "";
  return /^\d{1,15}$/.test(g) ? Number(g) : 0;
};
const person = (u: User) => ({ ref: { id: u.id, slug: u.slug }, name: u.username });

export const load: PageServerLoad = async ({ url, locals }) => {
  // Lists of members are for guests only where the member list is.
  if (!locals.user && !locals.ctx.settings.get(memberlistForGuests)) error(403, "Forbidden");
  const { repos } = locals.ctx.db;
  const { perms, user } = locals;
  const mine = new Map((user ? await repos.groups.membershipsOf(user.id) : []).map((m) => [m.groupId, m]));

  if (!url.searchParams.has("g")) {
    const counts = await repos.groups.counts();
    const groups = (await repos.groups.all())
      .filter((g) => mayGroup.see(perms, g, mine.get(g.id)))
      .map((g) => {
        const m = mine.get(g.id);
        return {
          id: g.id,
          name: g.name,
          description: g.description,
          kind: g.kind,
          members: counts.get(g.id)?.members ?? 0,
          requests: mayGroup.moderate(perms, g, m) ? (counts.get(g.id)?.pending ?? 0) : 0,
          mine: m ? (m.pending ? "pending" : m.role) : null,
        };
      });
    return { group: null, groups };
  }

  const group = await repos.groups.get(groupId(url));
  const m = group && mine.get(group.id);
  if (!group || !mayGroup.see(perms, group, m)) error(404, "Not found");
  const manages = mayGroup.moderate(perms, group, m);
  const start = normaliseStart(url.searchParams.get("start"), PER_PAGE, Number.MAX_SAFE_INTEGER);
  const first = { page: 1, perPage: AT_ONCE };
  const [moderators, members, requests] = await Promise.all([
    repos.groups.roster(group.id, { pending: false, role: "moderator" }, first),
    repos.groups.roster(
      group.id,
      { pending: false, role: "member" },
      { page: start / PER_PAGE + 1, perPage: PER_PAGE },
    ),
    manages ? repos.groups.roster(group.id, { pending: true }, first) : null,
  ]);
  return {
    groups: null,
    group: {
      id: group.id,
      name: group.name,
      description: group.description,
      kind: group.kind,
      mine: m ? (m.pending ? "pending" : m.role) : null,
      manages,
      removesModerators: mayGroup.remove(perms, { role: "moderator" }),
      moderators: moderators.items.map((x) => person(x.user)),
      members: members.items.map((x) => person(x.user)),
      total: members.total,
      start,
      perPage: PER_PAGE,
      requests: requests?.items.map((x) => person(x.user)) ?? [],
      moreRequests: requests ? requests.total - requests.items.length : 0,
    },
  };
};

const STATUS = {
  "sign-in": 401,
  "not-found": 404,
  forbidden: 403,
  already: 409,
  "not-member": 409,
  user: 400,
  "last-admin": 409,
} as const;

/** Guests sign in first, and a group nobody may know about is a plain 404. */
function refuse(event: RequestEvent, r: Extract<GroupResult, { ok: false }>, username?: string) {
  if (!event.locals.user)
    redirect(303, `/login.php?redirect=${encodeURIComponent(`/groupcp.php?g=${groupId(event.url)}`)}`);
  if (r.problem === "not-found") error(404, "Not found");
  return fail(STATUS[r.problem], { error: r.problem, username });
}

async function answer(event: RequestEvent, accept: boolean) {
  const { locals, url, request } = event;
  const userId = Number((await request.formData()).get("user")) || 0;
  const r = await answerRequest(locals.ctx.db.repos, locals.perms, locals.user, {
    groupId: groupId(url),
    userId,
    accept,
  });
  if (!r.ok) return refuse(event, r);
  const verb = accept ? "accepted" : "refused";
  await adminAudit(locals, `group.request_${verb}`, "group", r.group.id, { userId });
  await groupAnswered(locals.ctx, r.group, r.user, verb);
  return { done: verb, name: r.user.username };
}

export const actions: Actions = {
  join: async (event) => {
    const { ctx, perms, user } = event.locals;
    const r = await joinGroup(ctx.db.repos, perms, user, groupId(event.url));
    if (!r.ok) return refuse(event, r);
    if (r.membership.pending) await groupRequested(ctx, r.group, r.user);
    return { done: r.membership.pending ? "requested" : "joined", name: r.user.username };
  },
  leave: async (event) => {
    const r = await leaveGroup(event.locals.ctx.db.repos, event.locals.user, groupId(event.url));
    if (!r.ok) return refuse(event, r);
    // The page of a hidden group is gone for someone who left it.
    if (r.group.kind === "hidden") redirect(303, "/groupcp.php");
    return { done: r.membership.pending ? "withdrawn" : "left", name: r.user.username };
  },
  accept: (event) => answer(event, true),
  refuse: (event) => answer(event, false),
  add: async (event) => {
    const { locals, url, request } = event;
    const username = String((await request.formData()).get("username") ?? "").slice(0, 100);
    const r = await addToGroup(locals.ctx.db.repos, locals.perms, locals.user, {
      groupId: groupId(url),
      username,
    });
    if (!r.ok) return refuse(event, r, username);
    await adminAudit(locals, "group.member_added", "group", r.group.id, {
      userId: r.user.id,
      role: "member",
    });
    if (r.user.id !== locals.user?.id) await groupAnswered(locals.ctx, r.group, r.user, "added");
    return { done: "added", name: r.user.username };
  },
  remove: async (event) => {
    const { locals, url, request } = event;
    const userId = Number((await request.formData()).get("user")) || 0;
    const r = await removeFromGroup(locals.ctx.db.repos, locals.perms, locals.user, {
      groupId: groupId(url),
      userId,
    });
    if (!r.ok) return refuse(event, r);
    await adminAudit(locals, "group.member_removed", "group", r.group.id, { userId });
    // A moderator who removed themself from a hidden group can't see it any more.
    if (r.group.kind === "hidden" && userId === locals.user?.id) redirect(303, "/groupcp.php");
    return { done: "removed", name: r.user.username };
  },
};
