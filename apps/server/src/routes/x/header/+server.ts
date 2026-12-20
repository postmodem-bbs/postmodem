// SPDX-License-Identifier: AGPL-3.0-or-later
// GET /x/header: the reader's header counts, for an open page that hears of a change (lib/live.ts).
import { json } from "@sveltejs/kit";
import { headerCounts } from "#lib/server/header.ts";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ locals }) =>
  json(await headerCounts(locals), { headers: { "cache-control": "private, no-store" } });
