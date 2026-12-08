// SPDX-License-Identifier: AGPL-3.0-or-later
// phpBB2's faq.php and faq.php?mode=bbcode, so old links and bookmarks keep working (#148).
import { redirect } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) => {
  redirect(301, url.searchParams.get("mode") === "bbcode" ? "/faq/bbcode" : "/faq");
};
