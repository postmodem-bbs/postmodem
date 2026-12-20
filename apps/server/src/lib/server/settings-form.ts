// SPDX-License-Identifier: AGPL-3.0-or-later
// Settings as form fields (PLATFORM-SERVICES §3: the admin panel renders a package's form from
// its declared settings). The control and its limits come from the setting's own schema, so a
// package declares each setting once; saving checks the value against that schema again.
import type { SettingDef, Settings } from "@postmodem/core";
import { z } from "zod";

export type SettingField = { key: string } & (
  | { type: "boolean" }
  | { type: "number"; min?: number; max?: number; whole: boolean }
  | { type: "text"; maxLength?: number }
  | { type: "select"; options: string[] }
);

/** The form field for a setting. Throws for a type the form doesn't have (caught by a test). */
export function settingField({ key, schema }: SettingDef<unknown>): SettingField {
  const s = z.toJSONSchema(schema);
  if (s.type === "boolean") return { key, type: "boolean" };
  if (s.type === "integer" || s.type === "number")
    return { key, type: "number", min: s.minimum, max: s.maximum, whole: s.type === "integer" };
  if (s.type === "string" && s.enum) return { key, type: "select", options: s.enum.map(String) };
  if (s.type === "string") return { key, type: "text", maxLength: s.maxLength };
  throw new Error(`setting '${key}': the admin panel has no form field for this type`);
}

/**
 * A posted value as the setting's schema expects it, unchecked. An emptied number field is NaN,
 * which no schema accepts: `Number("")` would be 0, often a setting's "no limit".
 */
export function postedValue(type: string, raw: FormDataEntryValue | null): unknown {
  if (type === "boolean") return raw === "on";
  const text = String(raw).replace(/\r\n/g, "\n");
  if (type === "number") return text.trim() === "" ? Number.NaN : Number(text);
  if (type === "list")
    return text
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
  return text;
}

/**
 * Saves a value if it differs from the stored one. The schema is asked first instead of catching
 * SettingValidationError: the built server has two copies of core (its entry point's and the
 * pages'), so `instanceof` never matches there. Any other error is a fault and is thrown.
 */
export async function saveSetting(
  settings: Settings,
  def: SettingDef<unknown>,
  value: unknown,
): Promise<"changed" | "same" | "invalid"> {
  if (!def.schema.safeParse(value).success) return "invalid";
  if (JSON.stringify(value) === JSON.stringify(settings.get(def))) return "same";
  await settings.set(def, value);
  return "changed";
}
