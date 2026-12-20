// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/packages/<key>: an enabled package's settings as a form (PLATFORM-SERVICES §3, #126).
// A disabled package keeps its stored settings, but has no page to change them on.
import { error, fail } from "@sveltejs/kit";
import { adminAudit, requireAdmin } from "#lib/server/admin.ts";
import { postedValue, saveSetting, settingField } from "#lib/server/settings-form.ts";
import type { Actions, PageServerLoad } from "./$types";

/** The package, if it is on and has settings; read afresh, as another replica may have changed it. */
async function configurable(locals: App.Locals, key: string) {
  const { packages, settings } = locals.ctx;
  await settings.reload();
  const found = packages.installed.find((p) => p.key === key);
  if (!found?.settings?.length || !packages.isEnabled(key)) error(404, "Not found");
  return { name: found.name, description: found.description, defs: found.settings };
}

export const load: PageServerLoad = async ({ locals, url, params }) => {
  requireAdmin(locals, url, "admin.packages");
  const { name, description, defs } = await configurable(locals, params.key);
  return {
    name,
    description,
    fields: defs.map((def) => ({
      ...settingField(def),
      value: locals.ctx.settings.get(def) as string | number | boolean,
    })),
  };
};

export const actions: Actions = {
  default: async ({ locals, url, params, request }) => {
    requireAdmin(locals, url, "admin.packages");
    const { defs } = await configurable(locals, params.key);
    const form = await request.formData();
    const errors: string[] = [];
    const changed: string[] = [];
    for (const def of defs) {
      const { type } = settingField(def);
      const raw = form.get(def.key);
      // An unticked checkbox isn't posted; any other missing field wasn't on the form.
      if (raw === null && type !== "boolean") continue;
      const result = await saveSetting(locals.ctx.settings, def, postedValue(type, raw));
      if (result === "changed") changed.push(def.key);
      if (result === "invalid") errors.push(def.key);
    }
    if (changed.length)
      await adminAudit(locals, "settings.changed", "package", params.key, { keys: changed });
    // What was typed into a refused field goes back into it.
    if (errors.length)
      return fail(400, { errors, typed: Object.fromEntries(errors.map((k) => [k, String(form.get(k))])) });
    return { saved: changed.length };
  },
};
