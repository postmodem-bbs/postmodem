// SPDX-License-Identifier: AGPL-3.0-or-later
// phpBB2's smiley packs (#139): a `.pak` text file, one smiley per line as
// `image=+:description=+:code` (with more codes after more `=+:`), next to its images. phpBB2
// read both from its smilies directory over FTP; here an admin uploads them, loose or in one
// ZIP, and gets the same ZIP back as an export. Everything in a pack is untrusted.
import type { Smiley } from "@postmodem/core";
import { fromPhpbb2SmileyCode } from "@postmodem/markup";
import { strToU8, Unzip, UnzipInflate, zipSync } from "fflate";
import {
  builtInImage,
  readSmileyCode,
  readSmileyDescription,
  readSmileyImage,
  SMILEY_IMAGE_BYTES,
  SMILIES_MAX,
  storeSmileyImage,
} from "./smilies.ts";

const DELIMITER = "=+:";
const PAK_BYTES = 256 * 1024;
/** Unpacked: a small ZIP can hold far more than it weighs. */
const TOTAL_BYTES = 8 * 1024 * 1024;
const FILES_MAX = 2 * SMILIES_MAX;
const UNZIP_CHUNK = 16 * 1024;

export type PackProblem = "empty" | "pack-large" | "pack-unreadable" | "pack-several";

export interface PackSmiley {
  code: string;
  image: string;
  emotion: string;
}

const extension = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
/** A file's name without its folders, however the pack's maker wrote them. */
const baseName = (path: string) => path.split(/[\\/]/).at(-1)!.trim();
const wanted = (name: string) => ["pak", "gif", "png", "jpg", "jpeg", "webp"].includes(extension(name));
const limitFor = (name: string) => (extension(name) === "pak" ? PAK_BYTES : SMILEY_IMAGE_BYTES);

/** Old packs are in their language's code page: Central European, as Przemo's boards were. */
function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1250").decode(bytes);
  }
}

/** The smilies a `.pak` lists, and how many lines or codes couldn't be read. */
export function parsePak(text: string): { smilies: PackSmiley[]; unreadable: number } {
  const smilies: PackSmiley[] = [];
  let unreadable = 0;
  for (const line of text.split(/\r\n?|\n/)) {
    if (!line.trim()) continue;
    const [image = "", emotion = "", ...codes] = line.split(DELIMITER);
    const name = baseName(image);
    if (!name || !codes.length) {
      unreadable++;
      continue;
    }
    for (const typed of codes) {
      // phpBB2 kept "<" and ">" in codes as entities, and exported them so.
      const code = readSmileyCode(fromPhpbb2SmileyCode(typed));
      if (code)
        smilies.push({ code, image: name, emotion: readSmileyDescription(fromPhpbb2SmileyCode(emotion)) });
      else unreadable++;
    }
  }
  return { smilies, unreadable };
}

/** The pack files in a ZIP, by path; others are left packed. Null if it can't be read. */
function unzipPack(bytes: Uint8Array): Map<string, Uint8Array> | PackProblem {
  const files = new Map<string, Uint8Array[]>();
  const finished = new Set<string>();
  let total = 0;
  let entries = 0;
  let problem: PackProblem | null = null;
  const unzip = new Unzip();
  unzip.register(UnzipInflate);
  unzip.onfile = (file) => {
    if (problem) return;
    if (++entries > FILES_MAX) {
      problem = "pack-large";
      return;
    }
    // macOS puts a hidden twin of every file in __MACOSX/._name.
    if (!wanted(file.name) || baseName(file.name).startsWith(".") || files.has(file.name)) return;
    const parts: Uint8Array[] = [];
    files.set(file.name, parts);
    let size = 0;
    file.ondata = (error, chunk, final) => {
      if (problem) return;
      if (error) {
        problem = "pack-unreadable";
        return;
      }
      size += chunk.length;
      total += chunk.length;
      if (size > limitFor(file.name) || total > TOTAL_BYTES) {
        problem = "pack-large";
        return;
      }
      parts.push(chunk);
      if (final) finished.add(file.name);
    };
    file.start();
  };
  try {
    for (let at = 0; at < bytes.length && !problem; at += UNZIP_CHUNK)
      unzip.push(bytes.subarray(at, at + UNZIP_CHUNK), at + UNZIP_CHUNK >= bytes.length);
  } catch {
    problem ??= "pack-unreadable";
  }
  if (problem) return problem;
  // Anything that isn't a ZIP gives no entries rather than an error, and a cut one unfinished files.
  if (!entries || finished.size !== files.size) return "pack-unreadable";
  return new Map([...files].map(([name, parts]) => [name, Buffer.concat(parts)]));
}

