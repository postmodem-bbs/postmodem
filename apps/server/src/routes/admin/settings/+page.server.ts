// SPDX-License-Identifier: AGPL-3.0-or-later
// /admin/settings: the board settings people actually change, as a form. Values are checked
// by each setting's own schema (core settings.ts); running replicas pick changes up within
// seconds, as with `postmodem settings set`.
import {
  boardDateFormat,
  boardTimeZone,
  DATE_FORMATS,
  defaultTheme,
  MINIMUM_AGES,
  minimumAge,
  TIME_ZONES,
} from "@postmodem/core";
import { fail } from "@sveltejs/kit";
import { formatDateTime } from "#lib/format.ts";
import { adminAudit, requireAdmin } from "#lib/server/admin.ts";
import { availableThemes } from "#lib/server/extensions.ts";
import { postedValue, saveSetting } from "#lib/server/settings-form.ts";
import { themeName } from "#lib/server/theme-bundles.ts";
import type { Actions, PageServerLoad } from "./$types";

type Field =
  | { key: string; type: "text" | "textarea" | "number" | "boolean" | "list" }
  /** `numeric`: the setting is a number, though the form offers a choice. */
  | { key: string; type: "select"; options: string[]; numeric?: true };

/** Grouped as the page shows them; labels are `setting-<key with dots as dashes>`. */
const GROUPS: { label: string; fields: Field[] }[] = [
  {
    label: "admin-settings-board",
    fields: [
      { key: "core.board.name", type: "text" },
      { key: "core.board.description", type: "text" },
      { key: "core.board.defaultLocale", type: "select", options: ["en", "pl"] },
      { key: defaultTheme.key, type: "select", options: [] },
      { key: boardTimeZone.key, type: "select", options: [...TIME_ZONES] },
      { key: boardDateFormat.key, type: "select", options: [...DATE_FORMATS] },
      { key: "core.urls.style", type: "select", options: ["classic", "numbered", "slug"] },
      { key: "core.board.privacy", type: "textarea" },
      { key: "core.accounts.deletedPosts", type: "select", options: ["keep", "remove"] },
      { key: "core.notify.digestHour", type: "number" },
      { key: "core.email.members", type: "boolean" },
      { key: "core.email.massPerMinute", type: "number" },
    ],
  },
  {
    label: "admin-settings-registration",
    fields: [
      { key: "core.registration.open", type: "boolean" },
      { key: "core.registration.inviteOnly", type: "boolean" },
      { key: "core.registration.verifyEmail", type: "boolean" },
      { key: "core.registration.rules", type: "textarea" },
      { key: "core.registration.rulesVersion", type: "number" },
      { key: minimumAge.key, type: "select", options: MINIMUM_AGES.map(String), numeric: true },
      { key: "core.registration.disallowedUsernames", type: "list" },
    ],
  },
  {
    label: "admin-settings-avatars",
    fields: [
      { key: "core.avatars.upload", type: "boolean" },
      { key: "core.avatars.remote", type: "boolean" },
      { key: "core.avatars.gallery", type: "boolean" },
      { key: "core.avatars.maxBytes", type: "number" },
      { key: "core.avatars.maxWidth", type: "number" },
      { key: "core.avatars.maxHeight", type: "number" },
    ],
  },
  {
    label: "admin-settings-signatures",
    fields: [
      { key: "core.signatures.allow", type: "boolean" },
      { key: "core.signatures.maxLength", type: "number" },
    ],
  },
  {
    label: "admin-settings-posting",
    fields: [
      { key: "core.posting.floodSeconds", type: "number" },
      { key: "core.posting.perHour", type: "number" },
      { key: "core.posting.maxLength", type: "number" },
      { key: "core.polls.maxOptions", type: "number" },
      { key: "core.newMembers.posts", type: "number" },
      { key: "core.pm.inboxLimit", type: "number" },
      { key: "core.search.perMinute", type: "number" },
      { key: "core.memberlist.guests", type: "boolean" },
    ],
  },
];

export const load: PageServerLoad = ({ locals, url }) => {
  requireAdmin(locals, url, "admin.config");
  const { settings } = locals.ctx;
  // Date formats are listed as an example date, in the board's own time zone.
  const now = Date.now();
  const dateLabels = Object.fromEntries(
    DATE_FORMATS.map((style) => [
      style,
      formatDateTime(now, { locale: locals.locale, timeZone: settings.get(boardTimeZone), style }),
    ]),
  );
  return {
    dateLabels,
    themeLabels: Object.fromEntries(
      availableThemes(locals.ctx).map((theme) => [theme.id, themeName(theme, locals.locale)]),
    ),
    groups: GROUPS.map((g) => ({
      label: g.label,
      fields: g.fields
        .filter((f) => settings.definition(f.key))
        .map((f) => {
          const value = settings.get(settings.definition(f.key)!);
          if (f.key === defaultTheme.key) {
            const themes = availableThemes(locals.ctx);
            const options = themes.map(({ id }) => id);
            return {
              key: f.key,
              type: "select" as const,
              options,
              value: options.some((id) => id === value) ? value : "",
            };
          }
          if (f.type === "select") return { ...f, value: String(value) };
          return { ...f, value: f.type === "list" ? (value as string[]).join("\n") : value };
        }),
    })),
  };
};

export const actions: Actions = {
  default: async ({ locals, url, request }) => {
    requireAdmin(locals, url, "admin.config");
    const { settings } = locals.ctx;
    // Compare against what is stored, not this process's copy: another replica may have saved
    // a change it hasn't read yet, and an unchanged-looking value would then not be written
    // (AGENTS.md, "Code that runs on every request": several replicas share one database).
    await settings.reload();
    const form = await request.formData();
    const errors: Record<string, string> = {};
    const changed: string[] = [];
    for (const f of GROUPS.flatMap((g) => g.fields)) {
      const def = settings.definition(f.key);
      if (!def) continue;
      const raw = form.get(f.key);
      if (raw === null && f.type !== "boolean") continue;
      const value = postedValue(f.type === "select" && f.numeric ? "number" : f.type, raw);
      if (f.key === defaultTheme.key && value === "") continue;
      if (f.key === defaultTheme.key && !availableThemes(locals.ctx).some(({ id }) => id === value)) {
        errors[f.key] = "invalid";
        continue;
      }
      const result = await saveSetting(settings, def, value);
      if (result === "changed") changed.push(f.key);
      if (result === "invalid") errors[f.key] = "invalid";
    }
    if (changed.length) await adminAudit(locals, "settings.changed", "settings", "", { keys: changed });
    if (Object.keys(errors).length) return fail(400, { errors, saved: changed.length });
    return { saved: changed.length };
  },
};
