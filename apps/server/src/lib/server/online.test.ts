// SPDX-License-Identifier: AGPL-3.0-or-later
import { hideOnline, MEMBER_PREFERENCES, type Permissions, Preferences } from "@postmodem/core";
import { openTestDatabase } from "@postmodem/db/testing";
import { expect, it } from "vitest";
import { loadIndex } from "./board.ts";
import { hiddenMembers, mayShowOnline } from "./online.ts";

/** A viewer who may read everything, and may or may not see hidden members. */
const viewer = (userId: number | null, seeHidden: boolean) =>
  ({
    viewer: { userId },
    can: (capability: string) => capability !== "members.seeHidden" || seeHidden,
    filter: (_capability: string, nodes: unknown[]) => nodes,
  }) as unknown as Permissions;

it("shows a hidden member as online only to themselves and to those who may see them (#134)", () => {
  expect(mayShowOnline(viewer(1, false), 2, false)).toBe(true);
  expect(mayShowOnline(viewer(1, false), 2, true)).toBe(false);
  expect(mayShowOnline(viewer(null, false), 2, true)).toBe(false);
  expect(mayShowOnline(viewer(2, false), 2, true)).toBe(true);
  expect(mayShowOnline(viewer(1, true), 2, true)).toBe(true);
});

it("leaves hidden members out of who's online, and marks them for administrators (#134)", async () => {
  const db = await openTestDatabase("sqlite");
  try {
    await db.migrate();
    const r = db.repos;
    const now = Date.now();
    const [ola, kasia, tom] = await Promise.all(
      ["Ola", "Kasia", "Tom"].map((username) => r.users.create({ username, email: null, status: "active" })),
    );
    for (const u of [ola!, kasia!, tom!])
      await r.sessions.create({
        id: `s${u.id}`,
        userId: u.id,
        createdAt: now,
        lastSeenAt: now,
        expiresAt: now + 60_000,
        userAgent: "",
        ip: "",
      });
    const platform = { preferences: new Preferences(db.platform.preferences, MEMBER_PREFERENCES) };
    await platform.preferences.set(kasia!.id, hideOnline.key, true);
    expect(await hiddenMembers(platform, [ola!.id, kasia!.id, tom!.id])).toEqual(new Set([kasia!.id]));

    const online = async (perms: Permissions) =>
      (await loadIndex(r, perms, { hiddenOnline: (ids) => hiddenMembers(platform, ids) }))!.stats.online;
    const asTom = await online(viewer(tom!.id, false));
    expect(asTom.users.map((u) => u.name).sort()).toEqual(["Ola", "Tom"]);
    expect(asTom.count).toBe(2);
    const asKasia = await online(viewer(kasia!.id, false));
    expect(asKasia.users.find((u) => u.name === "Kasia")?.hidden).toBe(true);
    const asAdmin = await online(viewer(ola!.id, true));
    expect(asAdmin.users.filter((u) => u.hidden).map((u) => u.name)).toEqual(["Kasia"]);
    expect(asAdmin.count).toBe(3);
  } finally {
    await db.close();
  }
});
