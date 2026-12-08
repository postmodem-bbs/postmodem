// SPDX-License-Identifier: AGPL-3.0-or-later
// The jump-to-forum box (#147), phpBB2's jumpbox on forum and topic pages: every forum the reader
// can see, grouped by category. It is a GET form to the urls service's jump address (the classic
// forum address, which every URL style accepts and redirects, ADR 0012): no JavaScript needed.
import type { Id, Node, Permissions, Repositories } from "@postmodem/core";
import type { JumpGroup } from "../jumpbox.ts";
import { visibleTree } from "./board.ts";

/**
 * Groups `visible` (a visibleTree result, in tree order) by each forum's nearest category,
 * forums outside any category first, as the index shows them. Link forums aren't places to
 * jump to, and categories are group labels, not choices: phpBB2's jumpbox listed forums only.
 */
export function jumpGroups(visible: readonly Node[]): JumpGroup[] {
  const byId = new Map(visible.map((n) => [n.id, n]));
  const ancestors = (n: Node) =>
    n.path
      .split("/")
      .filter(Boolean)
      .map(Number)
      .filter((id) => id !== n.id)
      .map((id) => byId.get(id))
      .filter((a): a is Node => a !== undefined);

  const groups = new Map<Id | null, JumpGroup>([[null, { label: null, options: [] }]]);
  for (const node of visible) {
    if (node.kind === "category") {
      const trail = [...ancestors(node).filter((a) => a.kind === "category"), node].map((c) => c.title);
      groups.set(node.id, { label: trail.join(" › "), options: [] });
      continue;
    }
    if (node.kind !== "forum") continue;
    const above = ancestors(node);
    const category = above.findLast((a) => a.kind === "category");
    const below = category ? above.slice(above.indexOf(category) + 1) : above;
    groups.get(category?.id ?? null)?.options.push({ id: node.id, title: node.title, depth: below.length });
  }
  return [...groups.values()].filter((g) => g.options.length > 0);
}

/** The box for a page: the reader's forums. */
export async function loadJumpbox(repos: Repositories, perms: Permissions): Promise<JumpGroup[]> {
  return jumpGroups(visibleTree(perms, await repos.nodes.tree()));
}
