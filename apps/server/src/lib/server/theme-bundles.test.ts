// SPDX-License-Identifier: AGPL-3.0-or-later
// Theme tokens end up in custom properties (themeCss), so each one has a grammar that can't
// express a function call: a url() in a token would reach the page through var().
import { modern } from "@postmodem/ui";
import { describe, expect, it } from "vitest";
import { isShadow, tokensSchema } from "./theme-bundles.ts";

const { id: _id, name: _name, ...tokens } = modern;
const valid = {
  ...tokens,
  listing: { gap: "8px", shadow: "0 1px 2px rgba(0, 0, 0, 0.2)", background: "transparent" },
};

/** Every string token, as a path into the token object. */
function stringPaths(value: unknown, path: string[] = []): string[][] {
  if (typeof value === "string") return [path];
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([key, child]) => stringPaths(child, [...path, key]));
  return [];
}

function withValue(path: string[], value: string) {
  const copy = structuredClone(valid) as Record<string, unknown>;
  let target = copy;
  for (const key of path.slice(0, -1)) target = target[key] as Record<string, unknown>;
  target[path.at(-1)!] = value;
  return copy;
}

describe("theme tokens", () => {
  it("accepts the shipped kind of values", () => {
    expect(tokensSchema.safeParse(valid).success).toBe(true);
  });

  const paths = stringPaths(valid);
  it("covers every string token", () => {
    expect(paths.map((p) => p.join("."))).toEqual(
      expect.arrayContaining([
        "fonts.body",
        "radius",
        "listing.shadow",
        "listing.gap",
        "light.text",
        "bbColors.dark.red",
      ]),
    );
  });

  for (const fn of [
    "url(//x.example/a)",
    "url('https://x.example/a')",
    "image-set('x.png' 1x)",
    "src('x')",
    "var(--pm-x)",
    "0 0 1px url(//x.example/a)",
    "0 0 1px rgba(var(--x))",
    "0 0 1px rgb(0 0 0 / 50%) , url(//x)",
  ])
    it(`refuses ${fn} in every token`, () => {
      for (const path of paths)
        expect(tokensSchema.safeParse(withValue(path, fn)).success, `${path.join(".")}: ${fn}`).toBe(false);
    });
});

describe("box shadows", () => {
  it.each([
    "none",
    "0 1px 2px #0003",
    "0 1px 2px rgba(0, 0, 0, 0.2)",
    "inset 0 0 0 1px hsl(210deg 20% 50% / 40%)",
    "0 1px 2px #000, 0 4px 8px rgb(0 0 0 / 10%)",
    "1px 1px",
  ])("accepts %s", (value) => expect(isShadow(value)).toBe(true));

  it.each([
    "",
    "1px",
    "0 0 1px 2px 3px #000",
    "0 0 1px #000 #fff",
    "inset inset 0 0",
    "0 0 1px red",
    "0 0 1px rgb(0 0 0) )",
    "0 0 1px calc(1px)",
    "0 0 1px #000, 0 0 1px #000, 0 0 1px #000, 0 0 1px #000, 0 0 1px #000",
  ])("refuses %j", (value) => expect(isShadow(value)).toBe(false));
});
