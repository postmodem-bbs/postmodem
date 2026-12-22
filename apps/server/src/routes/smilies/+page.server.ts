// SPDX-License-Identifier: AGPL-3.0-or-later
// /smilies: every smiley with its codes (#139), phpBB2's posting.php?mode=smilies. The editor's
// "More smilies" reads the same list.
import { shownSmilies } from "#lib/server/smilies.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals }) => {
  await locals.ctx.smilies.ready();
  return { smilies: shownSmilies(locals.ctx.smilies.list) };
};
