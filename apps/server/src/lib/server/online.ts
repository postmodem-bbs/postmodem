// SPDX-License-Identifier: AGPL-3.0-or-later
// Members who hide their online status (phpBB2 user_allow_viewonline, #134). Who's online and the
// profile's "Online now" leave them out, except for themselves and for members with
// `members.seeHidden` (administrators, as in phpBB2), who see them marked as hidden.
import { hideOnline, type Id, type Permissions } from "@postmodem/core";
import type { Platform } from "./platform.ts";

/** Which of these members hide their online status. */
export async function hiddenMembers(platform: Pick<Platform, "preferences">, ids: Id[]): Promise<Set<Id>> {
  const values = await platform.preferences.valuesFor(hideOnline, ids);
  return new Set(ids.filter((id) => values.get(id)));
}

/** Whether this viewer may see that a member is online, given whether the member hides it. */
export const mayShowOnline = (perms: Permissions, memberId: Id, hidden: boolean) =>
  !hidden || perms.viewer.userId === memberId || perms.can("members.seeHidden", null);
