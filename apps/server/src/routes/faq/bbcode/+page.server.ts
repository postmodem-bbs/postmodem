// SPDX-License-Identifier: AGPL-3.0-or-later
// /faq/bbcode: phpBB2's faq.php?mode=bbcode, built from the renderer's tags (ADR 0029), each
// example rendered by the board's renderer for this reader.
import { translator } from "@postmodem/i18n";
import { guideEntries } from "#lib/server/bbcode-guide.ts";
import { readerOf } from "#lib/server/reader.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, url }) => {
  const reader = readerOf(locals);
  return {
    tags: await Promise.all(
      guideEntries(translator(locals.locale), url.origin).map(async (e) => ({
        ...e,
        html: await locals.ctx.renderer.preview(e.source, reader),
      })),
    ),
  };
};
