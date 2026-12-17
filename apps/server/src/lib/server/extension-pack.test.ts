// SPDX-License-Identifier: AGPL-3.0-or-later
// `postmodem ext pack` (#212): every theme in the repository's extensions/ folder packs, the
// archive is what a board reads back, and a bundle that fails a board's checks gives no file.
import { cp, mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { allowedFiles, bundleDigest, readArchive, readDirectory } from "./extension-files.ts";
import { packExtension } from "./extension-pack.ts";
import { themeLoader } from "./theme-bundles.ts";

const sources = new URL("../../../../../extensions/", import.meta.url).pathname;
const allowed = allowedFiles({ theme: themeLoader });
const ids = (await readdir(sources, { withFileTypes: true }))
  .filter((e) => e.isDirectory())
  .map((e) => e.name);

describe("the repository's themes", () => {
  it("are the 16 themes of #169", () => {
    expect(ids).toHaveLength(16);
  });

  it.each(ids)("%s packs, and the archive holds exactly its files", (id) => {
    const { packed, problem } = packExtension(join(sources, id));
    expect(problem).toBeNull();
    expect(packed!.id).toBe(id);
    expect(packed!.digest).toBe(bundleDigest(readDirectory(join(sources, id), allowed)));
    expect(bundleDigest(readArchive(packed!.bytes, allowed))).toBe(packed!.digest);
    // Reproducible: the same files give the same bytes.
    expect(packExtension(join(sources, id)).packed!.bytes).toEqual(packed!.bytes);
  });
});

describe("a bundle that fails a check", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "pm-pack-"));
    await cp(join(sources, "summit"), join(dir, "summit"), { recursive: true });
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it("isn't packed when its directory name isn't its ID", async () => {
    await cp(join(dir, "summit"), join(dir, "other"), { recursive: true });
    expect(packExtension(join(dir, "other"))).toEqual({
      packed: null,
      problem: { code: "manifest", detail: "id" },
    });
  });

  it("isn't packed with a file a board refuses", async () => {
    await writeFile(join(dir, "summit", "notes.txt"), "x");
    expect(packExtension(join(dir, "summit")).problem).toEqual({ code: "unreadable", detail: "notes.txt" });
  });

  it("isn't packed with CSS outside the allow list", async () => {
    await writeFile(join(dir, "summit", "theme.css"), "body { background: url(https://example.com/x.png); }");
    expect(packExtension(join(dir, "summit")).problem).toMatchObject({ code: "css" });
  });

  it("isn't packed for an extension API it doesn't support", () => {
    expect(packExtension(join(dir, "summit"), "2.0.0").problem).toEqual({ code: "engine", detail: "^1.0.0" });
  });

  it("isn't packed when the directory is missing", () => {
    expect(packExtension(join(dir, "nothing")).problem).toMatchObject({ code: "unreadable" });
  });
});
