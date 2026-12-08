// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/packages: the extension list (ADR 0026): installed packages and themes, their kind,
// source and status. Packages follow the profile until an admin switches one (ADR 0019).
import { followsProfile } from "@postmodem/core";
import { fail } from "@sveltejs/kit";
import { requireAdmin } from "#lib/server/admin.ts";
import { listExtensions, resolveTheme, switchExtension } from "#lib/server/extensions.ts";
import { readerTheme } from "#lib/server/platform.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  requireAdmin(locals, url, "admin.packages");
  return {
    profile: locals.ctx.config.profile,
    followsProfile: followsProfile(locals.ctx.settings),
    extensions: listExtensions(locals.ctx, locals.locale),
  };
};

export const actions: Actions = {
  default: async ({ locals, url, request }) => {
    requireAdmin(locals, url, "admin.packages");
    const form = await request.formData();
    const key = form.get("id");
    const action = form.get("switch");
    if (typeof key !== "string" || (action !== "enable" && action !== "disable"))
      return fail(400, { error: true });
    if ((await switchExtension(locals.ctx, key, action === "enable", locals.user!.id)) !== "ok")
      return fail(400, { error: true });
    locals.themeId = resolveTheme(locals.ctx, locals.prefs.get(readerTheme));
    return { saved: true };
  },
};
