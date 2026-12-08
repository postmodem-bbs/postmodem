// SPDX-License-Identifier: AGPL-3.0-or-later
// What the jump-to-forum box shows (#147), shared by its loader (server/jumpbox.ts) and its
// component (components/Jumpbox.svelte).
import type { Id } from "@postmodem/core";

export interface JumpOption {
  id: Id;
  title: string;
  /** How many forums up it sits under, within its category: sub-forums are indented. */
  depth: number;
}

export interface JumpGroup {
  /** The category's trail ("Ogólne › Sondy"); null for forums outside any category. */
  label: string | null;
  options: JumpOption[];
}
