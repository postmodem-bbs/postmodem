// SPDX-License-Identifier: AGPL-3.0-or-later
// The generic part of loading extensions from disk: the manifest of PLATFORM-SERVICES §1,
// archives checked by what they inflate to, and the digest an admin enables.
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { zipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  bundleDigest,
  checkEngine,
  checkManifest,
  EXTENSION_API_VERSION,
  ExtensionProblem,
  extensionFolder,
  MANIFEST,
  MANIFEST_SCHEMA,
  readArchive,
} from "./extension-files.ts";

const manifest = {
  $schema: MANIFEST_SCHEMA,
  id: "x",
  kind: "theme",
  tier: 1,
  mode: "declarative",
  version: "1.0.0",
  engine: "^1.0.0",
  name: { en: "X", pl: "Iks" },
};

const problem = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    if (error instanceof ExtensionProblem) return { code: error.code, detail: error.detail };
    throw error;
  }
  return null;
};

describe("the manifest", () => {
  it("follows PLATFORM-SERVICES §1", () => {
    expect(checkManifest("x", manifest)).toEqual(manifest);
  });

  it.each([
    [{ format: 1 }, "format"],
    [{ signature: "x" }, "signature"],
    [{ $schema: "https://example.com/1.json" }, "$schema"],
    [{ kind: "skin" }, "kind"],
    [{ mode: "server" }, "mode"],
    [{ tier: 3 }, "tier"],
    [{ name: "X" }, "name"],
    [{ name: { pl: "Iks" } }, "name.en"],
    [{ name: { en: "X */ a{}" } }, "name.en"],
    [{ name: { en: "X", "<b>": "X" } }, "name.<b>"],
    [{ version: "one" }, "version"],
    [{ engine: "not a range" }, "engine"],
    [{ id: "y" }, "id"],
  ])("refuses %j", (change, detail) => {
    expect(problem(() => checkManifest("x", { ...manifest, ...change }))).toEqual({
      code: "manifest",
      detail,
    });
  });

  it("checks the engine range against the extension API version", () => {
    const parsed = checkManifest("x", manifest);
    expect(problem(() => checkEngine(parsed, EXTENSION_API_VERSION))).toBeNull();
    expect(problem(() => checkEngine(parsed, "1.2.0"))).toBeNull();
    expect(problem(() => checkEngine(parsed, "2.0.0"))).toEqual({ code: "engine", detail: "^1.0.0" });
  });
});

describe("archives", () => {
  const allowed = [MANIFEST, "tokens.json"];

  it("are limited by what they inflate to, not what they declare", () => {
    // 50 MB of zeros compress to about 50 KB; the archive itself is within its limit.
    const bomb = zipSync({ "tokens.json": new Uint8Array(50 * 1024 * 1024) }, { level: 9 });
    expect(bomb.length).toBeLessThan(256 * 1024);
    expect(problem(() => readArchive(bomb, allowed))).toEqual({ code: "unreadable", detail: "tokens.json" });
  });

  it("are limited in total, too", () => {
    const big = new Uint8Array(60 * 1024).fill(32);
    const archive = zipSync({ [MANIFEST]: big, "tokens.json": big, "theme.css": big, "x.json": big });
    expect(problem(() => readArchive(archive, [...allowed, "theme.css", "x.json"]))?.code).toBe("unreadable");
  });

  it("refuse files a kind doesn't use, and anything that isn't a ZIP", () => {
    expect(problem(() => readArchive(zipSync({ "extra.js": new Uint8Array(1) }), allowed))).toEqual({
      code: "unreadable",
      detail: "extra.js",
    });
    expect(problem(() => readArchive(Buffer.from("not a zip at all"), allowed))?.code).toBe("unreadable");
  });
});

describe("the folder", () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "pm-extension-files-"));
  });
  afterEach(() => rm(root, { recursive: true, force: true }));

  const files = { [MANIFEST]: Buffer.from(JSON.stringify(manifest)), "tokens.json": Buffer.from("{}") };
  const folder = () =>
    extensionFolder(join(root, "extensions"), "1.0.0", {
      theme: { files: ["tokens.json"], load: (m) => m.id },
    });

  it("gives a directory and a ZIP with the same files the same digest", async () => {
    await mkdir(join(root, "extensions", "x"), { recursive: true });
    for (const [name, bytes] of Object.entries(files))
      await writeFile(join(root, "extensions", "x", name), bytes);
    const [fromDirectory] = folder().scan()!;
    await rm(join(root, "extensions", "x"), { recursive: true });
    await writeFile(join(root, "extensions", "x.pmext"), zipSync(files));
    const [fromArchive] = folder().scan()!;
    expect(fromDirectory).toMatchObject({ value: "x", problem: null, digest: bundleDigest(files) });
    expect(fromArchive?.digest).toBe(fromDirectory?.digest);
    expect(bundleDigest({ ...files, "tokens.json": Buffer.from("{ }") })).not.toBe(fromDirectory?.digest);
  });

  it("refuses unknown files in a directory, as in a ZIP", async () => {
    await mkdir(join(root, "extensions", "x"), { recursive: true });
    for (const [name, bytes] of Object.entries(files))
      await writeFile(join(root, "extensions", "x", name), bytes);
    const scanner = folder();
    expect(scanner.scan()![0]?.problem).toBeNull();
    await writeFile(join(root, "extensions", "x", "extra.js"), "");
    expect(scanner.scan()![0]?.problem).toEqual({ code: "unreadable", detail: "extra.js" });
  });

  it("is empty when there is no folder, and keeps nothing from before", async () => {
    expect(folder().scan()).toEqual([]);
  });
});
