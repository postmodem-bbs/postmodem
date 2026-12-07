// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/packages: the extension list (ADR 0026): installed packages and themes, their kind,
// source and status. Packages follow the profile until an admin switches one (ADR 0019).
import { enabledPackagesSetting } from "@postmodem/core";
import { fail } from "@sveltejs/kit";
import { requireAdmin } from "#lib/server/admin.ts";
import { listExtensions, switchExtension } from "#lib/server/extensions.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = ({ locals, url }) => {
  requireAdmin(locals, url, "admin.packages");
  return {
    profile: locals.ctx.config.profile,
    followsProfile: locals.ctx.settings.get(enabledPackagesSetting) === null,
    extensions: listExtensions(locals.ctx),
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
    if (!(await switchExtension(locals.ctx, key, action === "enable", locals.user!.id)))
      return fail(400, { error: true });
    return { saved: true };
  },
};
