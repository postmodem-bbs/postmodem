// SPDX-License-Identifier: AGPL-3.0-or-later
import { expect, it } from "vitest";
import {
  importAvatarSettings,
  importCensorWord,
  importMaxPollOptions,
  importOnlineRecord,
  importSignatureSettings,
  legacyAvatar,
  legacyMessageView,
  legacyPreferences,
  legacyRankImage,
  postSubject,
  safeRelativePath,
} from "./przemo.ts";

it("keeps a post's own subject and drops ones that only repeat the topic title", () => {
  expect(postSubject("", "Nowy komputer")).toBe("");
  expect(postSubject("Nowy komputer", "Nowy komputer")).toBe("");
  expect(postSubject("Re: nowy komputer", "Nowy komputer")).toBe("");
  expect(postSubject("RE: Re: Nowy komputer ", "Nowy komputer")).toBe("");
  expect(postSubject("Zasilacz też wymieniłem", "Nowy komputer")).toBe("Zasilacz też wymieniłem");
});

it("maps phpBB2 avatars and refuses paths that could leave the avatar directory", () => {
  expect(legacyAvatar(1, "123456.jpg")).toBe("upload/123456.jpg");
  expect(legacyAvatar(3, "zwierzaki/kot.gif")).toBe("gallery/zwierzaki/kot.gif");
  expect(legacyAvatar(2, "https://example.org/a.png")).toBe("https://example.org/a.png");
  expect(legacyAvatar(2, "http://example.org/a.png")).toBeNull();
  expect(legacyAvatar(2, 'https://x.org/a.png" onerror="x')).toBeNull();
  expect(legacyAvatar(0, "a.gif")).toBeNull();
  for (const bad of ["../config.php", "a/../../b", "/etc/passwd", "a\\..\\b", "", "a//b", "x\u0000.gif"])
    expect(legacyAvatar(1, bad), bad).toBeNull();
  expect(safeRelativePath("icon_smile.gif")).toBe(true);
});

it("maps phpBB2's private message types to who still sees each row", () => {
  expect(legacyMessageView(1)).toEqual({ sender: true, recipient: true, read: false });
  expect(legacyMessageView(5)).toEqual({ sender: true, recipient: true, read: false });
  expect(legacyMessageView(0)).toEqual({ sender: false, recipient: true, read: true });
  expect(legacyMessageView(3)).toEqual({ sender: false, recipient: true, read: true });
  expect(legacyMessageView(2)).toEqual({ sender: true, recipient: false, read: true });
  expect(legacyMessageView(4)).toEqual({ sender: true, recipient: false, read: true });
  expect(legacyMessageView(9)).toBeNull();
});

it("rank images keep their path under uploads/ranks, or an https URL (#130)", () => {
  expect(legacyRankImage("images/ranks/star.gif")).toBe("images/ranks/star.gif");
  expect(legacyRankImage("https://example.org/r.png")).toBe("https://example.org/r.png");
  expect(legacyRankImage("http://example.org/r.png")).toBeNull();
  expect(legacyRankImage("../config.php")).toBeNull();
  expect(legacyRankImage("/etc/passwd")).toBeNull();
  expect(legacyRankImage("")).toBeNull();
});

it("carries phpBB2's avatar settings over, within Postmodem's range (#131)", () => {
  const config = new Map([
    ["allow_avatar_upload", "1"],
    ["allow_avatar_remote", "0"],
    ["allow_avatar_local", "1"],
    ["avatar_filesize", "6144"],
    ["avatar_max_width", "80"],
    ["avatar_max_height", "5000"],
  ]);
  expect(importAvatarSettings(config)).toEqual({
    upload: true,
    remote: false,
    gallery: true,
    maxBytes: 6144,
    maxWidth: 80,
    maxHeight: 2048,
  });
  expect(importAvatarSettings(new Map([["avatar_filesize", "12"]]))).toEqual({ maxBytes: 1024 });
  expect(importAvatarSettings(new Map([["avatar_filesize", "lots"]]))).toBeUndefined();
});

