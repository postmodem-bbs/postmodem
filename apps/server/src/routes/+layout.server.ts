// SPDX-License-Identifier: AGPL-3.0-or-later
import { boardName, registrationOpen, urlStyle } from "@postmodem/core";
import { availableThemes } from "#lib/server/extensions.ts";
import { headerCounts } from "#lib/server/header.ts";
import { readerTheme } from "#lib/server/platform.ts";
import { missingRequired } from "#lib/server/profile-fields.ts";
import { themeName } from "#lib/server/theme-bundles.ts";
import type { LayoutServerLoad } from "./$types";

export const load: LayoutServerLoad = async ({ locals, url }) => {
  const { config, settings } = locals.ctx;
  const themes = availableThemes(locals.ctx).map((theme) => ({
    id: theme.id,
    name: themeName(theme, locals.locale),
  }));
  const theme = locals.prefs.get(readerTheme);
  return {
    locale: locals.locale,
    dates: locals.dates,
    availableThemes: themes,
    theme: theme === "board" || themes.some(({ id }) => id === theme) ? theme : "",
    colorScheme: locals.colorScheme,
    boardName: settings.get(boardName),
    version: config.version,
    // ADR 0010: every page links to the exact source of what is running.
    sourceUrl:
      config.sourceUrl ??
      `https://github.com/postmodem-bbs/postmodem/tree/${config.revision === "unknown" ? "main" : config.revision}`,
    returnTo: url.pathname + url.search,
    user: locals.user ? { id: locals.user.id, username: locals.user.username } : null,
    registrationOpen: settings.get(registrationOpen),
    urlStyle: settings.get(urlStyle),
    ...(await headerCounts(locals)),
    isAdmin: !!locals.user && locals.perms.can("admin.access", null),
    // Required profile fields the member hasn't filled in (#150): asked on every page until they do.
    missingFields: locals.user ? await missingRequired(locals.ctx, locals.user.id, locals.locale) : [],
  };
};
