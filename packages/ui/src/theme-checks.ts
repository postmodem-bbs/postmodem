// SPDX-License-Identifier: AGPL-3.0-or-later
import { contrast } from "./contrast.ts";
import { BB_COLORS, type ColorToken, type Theme } from "./tokens.ts";

const TEXT_PAIRS: [ColorToken, ColorToken][] = [
  ["text", "bg"],
  ["text", "surface"],
  ["text", "surfaceAlt"],
  ["textMuted", "surface"],
  ["textMuted", "surfaceAlt"],
  ["link", "surface"],
  ["link", "surfaceAlt"],
  ["linkHover", "surface"],
  ["linkHover", "surfaceAlt"],
  // Header bars, and the links on them (site header, category titles), use headerText.
  ["headerText", "headerBg"],
  ["danger", "surface"],
  ["danger", "bg"],
  // Form controls: typed text, secondary and danger button labels.
  ["text", "controlBg"],
  ["textMuted", "controlBg"],
  ["danger", "controlBg"],
];
// Non-text UI (focus ring, borders that convey state) needs 3:1.
const UI_PAIRS: [ColorToken, ColorToken][] = [
  ["focus", "bg"],
  ["focus", "surface"],
  ["focus", "surfaceAlt"],
  ["focus", "controlBg"],
  // A control's boundary and a checked box must stand out from the control and the page.
  ["controlBorder", "controlBg"],
  ["controlBorder", "bg"],
  ["controlBorder", "surface"],
  ["controlBorder", "surfaceAlt"],
  ["accent", "controlBg"],
  ["accent", "bg"],
  ["accent", "surface"],
  ["accent", "surfaceAlt"],
];

export function themeContrastFailures(theme: Theme) {
  return (["light", "dark"] as const).flatMap((variant) => {
    const p = theme[variant];
    const checks: [string, string, string, number][] = [
      ...TEXT_PAIRS.map(([a, b]): [string, string, string, number] => [`${a}/${b}`, p[a], p[b], 4.5]),
      ...UI_PAIRS.map(([a, b]): [string, string, string, number] => [`${a}/${b}`, p[a], p[b], 3]),
      ...BB_COLORS.flatMap((c) =>
        (["surface", "surfaceAlt"] as const).map((bg): [string, string, string, number] => [
          `${c}/${bg}`,
          theme.bbColors[variant][c],
          p[bg],
          4.5,
        ]),
      ),
    ];
    return checks.flatMap(([pair, a, b, minimum]) => {
      const ratio = contrast(a, b);
      return ratio < minimum ? [{ variant, pair, ratio, minimum }] : [];
    });
  });
}
