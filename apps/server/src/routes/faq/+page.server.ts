// SPDX-License-Identifier: AGPL-3.0-or-later
// /faq: phpBB2's faq.php. The questions and answers are the board's own (ADR 0029): built-in
// ones until its admins change them at /admin/faq.
import { faqForReader } from "#lib/server/faq.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals }) => ({
  entries: await faqForReader(locals),
  canEdit: locals.perms.can("admin.access", null) && locals.perms.can("admin.config", null),
});
