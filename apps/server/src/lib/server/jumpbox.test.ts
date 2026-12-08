// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Node, NodeKind } from "@postmodem/core";
import { expect, it } from "vitest";
import { jumpGroups } from "./jumpbox.ts";

const node = (id: number, kind: NodeKind, title: string, path: number[]): Node =>
  ({ id, kind, title, path: `/${path.join("/")}/`, parentId: path.at(-2) ?? null }) as Node;

it("groups forums by their nearest category, loose forums first, sub-forums indented", () => {
  const groups = jumpGroups([
    node(1, "category", "Ogólne", [1]),
    node(2, "forum", "Hydepark", [1, 2]),
    node(3, "forum", "Gry retro", [1, 2, 3]),
    node(4, "category", "Sondy", [1, 4]),
    node(5, "forum", "Ankiety", [1, 4, 5]),
    node(6, "forum", "Ogłoszenia", [1, 6]),
    node(7, "link", "Strona domowa", [1, 7]),
    node(8, "forum", "Bez kategorii", [8]),
    node(9, "category", "Pusta", [9]),
  ]);
  expect(groups).toEqual([
    { label: null, options: [{ id: 8, title: "Bez kategorii", depth: 0 }] },
    {
      label: "Ogólne",
      options: [
        { id: 2, title: "Hydepark", depth: 0 },
        { id: 3, title: "Gry retro", depth: 1 },
        // After the nested category's forums, but still in its own category's group.
        { id: 6, title: "Ogłoszenia", depth: 0 },
      ],
    },
    { label: "Ogólne › Sondy", options: [{ id: 5, title: "Ankiety", depth: 0 }] },
  ]);
});

it("is empty when the reader can see no forum, so the page shows no box", () => {
  expect(jumpGroups([])).toEqual([]);
  expect(jumpGroups([node(1, "category", "Ogólne", [1])])).toEqual([]);
});
