// SPDX-License-Identifier: AGPL-3.0-or-later
// /memberlist.php — phpBB2's member list (M2 slice 6, #144):
// ?mode=joined|username|posts|topten|<field key>&order=ASC|DESC&start=N.
// Columns of profile fields the viewer may read for everyone sort too (`canSortBy`). phpBB2's
// location and website modes are the ready-made fields now. Its email mode isn't offered:
// addresses aren't shown in the list (#132, #134), and an order by them would give them away,
// so an old email link gets the default order.
import { canSortBy, type MemberFieldSort, memberlistForGuests, sortColumn } from "@postmodem/core";
import { error } from "@sveltejs/kit";
import { normaliseStart } from "#lib/pagination.ts";
import { fieldTitle, shownFields } from "#lib/server/profile-fields.ts";
import type { PageServerLoad } from "./$types";

const PER_PAGE = 50;
/** phpBB2's "Top 10 posters". */
const TOP = 10;
const MODES = ["joined", "username", "posts", "topten"] as const;
/** phpBB2's modes for what are profile fields now (ADR 0027). */
const FIELD_MODES: Record<string, string> = { location: "custom.from", website: "custom.website" };

export const load: PageServerLoad = async ({ url, locals }) => {
  if (!locals.user && !locals.ctx.settings.get(memberlistForGuests)) error(403, "Forbidden");
  // The profile fields the board shows as columns (#150): "From" on a new board.
  const columns = locals.ctx.profileFields.list.filter((f) => f.placements.includes("memberlist"));
  const sortable = new Set(columns.filter((f) => canSortBy(f, locals.perms)).map((f) => f.key));

  const asked = url.searchParams.get("mode") ?? "";
  const fieldKey = FIELD_MODES[asked] ?? asked;
  const field = sortable.has(fieldKey) ? columns.find((f) => f.key === fieldKey) : undefined;
  const mode = field?.key ?? MODES.find((m) => m === asked) ?? "joined";
  const top = mode === "topten";
  const order =
    top ||
    url.searchParams.get("order")?.toLowerCase() === "desc" ||
    (!url.searchParams.get("order") && mode === "posts")
      ? "desc"
      : "asc";
  const start = top ? 0 : normaliseStart(url.searchParams.get("start"), PER_PAGE, Number.MAX_SAFE_INTEGER);
  const sort: "joined" | "username" | "posts" | MemberFieldSort = field
    ? { field: field.key, column: sortColumn(field)! }
    : top
      ? "posts"
      : (mode as "joined" | "username" | "posts");
  const perPage = top ? TOP : PER_PAGE;
  const page = await locals.ctx.db.repos.users.list({
    sort,
    order,
    page: { page: start / perPage + 1, perPage },
  });
  const values = await shownFields(locals, page.items, "memberlist");
  return {
    columns: columns.map((f) => ({
      key: f.key,
      title: fieldTitle(f, locals.locale),
      sortable: sortable.has(f.key),
    })),
    mode,
    order,
    start,
    perPage,
    // Top posters is one short page: the count above the table stays the board's.
    total: page.total,
    shown: top ? page.items.length : page.total,
    members: page.items.map((u) => ({
      ref: { id: u.id, slug: u.slug },
      name: u.username,
      joined: u.createdAt,
      posts: u.postCount,
      fields: Object.fromEntries((values.get(u.id) ?? []).map((f) => [f.key, f])),
    })),
  };
};
