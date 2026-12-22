// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/smilies/export: the board's smilies as a phpBB2 pack, smilies.pak with its images (#139).
import { requireAdmin } from "#lib/server/admin.ts";
import { exportPack } from "#lib/server/smiley-packs.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals, url }) => {
  requireAdmin(locals, url, "admin.config");
  const { config, db } = locals.ctx;
  const bytes = await exportPack(config.dataDir, await db.repos.smilies.all());
  return new Response(new Uint8Array(bytes), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": 'attachment; filename="smilies.zip"',
      "cache-control": "private, no-store",
    },
  });
};
