// SPDX-License-Identifier: AGPL-3.0-or-later
// Required profile fields (#150): asked at registration, kept filled in by the member, asked of
// members who haven't filled them in. An admin editing someone else's profile may leave one empty.
import { type FieldStore, Fields, type Permissions, type ProfileField } from "@postmodem/core";
import { STANDARD_TITLES } from "@postmodem/importer";
import { describe, expect, it } from "vitest";
import {
  boardFields,
  fieldTitle,
  missingRequired,
  readFieldInputs,
  readRegistrationFields,
  registrationInputs,
  requiredFields,
  writeRegistrationFields,
} from "./profile-fields.ts";

function memoryStore(): FieldStore & { values: Map<string, unknown> } {
  const values = new Map<string, unknown>();
  const k = (id: number, key: string) => `${id}:${key}`;
  return {
    values,
    async load(_t, ids, keys) {
      const out = new Map<number, Record<string, unknown>>();
      for (const id of ids)
        for (const key of keys)
          if (values.has(k(id, key))) out.set(id, { ...(out.get(id) ?? {}), [key]: values.get(k(id, key)) });
      return out;
    },
    async save(_t, id, key, value) {
      values.set(k(id, key), value);
    },
    async remove(_t, id, key) {
      values.delete(k(id, key));
    },
    async removeEntity() {},
    async removeField() {},
  };
}

const field = (id: number, over: Partial<ProfileField>): ProfileField => ({
  id,
  key: `custom.f${id}`,
  title: `Field ${id}`,
  titleKey: null,
  help: "",
  type: "text",
  options: [],
  min: null,
  max: null,
  required: false,
  visibility: "everyone",
  editable: "member",
  placements: ["profile"],
  position: id,
  ...over,
});

async function board(list: ProfileField[]) {
  const store = memoryStore();
  const fields = new Fields(store);
  const profileFields = boardFields(
    { profileFields: { all: async () => list } } as never,
    { fields } as never,
  );
  await profileFields.reload();
  const ctx = {
    profileFields,
    platform: { fields },
    db: { repos: { fields: store } },
  } as unknown as App.Locals["ctx"];
  return { ctx, store };
}

const perms = (userId: number | null, caps: string[] = []) =>
  ({ viewer: { userId, groupIds: [] }, can: (c: string) => caps.includes(c) }) as unknown as Permissions;
const reader = (ctx: App.Locals["ctx"], p: Permissions) => ({
  ctx,
  perms: p,
  locale: "en" as const,
  dates: { timeZone: "UTC" },
});
const form = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};

describe("required profile fields", () => {
  const city = field(1, { title: "City", required: true });
  const optional = field(2, {});
  // Required, but only admins change it: the member can't be asked for it.
  const staffOnly = field(3, { required: true, editable: "staff" });

  it("are the required ones members change", async () => {
    const { ctx } = await board([city, optional, staffOnly]);
    expect(requiredFields(ctx).map((f) => f.key)).toEqual([city.key]);
    expect(registrationInputs(ctx, "en").map((f) => [f.key, f.required, f.editable])).toEqual([
      [city.key, true, true],
    ]);
  });

  it("are asked at registration and stored on the new account", async () => {
    const { ctx, store } = await board([city, optional]);
    expect(readRegistrationFields(ctx, form({})).problems).toEqual({ [city.key]: "required" });
    const read = readRegistrationFields(ctx, form({ [city.key]: "Gdańsk", [optional.key]: "ignored" }));
    expect(read.problems).toEqual({});
    await writeRegistrationFields(ctx, 7, read.changes);
    expect([...store.values]).toEqual([["7:custom.f1", "Gdańsk"]]);
  });

  it("can't be emptied by the member, but can by an admin", async () => {
    const { ctx } = await board([city, optional]);
    expect(readFieldInputs(reader(ctx, perms(5)), 5, form({})).problems).toEqual({ [city.key]: "required" });
    expect(readFieldInputs(reader(ctx, perms(9, ["admin.users"])), 5, form({})).problems).toEqual({});
  });

  it("are asked of members who haven't filled them in", async () => {
    const { ctx, store } = await board([city, optional]);
    expect(await missingRequired(ctx, 5, "en")).toEqual(["City"]);
    await store.save("user", 5, city.key, "Leeds");
    expect(await missingRequired(ctx, 5, "en")).toEqual([]);
  });
});

it("names imported fields in the reader's language (#133)", () => {
  for (const { key, ...titles } of Object.values(STANDARD_TITLES))
    for (const locale of ["en", "pl"] as const) {
      // The other language as the stored name: only a translation can give the right one.
      const stored = titles[locale === "en" ? "pl" : "en"];
      expect(fieldTitle({ title: stored, titleKey: key }, locale)).toBe(titles[locale]);
    }
});
