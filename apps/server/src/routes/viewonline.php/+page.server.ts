// SPDX-License-Identifier: AGPL-3.0-or-later
// /viewonline.php — who is online and where (#142, ADR 0033), at phpBB2's address in every URL
// style: ?start=N. Open to guests, as in phpBB2, whatever core.memberlist.guests says. Other
// parameters, such as an old sid=, mean nothing.
import { loadOnlinePage } from "#lib/server/board.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, locals, setHeaders }) => {
  // Who reads what right now is nothing for a search engine to keep.
  setHeaders({ "x-robots-tag": "noindex" });
  return loadOnlinePage(
    locals.ctx.db.repos,
    locals.perms,
    url.searchParams.get("start"),
    locals.ctx.censor.text,
  );
};
