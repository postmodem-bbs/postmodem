// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { postStats } from "./profile.ts";

const DAY = 86_400_000;

describe("postStats", () => {
  it("gives the share of all posts and posts a day", () => {
    expect(postStats(25, 200, 0, 50 * DAY)).toEqual({ share: 12.5, perDay: 0.5 });
  });
  it("counts a first day as a whole day", () => {
    expect(postStats(3, 10, 1000, 1000 + 60_000)).toEqual({ share: 30, perDay: 3 });
  });
  it("is zero on a board with no posts the viewer can read", () => {
    expect(postStats(0, 0, 0, 10 * DAY)).toEqual({ share: 0, perDay: 0 });
  });
  it("caps the share when the member wrote in forums the viewer can't read", () => {
    expect(postStats(40, 10, 0, 10 * DAY).share).toBe(100);
  });
});
