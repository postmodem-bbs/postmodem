// SPDX-License-Identifier: AGPL-3.0-or-later
// The board's signature rules (phpBB2 allow_sig and max_sig_chars, #135): whether signatures
// show at all, and how long a member may make theirs.
import { maxPostLength, type Settings, signatureMaxLength, signaturesAllowed } from "@postmodem/core";

export interface SignatureRules {
  /** Off: no signature shows under posts, on profiles or on /account, and none can be edited. */
  shown: boolean;
  /** The longest signature a member may save, never above the board's longest post. */
  max: number;
}

export function signatureRules(settings: Pick<Settings, "get">): SignatureRules {
  return {
    shown: settings.get(signaturesAllowed),
    max: Math.min(settings.get(signatureMaxLength), settings.get(maxPostLength)),
  };
}

/**
 * Why a member can't save `next` as their signature, or null. Only a changed signature is held
 * to the limit, so lowering it never stops anyone saving the rest of their profile.
 */
export function signatureProblem(previous: string, next: string, rules: SignatureRules): "long" | null {
  return next !== previous && [...next].length > rules.max ? "long" : null;
}
