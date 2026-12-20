// SPDX-License-Identifier: AGPL-3.0-or-later
import { defineSetting } from "@postmodem/core";
import { messageIds, SUPPORTED } from "@postmodem/i18n";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { INSTALLED_PACKAGES } from "./packages.ts";
import { postedValue, settingField } from "./settings-form.ts";

describe("settings as form fields", () => {
  it("every package setting has a field, and a label in every language", () => {
    const defs = INSTALLED_PACKAGES.flatMap((p) => p.settings ?? []);
    expect(defs.length).toBeGreaterThan(0);
    for (const def of defs) {
      const field = settingField(def);
      const label = `setting-${def.key.replace(/\./g, "-")}`;
      const ids = [label, ...(field.type === "select" ? field.options.map((o) => `${label}-${o}`) : [])];
      for (const locale of SUPPORTED) expect(messageIds(locale), locale).toEqual(expect.arrayContaining(ids));
    }
  });

  it("takes the control and its limits from the schema", () => {
    const field = (schema: z.ZodType, value: unknown) =>
      settingField(defineSetting<unknown>({ key: "x.y", schema, default: value }));
    expect(field(z.int().min(5).max(200), 30)).toEqual({
      key: "x.y",
      type: "number",
      min: 5,
      max: 200,
      whole: true,
    });
    expect(field(z.number().min(0), 1.5)).toMatchObject({ type: "number", min: 0, whole: false });
    expect(field(z.boolean(), true)).toEqual({ key: "x.y", type: "boolean" });
    expect(field(z.enum(["a", "b"]), "a")).toEqual({ key: "x.y", type: "select", options: ["a", "b"] });
    expect(field(z.string().max(9), "")).toEqual({ key: "x.y", type: "text", maxLength: 9 });
    expect(() => field(z.object({}), {})).toThrow("no form field");
  });

  it("reads an emptied number field as no number, not as 0", () => {
    for (const raw of ["", "  ", "ten"]) expect(postedValue("number", raw)).toBeNaN();
    expect(postedValue("number", "0")).toBe(0);
    expect(postedValue("boolean", null)).toBe(false);
    expect(postedValue("list", " a \r\n\r\nb")).toEqual(["a", "b"]);
  });
});
