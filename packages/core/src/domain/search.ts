// SPDX-License-Identifier: AGPL-3.0-or-later
// Search (M2 slice 6): what a query means. Words are folded like the index (foldForSearch),
// so diacritics don't matter; each matches as a prefix, and all of them must match unless the
// reader asks for any (ADR 0034).
import { foldForSearch } from "./names.ts";

export const SEARCH_TERMS_MAX = 8;
/** A search covers at most this many posts, the newest, as phpBB2's did. */
export const SEARCH_RESULTS_MAX = 1000;

/** The words of a query, folded, at least 2 characters, at most SEARCH_TERMS_MAX. */
export function searchTerms(q: string): string[] {
  const words = foldForSearch(q)
    .split(" ")
    .filter((w) => w.length >= 2);
  return [...new Set(words)].slice(0, SEARCH_TERMS_MAX);
}
