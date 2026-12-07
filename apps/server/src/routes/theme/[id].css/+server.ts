// SPDX-License-Identifier: AGPL-3.0-or-later
// Theme CSS generated from design tokens (DESIGN.md §7, layer 1).

import { THEMES, themeCss } from "@postmodem/ui";
import { error } from "@sveltejs/kit";
import { availableThemes } from "#lib/server/extensions.ts";
import type { RequestHandler } from "./$types";

const cache = new Map<string, string>();

export const GET: RequestHandler = ({ params, locals }) => {
  const theme = Object.hasOwn(THEMES, params.id) ? THEMES[params.id] : undefined;
  if (!theme || !availableThemes(locals.ctx).some((id) => id === theme.id)) error(404, "unknown theme");
  let css = cache.get(theme.id);
  if (!css) {
    css = themeCss(theme);
    cache.set(theme.id, css);
  }
  return new Response(css, {
    headers: { "content-type": "text/css; charset=utf-8", "cache-control": "no-cache" },
  });
};
