// SPDX-License-Identifier: AGPL-3.0-or-later
// phpBB2's member preferences (#134), kept in the preferences service rather than as columns.
// Whether members can be e-mailed through the board is the users.allow_email column (#132).
import { z } from "zod";
import { definePreference } from "./platform/preferences.ts";

/**
 * Hide my online status (phpBB2 user_allow_viewonline, inverted): the member is left out of who's
 * online and gets no "Online now" marker, except for themselves and members with
 * `members.seeHidden`. Who's online counts and leaves out the members with a stored `true` in one
 * query (packages/db, ADR 0033): changing this default would break that.
 */
export const hideOnline = definePreference({
  key: "core.hideOnline",
  schema: z.boolean(),
  default: false,
  guest: "none",
});

/**
 * Always attach my signature (phpBB2 user_attachsig): the default of a post's own "attach my
 * signature" switch (#140).
 */
export const attachSignature = definePreference({
  key: "core.attachSignature",
  schema: z.boolean(),
  default: true,
  guest: "none",
});

/** Always allow BBCode (phpBB2 user_allowbbcode): the default of a post's switch (#140). */
export const allowBbcode = definePreference({
  key: "core.allowBbcode",
  schema: z.boolean(),
  default: true,
  guest: "none",
});

/** Always allow smilies (phpBB2 user_allowsmile): the default of a post's switch (#140). */
export const allowSmilies = definePreference({
  key: "core.allowSmilies",
  schema: z.boolean(),
  default: true,
  guest: "none",
});

/**
 * E-mails the administrators send to many members (#146, ADR 0036). The unsubscribe link in each
 * switches it off. Mass e-mail leaves out the members with a stored `false` in its query
 * (packages/db): changing this default would break that.
 */
export const boardMail = definePreference({
  key: "core.boardMail",
  schema: z.boolean(),
  default: true,
  guest: "none",
  section: "notifications",
});

export const MEMBER_PREFERENCES = [boardMail, hideOnline, attachSignature, allowBbcode, allowSmilies];
