// SPDX-License-Identifier: AGPL-3.0-or-later
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openTestDatabase } from "@postmodem/db/testing";
import { strToU8, unzipSync, zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spacedSmiley } from "../smilies.ts";
import { exportPack, parsePak, readPack, storePackImages } from "./smiley-packs.ts";
import {
  addBuiltInSmilies,
  BUILT_IN_SMILIES,
  orderSmilies,
  readSmileyCode,
  readSmileyDescription,
  shownSmilies,
  storeSmileyImage,
} from "./smilies.ts";

/** A GIF whose header says how big it is; `seed` makes its bytes (and stored name) differ. */
const gif = (seed = 0, width = 1, height = 1) =>
  new Uint8Array([
    ...strToU8("GIF89a"), width & 255, width >> 8, height & 255, height >> 8, 0x80, 0, 0,
    seed, 0, 0, 255, 255, 255,
    0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0, 0x3b,
  ]); // biome-ignore format: bytes
const file = (name: string, bytes: Uint8Array | string) => new File([bytes as BlobPart], name);
const smiley = (id: number, code: string, image: string, emotion = "") => ({
  id,
  code,
  image,
  emotion,
  position: id,
});

let dataDir: string;
beforeEach(() => {
  dataDir = mkdtempSync(join(tmpdir(), "pm-smilies-"));
});
afterEach(() => rmSync(dataDir, { recursive: true, force: true }));

describe("smilies", () => {
  it("reads codes and descriptions strictly", () => {
    expect(readSmileyCode("  :-) ")).toBe(":-)");
    for (const bad of ["", "  ", "a\nb", "a\0b", "a\u202eb", "a  b", "x=+:y", "x".repeat(51)])
      expect(readSmileyCode(bad)).toBeNull();
    expect(readSmileyDescription(" a\n=+: b\u202e ")).toBe("a b");
    expect(readSmileyDescription("ż".repeat(100))).toBe("ż".repeat(75));
  });

  it("ships an image for every built-in smiley, and adds only the missing ones", async () => {
    const shipped = readdirSync(join(import.meta.dirname, "../../../static/smilies")).sort();
    expect([...new Set(BUILT_IN_SMILIES.map(([, image]) => image))].sort()).toEqual(shipped);
    const db = await openTestDatabase("sqlite");
    try {
      await db.migrate();
      const r = db.repos;
      await r.smilies.create({ code: ":lol:", image: "own.gif", emotion: "Mine", position: 7 });
      expect(await addBuiltInSmilies(r, "pl")).toBe(BUILT_IN_SMILIES.length - 1);
      expect(await addBuiltInSmilies(r, "pl")).toBe(0);
      const list = await r.smilies.all();
      expect(list[0]).toMatchObject({ code: ":lol:", image: "own.gif", emotion: "Mine" });
      expect(list[1]).toMatchObject({ code: ":-)", emotion: "Uśmiech", position: 8 });
      await orderSmilies(r, [...list].reverse());
      expect((await r.smilies.all()).map((s) => s.code)).toEqual(list.map((s) => s.code).reverse());
    } finally {
      await db.close();
    }
  });

  it("shows an image once, with all its codes", () => {
    expect(
      shownSmilies([
        smiley(1, ":)", "a b.gif"),
        smiley(2, ":x", "x.gif", "X"),
        smiley(3, ":-)", "a b.gif", "Hi"),
      ]),
    ).toEqual([
      { url: "/smilies/a%20b.gif", description: ":)", codes: [":)", ":-)"] },
      { url: "/smilies/x.gif", description: "X", codes: [":x"] },
    ]);
  });

  it("keeps a code apart from the text around it", () => {
    expect(spacedSmiley("", ":)", "")).toBe(":) ");
    expect(spacedSmiley("hi", ":)", "you")).toBe(" :) ");
    expect(spacedSmiley("hi\n", ":)", " you")).toBe(":)");
  });

  it("stores images only within the limits", async () => {
    expect(await storeSmileyImage(dataDir, new Uint8Array())).toEqual({ problem: "empty" });
    expect(await storeSmileyImage(dataDir, strToU8("<svg onload='x'/>"))).toEqual({ problem: "type" });
    expect(await storeSmileyImage(dataDir, gif().subarray(0, 24))).toEqual({ problem: "type" });
    expect(await storeSmileyImage(dataDir, gif(0, 201))).toEqual({ problem: "dimensions" });
    expect(await storeSmileyImage(dataDir, new Uint8Array(128 * 1024 + 1))).toEqual({ problem: "large" });
    const saved = await storeSmileyImage(dataDir, gif());
    if ("problem" in saved) throw new Error(saved.problem);
    expect(saved.image).toMatch(/^upload\/[0-9a-f]{32}\.gif$/);
    expect(existsSync(join(dataDir, "uploads/smilies", saved.image))).toBe(true);
  });
});