export interface ReadPack {
  smilies: PackSmiley[];
  /** Lines or codes that couldn't be read. */
  unreadable: number;
  /** The pack's images by name, in lower case: packs were made on Windows. */
  images: Map<string, Uint8Array>;
}

/**
 * Reads the uploaded files: a ZIP, or a `.pak` and images. Images without any `.pak` get their
 * names as codes (`:beer:` for beer.gif), so a folder of images can be added at once.
 */
export async function readPack(uploads: readonly File[]): Promise<ReadPack | { problem: PackProblem }> {
  const images = new Map<string, Uint8Array>();
  const names: string[] = [];
  const paks: Uint8Array[] = [];
  const add = (path: string, bytes: Uint8Array) => {
    if (extension(path) === "pak") paks.push(bytes);
    else {
      names.push(baseName(path));
      images.set(baseName(path).toLowerCase(), bytes);
    }
  };
  let total = 0;
  for (const file of uploads) {
    if (!file.size) continue;
    total += file.size;
    if (total > TOTAL_BYTES) return { problem: "pack-large" };
    if (extension(file.name) === "zip") {
      const files = unzipPack(new Uint8Array(await file.arrayBuffer()));
      if (typeof files === "string") return { problem: files };
      for (const [path, bytes] of files) add(path, bytes);
    } else if (wanted(file.name)) {
      if (file.size > limitFor(file.name)) return { problem: "pack-large" };
      add(file.name, new Uint8Array(await file.arrayBuffer()));
    }
  }
  if (paks.length > 1) return { problem: "pack-several" };
  if (paks[0]) return { ...parsePak(decodeText(paks[0])), images };
  if (!names.length) return { problem: "empty" };
  const smilies: PackSmiley[] = [];
  let unreadable = 0;
  for (const image of names) {
    const name = image
      .replace(/\.[^.]*$/, "")
      .replace(/^icon_/i, "")
      .normalize("NFC");
    const code = name ? readSmileyCode(`:${name}:`) : null;
    if (code) smilies.push({ code, image, emotion: readSmileyDescription(name.replace(/[_-]+/g, " ")) });
    else unreadable++;
  }
  return { smilies, unreadable, images };
}

/**
 * Stores the images a pack's smilies use and returns the smilies with their stored paths. An
 * image that isn't in the pack may already be on the board, as in phpBB2's directory: a
 * built-in one, or one the import copied.
 */
export async function storePackImages(
  dataDir: string,
  pack: Pick<ReadPack, "smilies" | "images">,
): Promise<{ smilies: PackSmiley[]; withoutImage: string[] }> {
  const stored = new Map<string, string | null>();
  const resolve = async (name: string) => {
    const bytes = pack.images.get(name.toLowerCase());
    if (bytes) {
      const saved = await storeSmileyImage(dataDir, bytes);
      return "image" in saved ? saved.image : null;
    }
    if (builtInImage(name)) return name;
    return wanted(name) && (await readSmileyImage(dataDir, name)) ? name : null;
  };
  const smilies: PackSmiley[] = [];
  const withoutImage: string[] = [];
  for (const s of pack.smilies.slice(0, SMILIES_MAX)) {
    let image = stored.get(s.image);
    if (image === undefined) {
      image = await resolve(s.image);
      stored.set(s.image, image);
    }
    if (image) smilies.push({ ...s, image });
    else withoutImage.push(s.image);
  }
  return { smilies, withoutImage: [...new Set(withoutImage)] };
}

/** The board's smilies as a ZIP: `smilies.pak` as phpBB2 wrote it, and the images it names. */
export async function exportPack(dataDir: string, list: readonly Smiley[]): Promise<Uint8Array> {
  const names = new Map<string, string>();
  const files: Record<string, Uint8Array> = {};
  const lines: string[] = [];
  for (const s of list) {
    let name = names.get(s.image);
    if (!name) {
      // Two folders may each have a smile.gif.
      const base = baseName(s.image);
      name = base;
      const taken = new Set([...names.values()].map((n) => n.toLowerCase()));
      for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${n}-${base}`;
      names.set(s.image, name);
      // Built-in images are on every Postmodem board; an import finds them by name.
      const bytes = await readSmileyImage(dataDir, s.image);
      if (bytes) files[name] = bytes;
    }
    // An imported board's codes may hold what a line can't.
    const code = readSmileyCode(s.code);
    if (code) lines.push([name, readSmileyDescription(s.emotion), code].join(DELIMITER));
  }
  return zipSync({ "smilies.pak": strToU8(`${lines.join("\n")}\n`), ...files }, { level: 6 });
}
