// SPDX-License-Identifier: AGPL-3.0-or-later
// Every shipped theme must meet WCAG 2.2 AA contrast in both light and dark variants.
import { describe, expect, it } from "vitest";
import { contrast } from "./contrast.ts";
import { themeContrastFailures } from "./theme-checks.ts";
import { THEMES } from "./themes.ts";
import { themeCss } from "./tokens.ts";

describe.each(Object.values(THEMES))("theme $name", (theme) => {
  it("meets contrast thresholds in both variants", () => {
    expect(themeContrastFailures(theme)).toEqual([]);
  });

  it("generates CSS with light, OS-dark and forced-dark blocks", () => {
    const css = themeCss(theme);
    expect(css).toContain("--pm-color-text-muted:");
    expect(css).toContain("--pm-bb-darkred:");
    expect(css).toContain("@media (prefers-color-scheme: dark)");
    expect(css).toContain(':root:not([data-theme="light"])');
    expect(css).toContain(':root[data-theme="dark"]');
  });
});

it("computes known contrast ratios", () => {
  expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
  expect(contrast("#777777", "#ffffff")).toBeCloseTo(4.48, 2);
});