describe("smiley packs", () => {
  it("reads phpBB2's lines: entities, several codes, Windows line ends", () => {
    expect(
      parsePak(
        "a.gif=+:Happy=+::-&gt;=+::->>\r\n\r\nb.gif=+:=+::b:\nnonsense\nc.gif=+:no code\n=+:x=+::x:\nd.gif=+:d=+: ",
      ),
    ).toEqual({
      smilies: [
        { code: ":->", image: "a.gif", emotion: "Happy" },
        { code: ":->>", image: "a.gif", emotion: "Happy" },
        { code: ":b:", image: "b.gif", emotion: "" },
      ],
      unreadable: 4,
    });
  });

  it("reads old Polish packs in windows-1250", async () => {
    const pak = new Uint8Array([...strToU8("a.gif=+:"), 0x9c, 0xb9, ...strToU8("=+::a:")]);
    expect(await readPack([file("x.pak", pak)])).toMatchObject({ smilies: [{ emotion: "śą" }] });
  });

  it("finds images in the pack in any case, then on the board, and nowhere else", async () => {
    mkdirSync(join(dataDir, "uploads/smilies"), { recursive: true });
    mkdirSync(join(dataDir, "secrets"));
    writeFileSync(join(dataDir, "uploads/smilies/old.gif"), gif());
    writeFileSync(join(dataDir, "secrets/key.gif"), gif());
    const names = [
      "Beer.GIF",
      "old.gif",
      "smile.svg",
      "gone.gif",
      "../../secrets/key.gif",
      "C:\\x\\..\\..",
      "bad.gif",
    ];
    const pack = await readPack([
      file("p.pak", names.map((n, i) => `${n}=+:=+::${i}:`).join("\n")),
      file("beer.gif", gif(5)),
      file("bad.gif", "<script>"),
      file("readme.html", "<script>"),
    ]);
    if ("problem" in pack) throw new Error(pack.problem);
    const out = await storePackImages(dataDir, pack);
    expect(out.smilies.map((s) => s.image)).toEqual([
      expect.stringMatching(/^upload\//),
      "old.gif",
      "smile.svg",
    ]);
    expect(out.withoutImage).toEqual(["gone.gif", "key.gif", "..", "bad.gif"]);
  });

  it("names images without a .pak after their files", async () => {
    expect(await readPack([file("icon_Big-Beer.gif", gif()), file("notes.txt", "x")])).toMatchObject({
      smilies: [{ code: ":Big-Beer:", image: "icon_Big-Beer.gif", emotion: "Big Beer" }],
      unreadable: 0,
    });
  });

  it("refuses what isn't one readable pack", async () => {
    const problem = async (...files: File[]) => ((await readPack(files)) as { problem?: string }).problem;
    const zip = zipSync({ "a.pak": strToU8("a.gif=+:=+::a:"), "a.gif": gif() }, { level: 0 });
    expect(await problem()).toBe("empty");
    expect(await problem(file("a.pak", ""))).toBe("empty");
    expect(await problem(file("a.txt", "x"))).toBe("empty");
    expect(await problem(file("a.zip", "not a zip"))).toBe("pack-unreadable");
    expect(await problem(file("a.zip", zip.subarray(0, 40)))).toBe("pack-unreadable");
    expect(await problem(file("a.pak", "x"), file("b.pak", "x"))).toBe("pack-several");
    expect(await problem(file("a.gif", new Uint8Array(128 * 1024 + 1)))).toBe("pack-large");
    // Small as a ZIP, too large unpacked: one file, and many together.
    expect(await problem(file("a.zip", zipSync({ "a.gif": new Uint8Array(1024 * 1024) })))).toBe(
      "pack-large",
    );
    const many = Object.fromEntries(
      Array.from({ length: 70 }, (_, i) => [`${i}.gif`, new Uint8Array(127 * 1024)]),
    );
    expect(await problem(file("a.zip", zipSync(many)))).toBe("pack-large");
    const entries = Object.fromEntries(
      Array.from({ length: 2001 }, (_, i) => [`${i}.txt`, new Uint8Array()]),
    );
    expect(await problem(file("a.zip", zipSync(entries)))).toBe("pack-large");
  });

  it("imports its own export, images included", async () => {
    mkdirSync(join(dataDir, "uploads/smilies/more"), { recursive: true });
    writeFileSync(join(dataDir, "uploads/smilies/x.gif"), gif(1));
    writeFileSync(join(dataDir, "uploads/smilies/more/x.gif"), gif(2));
    const zip = await exportPack(dataDir, [
      smiley(1, ":->", "x.gif", "Żółw"),
      smiley(2, ":2:", "more/x.gif"),
      smiley(3, ":-)", "smile.svg", "Smile"),
      smiley(4, ":)", "x.gif"),
    ]);
    const files = unzipSync(zip);
    expect(Object.keys(files).sort()).toEqual(["2-x.gif", "smilies.pak", "x.gif"]);
    // In a folder and with macOS's hidden twins, as people zip things.
    const zipped = Object.fromEntries(
      Object.entries(files).flatMap(([n, b]) => [
        [`pack/${n}`, b],
        [`__MACOSX/pack/._${n}`, strToU8("x")],
      ]),
    );
    const pack = await readPack([file("PACK.ZIP", zipSync(zipped))]);
    if ("problem" in pack) throw new Error(pack.problem);
    const { smilies, withoutImage } = await storePackImages(dataDir, pack);
    expect(withoutImage).toEqual([]);
    expect(smilies.map((s) => [s.code, s.emotion])).toEqual([
      [":->", "Żółw"],
      [":2:", ""],
      [":-)", "Smile"],
      [":)", ""],
    ]);
    expect(smilies[0]!.image).toBe(smilies[3]!.image);
    expect(smilies[0]!.image).not.toBe(smilies[1]!.image);
    expect(smilies[2]!.image).toBe("smile.svg");
  });
});
