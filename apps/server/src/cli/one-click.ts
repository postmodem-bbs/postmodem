// SPDX-License-Identifier: AGPL-3.0-or-later
// One-click unsubscribe (RFC 8058, #146). Mail providers post to the link without an Origin header,
// and SvelteKit refuses such form posts as possibly forged. For this one address it gets the board's
// own origin. Nothing is lost: the token in the link is what authorises the request, no cookie is
// used, and browsers always say where a form was posted from.
import type { IncomingMessage } from "node:http";
import { UNSUBSCRIBE_PATH } from "../lib/server/unsubscribe.ts";

export function admitOneClick(req: Pick<IncomingMessage, "method" | "url" | "headers">, origin: string) {
  if (req.method !== "POST" || req.headers.origin !== undefined) return;
  if (req.url?.split("?", 1)[0] === UNSUBSCRIBE_PATH) req.headers.origin = origin;
}
