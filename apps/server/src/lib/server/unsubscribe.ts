// SPDX-License-Identifier: AGPL-3.0-or-later
// Unsubscribing from mass e-mail without signing in (#146, ADR 0036). The link holds the member's id
// and an HMAC of it under the board's secret key: nothing is stored, it can't be guessed, and all
// it can do is switch one preference off. It must work for as long as someone keeps the message,
// so it doesn't expire.
import { createHmac, timingSafeEqual } from "node:crypto";
import { boardMail, type Id, type Repositories } from "@postmodem/core";
import { transactionPreferenceStore } from "@postmodem/db";

export const UNSUBSCRIBE_PATH = "/unsubscribe";

/** The purpose is part of what is signed, so no other token of the board can stand in for it. */
const sign = (secretKey: string, userId: Id) =>
  createHmac("sha256", secretKey).update(`postmodem:unsubscribe:v1:${userId}`).digest("base64url");

export function unsubscribeLink(config: { publicUrl: string; secretKey?: string }, userId: Id): string {
  const url = new URL(UNSUBSCRIBE_PATH, config.publicUrl);
  url.searchParams.set("token", `${userId}-${sign(secret(config), userId)}`);
  return url.href;
}

/** The member a link belongs to, or null if the board didn't make it. */
export function unsubscribeMember(config: { secretKey?: string }, token: string | null): Id | null {
  const parts = /^([1-9]\d{0,14})-([\w-]{43})$/.exec(token ?? "");
  if (!parts) return null;
  const userId = Number(parts[1]);
  const expected = Buffer.from(sign(secret(config), userId));
  return timingSafeEqual(Buffer.from(parts[2]!), expected) ? userId : null;
}

/** Without a key anyone could make the links. The board always has one (bootstrap.ts). */
function secret({ secretKey }: { secretKey?: string }): string {
  if (!secretKey) throw new Error("no secret key");
  return secretKey;
}

/** Switches mass e-mail off for the member. An erased account gets no preference written back. */
export async function unsubscribe(repos: Repositories, userId: Id): Promise<void> {
  await repos.transaction(async (r) => {
    const user = await r.users.get(userId, { forUpdate: true });
    if (!user || user.status === "deleted") return;
    await transactionPreferenceStore(r).save(userId, boardMail.key, false);
  });
}
