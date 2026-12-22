// SPDX-License-Identifier: AGPL-3.0-or-later
// What the editor's formatting buttons write (#228): phpBB2's buttons, colours and sizes.

/** phpBB2's colour list, in its order; the renderer's PALETTE has a readable shade of each. */
export const COLORS = [
  "darkred",
  "red",
  "orange",
  "brown",
  "yellow",
  "green",
  "olive",
  "cyan",
  "blue",
  "darkblue",
  "indigo",
  "violet",
  "white",
  "black",
] as const;

/** phpBB2's font sizes: tiny, small, normal, large, huge. The renderer has a step for each. */
export const SIZES = [7, 9, 12, 18, 24] as const;

/** What replaces the selection, and which part of it is selected afterwards. */
export interface Edit {
  text: string;
  start: number;
  end: number;
}

/** The selected text inside `[tag]…[/tag]`, still selected. */
export function wrapped(selected: string, tag: string, arg?: string | number): Edit {
  const open = arg === undefined ? `[${tag}]` : `[${tag}=${arg}]`;
  return { text: `${open}${selected}[/${tag}]`, start: open.length, end: open.length + selected.length };
}

/** A list with an item for each selected line, and the cursor at the end of the last one. */
export function listed(selected: string, kind?: "1"): Edit {
  const lines = selected.split("\n").filter((line) => line.trim());
  const open = `${kind ? `[list=${kind}]` : "[list]"}\n`;
  const items = (lines.length ? lines : [""]).map((line) => `[*]${line}`).join("\n");
  const at = open.length + items.length;
  return { text: `${open}${items}\n[/list]`, start: at, end: at };
}
