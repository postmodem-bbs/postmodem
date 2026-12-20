// SPDX-License-Identifier: AGPL-3.0-or-later
// The header's counts: with every page (the root layout), and alone when something changes while
// a page is open (/x/header).
import { forRequest } from "#lib/server/packages.ts";

export async function headerCounts(locals: App.Locals) {
  return {
    // Packages' header links (e.g. the reports queue with its count).
    headerBadges: locals.user ? await forRequest(locals).slot("header.badges") : [],
    unreadMessages: locals.user ? await locals.ctx.db.repos.messages.unreadCount(locals.user.id) : 0,
  };
}
