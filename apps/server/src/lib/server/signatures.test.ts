// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  coreSettings,
  maxPostLength,
  Settings,
  signatureMaxLength,
  signaturesAllowed,
} from "@postmodem/core";
import { expect, it } from "vitest";
import { signatureProblem, signatureRules } from "./signatures.ts";

const settings = () => new Settings(coreSettings(), { loadAll: async () => new Map(), save: async () => {} });

it("shows signatures up to 1000 characters by default (#135)", () => {
  expect(signatureRules(settings())).toEqual({ shown: true, max: 1000 });
});

it("follows the board's switch and limit, never above the longest post (#135)", async () => {
  const s = settings();
  await s.set(signaturesAllowed, false);
  await s.set(signatureMaxLength, 255);
  expect(signatureRules(s)).toEqual({ shown: false, max: 255 });
  await s.set(signatureMaxLength, 5000);
  await s.set(maxPostLength, 300);
  expect(signatureRules(s).max).toBe(300);
});

it("holds only a changed signature to the limit (#135)", () => {
  const rules = { shown: true, max: 5 };
  expect(signatureProblem("", "short", rules)).toBeNull();
  expect(signatureProblem("", "longer", rules)).toBe("long");
  // Saved under a higher limit: kept as it is when the member saves the rest of the profile.
  expect(signatureProblem("longer", "longer", rules)).toBeNull();
  expect(signatureProblem("longer", "longest", rules)).toBe("long");
  // Characters, not UTF-16 units.
  expect(signatureProblem("", "😀😀😀😀😀", rules)).toBeNull();
});
