// SPDX-License-Identifier: AGPL-3.0-or-later
// GET /mentions?q=: the members whose names start so, for the post editor's suggestions
// (ADR 0032). It tells no more than the member list, so it is open to the same readers.
import { memberlistForGuests } from "@postmodem/core";
import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

const MOST = 6;

export const GET: RequestHandler = async ({ url, locals }) => {
  if (!locals.user && !locals.ctx.settings.get(memberlistForGuests)) error(403, "Forbidden");
  const q = url.searchParams.get("q") ?? "";
  const members = q.length > 60 ? [] : await locals.ctx.db.repos.users.named(q, MOST);
  return json(
    { names: members.map((u) => u.username) },
    { headers: { "cache-control": "private, no-store" } },
  );
};
