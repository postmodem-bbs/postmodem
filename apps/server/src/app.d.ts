// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Permissions, Place, PreferenceView, RequestContext, Session, User } from "@postmodem/core";
import type { SupportedLocale } from "@postmodem/i18n";
import type { AppContext } from "#lib/server/bootstrap.ts";
import type { Urls } from "#lib/urls.ts";

declare global {
  namespace App {
    interface Locals {
      ctx: AppContext;
      /** The signed-in user and their session, or null for guests. */
      user: User | null;
      session: Session | null;
      /** What the current viewer may do. */
      perms: Permissions;
      locale: SupportedLocale;
      requestContext: RequestContext;
      /** Which forum or topic this page is, set once its `load` let the reader in (who's online). */
      place?: Place;
      themeId: string;
      colorScheme: "light" | "dark" | "system";
      /** How this reader sees dates: their time zone and date format, else the board's (#129). */
      dates: import("#lib/format.ts").DateFormat;
      /** The reader's preferences (platform service): stored for members, a cookie for guests. */
      prefs: PreferenceView;
      /** Link builder in the board's URL style (ADR 0012). */
      urls: Urls;
    }
  }
}
