// SPDX-License-Identifier: AGPL-3.0-or-later
// /release-notes — what changed in each version (ADR 0025, #175), from the CHANGELOG.md this
// build carries, so a board shows the notes of the version it runs.
import { RELEASES } from "#lib/server/release-notes.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = () => ({ releases: RELEASES });
