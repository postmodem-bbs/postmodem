// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, it } from "vitest";
import { admitOneClick } from "../../cli/one-click.ts";
import { unsubscribeLink, unsubscribeMember } from "./unsubscribe.ts";

const config = { publicUrl: "https://board.example", secretKey: "k".repeat(40) };
const tokenOf = (id: number, c = config) => new URL(unsubscribeLink(c, id)).searchParams.get("token")!;

it("a link names its member, and only the board's key makes one", () => {
  expect(unsubscribeLink(config, 7)).toMatch(/^https:\/\/board\.example\/unsubscribe\?token=7-[\w-]{43}$/);
  const token = tokenOf(7);
  expect(unsubscribeMember(config, token)).toBe(7);
  expect(unsubscribeMember({ secretKey: "x".repeat(40) }, token)).toBeNull();
  const mac = token.slice(2);
  const changed = (mac[0] === "A" ? "B" : "A") + mac.slice(1);
  for (const bad of [
    null,
    "",
    "7",
    "7-",
    `8-${mac}`,
    `07-${mac}`,
    `7-${changed}`,
    `7.${mac}`,
    `7-${mac}x`,
    ` ${token}`,
    `${token}\n`,
    `7-${"é".repeat(43)}`,
  ])
    expect(unsubscribeMember(config, bad)).toBeNull();
  expect(() => unsubscribeMember({}, token)).toThrow();
});

it("only a one-click post to the unsubscribe page gets the board's origin", () => {
  const origin = (method: string, url: string, headers: Record<string, string> = {}) => {
    const req = { method, url, headers: { ...headers } as { origin?: string } };
    admitOneClick(req, "https://board.example");
    return req.headers.origin;
  };
  expect(origin("POST", "/unsubscribe?token=1.a")).toBe("https://board.example");
  expect(origin("GET", "/unsubscribe")).toBeUndefined();
  expect(origin("POST", "/unsubscribe", { origin: "https://evil.example" })).toBe("https://evil.example");
  expect(origin("POST", "/unsubscribe", { origin: "null" })).toBe("null");
  for (const url of [
    "/",
    "/account?/delete",
    "/unsubscribe/",
    "/unsubscribe/../account",
    "//unsubscribe",
    "/account?x=/unsubscribe",
    "/Unsubscribe",
  ])
    expect(origin("POST", url)).toBeUndefined();
});
