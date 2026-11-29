// SPDX-License-Identifier: AGPL-3.0-or-later
// The numbers under a profile's post count, as phpBB2's viewprofile had them: the member's
// share of the board's posts and how many they write a day.

const DAY_MS = 86_400_000;

/**
 * `total` is the posts the viewer can read. A member's own count also holds posts in forums
 * the viewer can't see, so the share is capped at 100%. A member who joined today counts one day.
 */
export function postStats(posts: number, total: number, joined: number, now: number) {
  const days = Math.max(1, (now - joined) / DAY_MS);
  return {
    share: total > 0 ? Math.min(100, (posts / total) * 100) : 0,
    perDay: posts / days,
  };
}
