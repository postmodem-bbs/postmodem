// SPDX-License-Identifier: AGPL-3.0-or-later
// Smilies in the editor (#139): what the server sends for the picker, and how a code is written
// into a text.

/** One image as readers pick it: phpBB2 showed an image once, however many codes it has. */
export interface ShownSmiley {
  url: string;
  description: string;
  codes: string[];
}

/** The first smilies, and whether /smilies has more. */
export interface EditorSmilies {
  first: ShownSmiley[];
  more: boolean;
}

/** As many as phpBB2 showed next to the form (4 columns of 5); the rest are behind "More". */
export const SMILIES_IN_EDITOR = 20;

/**
 * The code with the spaces it needs between these two pieces of text: a smiley that touches a
 * letter or a digit stays text (render.ts).
 */
export const spacedSmiley = (before: string, code: string, after: string) =>
  `${before && !/\s$/.test(before) ? " " : ""}${code}${/^\s/.test(after) ? "" : " "}`;
