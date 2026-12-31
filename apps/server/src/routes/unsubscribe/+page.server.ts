// SPDX-License-Identifier: AGPL-3.0-or-later
// /unsubscribe?token=… stops the e-mails administrators send to many members (#146, ADR 0036),
// without signing in. Opening the link only shows a button, so mail scanners that follow links
// unsubscribe nobody; the button and mail programs' one-click (RFC 8058) post. The page never says
// whose link it is, and the answer is the same for an account that is gone.
import { fail } from "@sveltejs/kit";
import { unsubscribe, unsubscribeMember } from "#lib/server/unsubscribe.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ url, locals, setHeaders }) => {
  setHeaders({ "cache-control": "no-store", "x-robots-tag": "noindex" });
  return { valid: unsubscribeMember(locals.ctx.config, url.searchParams.get("token")) !== null };
};

export const actions: Actions = {
  default: async ({ url, locals }) => {
    const { ctx } = locals;
    const userId = unsubscribeMember(ctx.config, url.searchParams.get("token"));
    if (userId === null) return fail(400, { done: false });
    await unsubscribe(ctx.db.repos, userId);
    return { done: true };
  },
};
