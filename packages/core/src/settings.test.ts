// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  boardName,
  boardTimeZone,
  coreSettings,
  isTimeZone,
  minimumAge,
  TIME_ZONES,
} from "./core-settings.ts";
import { defineSetting, Settings, type SettingsStore, SettingValidationError } from "./settings.ts";

const memoryStore = (
  initial: Record<string, unknown> = {},
): SettingsStore & { data: Map<string, unknown> } => {
  const data = new Map(Object.entries(initial));
  return { data, loadAll: async () => new Map(data), save: async (k, v) => void data.set(k, v) };
};

describe("Settings", () => {
  it("returns defaults until a value is set, then persists validated values", async () => {
    const store = memoryStore();
    const s = new Settings(coreSettings(), store);
    await s.init();
    expect(s.get(boardName)).toBe("Postmodem");
    await s.set(boardName, "  Retro Corner  ");
    expect(s.get(boardName)).toBe("Retro Corner");
    expect(store.data.get("core.board.name")).toBe("Retro Corner");
  });

  it("rejects invalid values and leaves the old value in place", async () => {
    const s = new Settings(coreSettings(), memoryStore());
    await s.init();
    await expect(s.set(boardName, "")).rejects.toThrow(SettingValidationError);
    expect(s.get(boardName)).toBe("Postmodem");
  });

  it("takes only off, 13, 16 or 18 as the minimum age (ADR 0027)", async () => {
    const s = new Settings(coreSettings(), memoryStore());
    await s.init();
    expect(s.get(minimumAge)).toBe(0);
    for (const age of [13, 16, 18, 0]) expect(await s.set(minimumAge, age)).toBe(age);
    for (const bad of [1, 12, 14, 21, -16, 16.5, "16", true, null, Number.NaN])
      await expect(s.set(minimumAge, bad)).rejects.toThrow(SettingValidationError);
    expect(s.get(minimumAge)).toBe(0);
  });

  it("falls back to the default when a stored value no longer validates", async () => {
    const s = new Settings(coreSettings(), memoryStore({ "core.board.name": 42 }));
    expect(await s.init()).toEqual(["stored value for 'core.board.name' is invalid; using the default"]);
    expect(s.get(boardName)).toBe("Postmodem");
  });

  it("validates keys and defaults at definition time", () => {
    expect(() => defineSetting({ key: "Bad Key", schema: z.string(), default: "" })).toThrow(
      /invalid setting key/,
    );
    expect(() => defineSetting({ key: "x.y.z", schema: z.number(), default: "no" as never })).toThrow(
      /default/,
    );
  });
});

describe("time zones (#129)", () => {
  it("knows the IANA zones and UTC, and nothing else", () => {
    expect(TIME_ZONES[0]).toBe("UTC");
    expect(TIME_ZONES).toContain("Europe/Warsaw");
    expect(isTimeZone("America/New_York")).toBe(true);
    expect(isTimeZone("Mars/Olympus_Mons")).toBe(false);
    expect(isTimeZone(null)).toBe(false);
    expect(boardTimeZone.schema.safeParse("Europe/Warsaw").success).toBe(true);
    expect(boardTimeZone.schema.safeParse("+01:00").success).toBe(false);
  });
});
