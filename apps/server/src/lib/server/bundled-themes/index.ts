// SPDX-License-Identifier: AGPL-3.0-or-later
// The theme bundles that ship with the image (#169), off until an admin enables them. Each
// file holds what a bundle on disk holds: the manifest, the tokens and, optionally, the CSS.
import fieldStation from "./field-station.json" with { type: "json" };
import graphite from "./graphite.json" with { type: "json" };
import indexCards from "./index-cards.json" with { type: "json" };
import library from "./library.json" with { type: "json" };
import nightMarket from "./night-market.json" with { type: "json" };
import noticeboard from "./noticeboard.json" with { type: "json" };
import orbitalClub from "./orbital-club.json" with { type: "json" };
import overworld from "./overworld.json" with { type: "json" };
import pitLane from "./pit-lane.json" with { type: "json" };
import rainRoom from "./rain-room.json" with { type: "json" };
import signalStack from "./signal-stack.json" with { type: "json" };
import summit from "./summit.json" with { type: "json" };
import testChamber from "./test-chamber.json" with { type: "json" };
import underworld from "./underworld.json" with { type: "json" };
import unionHall from "./union-hall.json" with { type: "json" };
import wastelandPost from "./wasteland-post.json" with { type: "json" };

/** A shipped bundle: what a bundle directory holds, in one JSON file. */
export type ShippedTheme = { manifest: { id: string }; tokens: unknown; css?: string };

export const bundledThemes: ShippedTheme[] = [
  library,
  nightMarket,
  wastelandPost,
  unionHall,
  graphite,
  overworld,
  fieldStation,
  summit,
  testChamber,
  pitLane,
  underworld,
  orbitalClub,
  rainRoom,
  noticeboard,
  indexCards,
  signalStack,
];
