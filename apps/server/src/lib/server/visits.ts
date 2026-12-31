// SPDX-License-Identifier: AGPL-3.0-or-later
// Which requests are part of a member's visit (#143, ADR 0034). "New posts since your last visit"
// counts from the last page the member opened, so only opening a page starts or continues a visit.
// An open tab asks for things by itself, also at night: its header counts (/x/header), its event
// stream again after a restart (/x/stream), pictures and styles. If those counted, the posts
// written before them would never be listed as new.
import type { RequestEvent } from "@sveltejs/kit";

/** Everything packages' and the board's own scripts call. */
const SCRIPT_ROUTES = "/x/";
/**
 * The other routes that answer with something else than a page: files, suggestions while typing,
 * and forms and old addresses that only send the reader on to a page, which then counts.
 * visits.test.ts fails when a route is missing here.
 */
const NOT_PAGES: ReadonlySet<string> = new Set([
  "/account/export",
  "/admin/client-address",
  "/admin/smilies/export",
  "/avatars/[...path]",
  "/faq.php",
  "/mentions",
  "/preferences",
  "/profile.php",
  "/ranks/[...path]",
  "/smilies/[...file]",
  "/theme/[id].css",
  "/unread",
  "/watch",
]);

/** A browser that says it only reads ahead is believed; nothing depends on it saying so. */
export const readsAhead = ({ headers }: Request) =>
  /prefetch/i.test(headers.get("sec-purpose") ?? headers.get("purpose") ?? "");

/**
 * Whether this request opens a page. Decided by the route, before the page is made, because the
 * first page of a visit already shows what is new since the last one. Who's online asks something
 * else, which page the visitor was served, and only after it was made (isPageView in online.ts,
 * ADR 0033): a form post, a refused page or a redirect continues a visit, but is no place to be.
 */
export function opensPage({ route, request }: Pick<RequestEvent, "route" | "request">): boolean {
  if (route.id === null || route.id.startsWith(SCRIPT_ROUTES) || NOT_PAGES.has(route.id)) return false;
  return !readsAhead(request);
}
