// SPDX-License-Identifier: AGPL-3.0-or-later
// Theme CSS generated from design tokens (DESIGN.md §7, layer 1). Only enabled themes are
// served. Browsers keep a stylesheet for a minute, then revalidate it against its ETag, so a
// theme an admin disables stops being served soon without every page re-downloading the CSS.
import { createHash } from "node:crypto";
import { THEMES, themeCss } from "@postmodem/ui";
import { error } from "@sveltejs/kit";
import { availableThemes } from "#lib/server/extensions.ts";
import type { RequestHandler } from "./$types";

const cache = new Map<string, { css: string; etag: string }>();

export const GET: RequestHandler = ({ params, locals, request }) => {
  const theme = Object.hasOwn(THEMES, params.id) ? THEMES[params.id] : undefined;
  if (!theme || !availableThemes(locals.ctx).some((id) => id === theme.id)) error(404, "unknown theme");
  let entry = cache.get(theme.id);
  if (!entry) {
    const css = themeCss(theme);
    entry = { css, etag: `"${createHash("sha256").update(css).digest("base64url").slice(0, 22)}"` };
    cache.set(theme.id, entry);
  }
  const headers = { etag: entry.etag, "cache-control": "public, max-age=60" };
  const match = request.headers.get("if-none-match");
  if (match?.split(",").some((tag) => tag.trim().replace(/^W\//, "") === entry.etag))
    return new Response(null, { status: 304, headers });
  return new Response(entry.css, { headers: { ...headers, "content-type": "text/css; charset=utf-8" } });
};
