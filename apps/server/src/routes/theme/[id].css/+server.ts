// SPDX-License-Identifier: AGPL-3.0-or-later
// Theme CSS generated from design tokens (DESIGN.md §7, layer 1). Only enabled themes are
// served. Browsers keep a stylesheet for a minute, then revalidate it against its ETag, so a
// theme an admin disables stops being served soon without every page re-downloading the CSS.
import { createHash } from "node:crypto";
import { themeCss } from "@postmodem/ui";
import { error } from "@sveltejs/kit";
import { availableThemes } from "#lib/server/extensions.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ params, locals, request }) => {
  const theme = availableThemes(locals.ctx).find(({ id }) => id === params.id);
  if (!theme) error(404, "unknown theme");
  const css = `${themeCss(theme)}\n${theme.extraCss}`;
  const etag = `"${createHash("sha256").update(css).digest("base64url").slice(0, 22)}"`;
  const headers = { etag, "cache-control": "public, max-age=60" };
  const match = request.headers.get("if-none-match");
  if (match?.split(",").some((tag) => tag.trim().replace(/^W\//, "") === etag))
    return new Response(null, { status: 304, headers });
  return new Response(css, { headers: { ...headers, "content-type": "text/css; charset=utf-8" } });
};
