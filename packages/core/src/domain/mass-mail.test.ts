// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { MASS_MAIL_BODY_MAX, massMailText } from "./mass-mail.ts";

describe("mass e-mail text (#146)", () => {
  it("keeps plain text as typed, whatever it looks like", () => {
    const body = "Dear {name},\n\n<b>Hi</b> & welcome\t[url=x]y[/url]\n.\nżółć 🎉";
    expect(massMailText({ subject: " Zażółć <b> ", body })).toEqual({ subject: "Zażółć <b>", body });
  });
  it("a subject is one line, whatever was sent", () => {
    const text = massMailText({ subject: "Hi\r\nBcc: all@example.org\0\x1b[31m", body: "x" });
    expect(text).toEqual({ subject: "Hi Bcc: all@example.org [31m", body: "x" });
  });
  it("drops control characters from the message, but not its lines and tabs", () => {
    expect(massMailText({ subject: "s", body: "a\r\nb\rc\0\x1b[2Jd\x85\x7f\te\u{d800}" })).toEqual({
      subject: "s",
      body: "a\nb\nc[2Jd\te\u{fffd}",
    });
  });
  it("says what is missing or too long", () => {
    expect(massMailText({ subject: "\r\n ", body: "x" })).toBe("subject-missing");
    expect(massMailText({ subject: "x".repeat(101), body: "x" })).toBe("subject-long");
    expect(massMailText({ subject: "s", body: " \n\0" })).toBe("body-missing");
    expect(massMailText({ subject: "s", body: "🎉".repeat(MASS_MAIL_BODY_MAX) })).toHaveProperty("body");
    expect(massMailText({ subject: "s", body: "x".repeat(MASS_MAIL_BODY_MAX + 1) })).toBe("body-long");
  });
});