it("carries phpBB2's member preferences over, only where they differ from the defaults (#134)", () => {
  const keys = (row: Record<string, unknown>) =>
    Object.fromEntries(legacyPreferences(row).map(([def, value]) => [def.key, value]));
  expect(
    keys({ user_allow_viewonline: 0, user_attachsig: 0, user_allowbbcode: "0", user_allowsmile: 0 }),
  ).toEqual({
    "core.hideOnline": true,
    "core.attachSignature": false,
    "core.allowBbcode": false,
    "core.allowSmilies": false,
  });
  expect(
    keys({ user_allow_viewonline: 1, user_attachsig: 1, user_allowbbcode: 1, user_allowsmile: 1 }),
  ).toEqual({});
  // Missing or empty columns keep the defaults.
  expect(keys({ user_attachsig: null })).toEqual({});
});

it("carries phpBB2's signature switch and limit over, within Postmodem's range (#135)", () => {
  expect(
    importSignatureSettings(
      new Map([
        ["allow_sig", "0"],
        ["max_sig_chars", "255"],
      ]),
    ),
  ).toEqual({ allow: false, maxLength: 255 });
  expect(importSignatureSettings(new Map([["max_sig_chars", "90000"]]))).toEqual({ maxLength: 5000 });
  expect(importSignatureSettings(new Map([["max_sig_chars", "0"]]))).toEqual({ maxLength: 1 });
  expect(importSignatureSettings(new Map([["allow_sig", "yes"]]))).toBeUndefined();
});

it("carries phpBB2's poll option limit over, within Postmodem's range (#137)", () => {
  expect(importMaxPollOptions(new Map([["max_poll_options", "10"]]))).toBe(10);
  expect(importMaxPollOptions(new Map([["max_poll_options", "1"]]))).toBe(2);
  expect(importMaxPollOptions(new Map([["max_poll_options", "500"]]))).toBe(100);
  expect(importMaxPollOptions(new Map([["max_poll_options", "dużo"]]))).toBeUndefined();
  expect(importMaxPollOptions(new Map())).toBeUndefined();
});

it("carries phpBB2's online record over, unless it can't be one (#142)", () => {
  const now = Date.UTC(2026, 11, 24);
  const record = (users?: string, date?: string) =>
    importOnlineRecord(
      new Map([
        ...(users === undefined ? [] : [["record_online_users", users] as const]),
        ...(date === undefined ? [] : [["record_online_date", date] as const]),
      ]),
      now,
    );
  expect(record("214", "1142085600")).toEqual({ total: 214, at: 1_142_085_600_000 });
  for (const [users, date] of [
    ["0", "0"],
    ["0", "1142085600"],
    ["214", "0"],
    ["-5", "1142085600"],
    ["214", "-1"],
    ["dużo", "1142085600"],
    ["214", "wczoraj"],
    ["1e3", "1142085600"],
    ["9999999", "1142085600"],
    ["99999999999999999999", "1142085600"],
    ["214", String(now / 1000 + 1)],
    ["214", undefined],
    [undefined, "1142085600"],
    [undefined, undefined],
  ])
    expect(record(users, date), `${users} ${date}`).toBeUndefined();
});

it("maps phpBB2's censored words to plain text, never dropping a word for its replacement (#138)", () => {
  expect(importCensorWord("spam*", "<b>ham</b> &amp; eggs")).toEqual({
    word: "spam*",
    replacement: "ham & eggs",
  });
  expect(importCensorWord("&#322;obuz", '<img src="x.gif">')).toEqual({ word: "łobuz", replacement: "****" });
  expect(importCensorWord("spam", "x".repeat(300))?.replacement).toHaveLength(100);
  expect(importCensorWord("spam", "a < b <scr<b>ipt>x")?.replacement).toBe("a < b ipt>x");
  expect(importCensorWord("spam", "<script")?.replacement).toBe("****");
  expect(importCensorWord("*", "x")).toBeNull();
  expect(importCensorWord("", "x")).toBeNull();
});
