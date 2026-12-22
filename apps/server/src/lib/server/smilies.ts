// SPDX-License-Identifier: AGPL-3.0-or-later
// The board's smilies (#139): the list this process renders with, the images admins upload, and
// phpBB2's changes to it (admin_smilies.php). Images live in <dataDir>/uploads/smilies, named by
// content; the built-in ones ship with the app (static/smilies).
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Repositories, Smiley } from "@postmodem/core";
import { type SupportedLocale, translator } from "@postmodem/i18n";
import { smileyUrl } from "@postmodem/markup";
import { type EditorSmilies, type ShownSmiley, SMILIES_IN_EDITOR } from "../smilies.ts";
import { EXTENSIONS, readImageInfo, stripMetadata } from "./images.ts";
import { inside, uploadsDir } from "./uploads.ts";

/** phpBB2's column widths (smilies.code, smilies.emoticon). */
export const SMILEY_CODE_MAX = 50;
export const SMILEY_DESCRIPTION_MAX = 75;
/** Every code is part of one expression run over every rendered text. */
export const SMILIES_MAX = 1000;
export const SMILEY_IMAGE_BYTES = 128 * 1024;
/** Wide enough for the "sign" smilies of old packs; a smiley sits in a line of text. */
export const SMILEY_IMAGE_PIXELS = 200;

/** What a new phpBB2 board had, with Postmodem's own images: code, image, description's key. */
export const BUILT_IN_SMILIES: readonly (readonly [code: string, image: string, key: string])[] = [
  [":-)", "smile.svg", "smile"],
  [":)", "smile.svg", "smile"],
  [";-)", "wink.svg", "wink"],
  [";)", "wink.svg", "wink"],
  [":-D", "grin.svg", "grin"],
  [":D", "grin.svg", "grin"],
  [":-(", "sad.svg", "sad"],
  [":(", "sad.svg", "sad"],
  [":lol:", "lol.svg", "lol"],
  ["8-)", "cool.svg", "cool"],
  [":-P", "razz.svg", "razz"],
  [":P", "razz.svg", "razz"],
  [":-o", "surprised.svg", "surprised"],
  [":shock:", "shock.svg", "shock"],
  [":-?", "confused.svg", "confused"],
  [":-x", "mad.svg", "mad"],
  [":oops:", "oops.svg", "oops"],
  [":cry:", "cry.svg", "cry"],
  [":evil:", "evil.svg", "evil"],
  [":twisted:", "twisted.svg", "twisted"],
  [":roll:", "roll.svg", "roll"],
  [":-|", "neutral.svg", "neutral"],
  [":mrgreen:", "mrgreen.svg", "mrgreen"],
  [":!:", "exclaim.svg", "exclaim"],
  [":?:", "question.svg", "question"],
  [":idea:", "idea.svg", "idea"],
  [":arrow:", "arrow.svg", "arrow"],
];

export const builtInImage = (name: string) => BUILT_IN_SMILIES.some(([, image]) => image === name);

/** The smilies in use: loaded once, and read again with every settings refresh. */
export interface BoardSmilies {
  /** In the board's order. */
  readonly list: readonly Smiley[];
  /** Names what rendering depends on ("" without smilies), so HTML cached with others isn't used. */
  readonly version: string;
  /** Loads the list unless it already is. */
  ready(): Promise<void>;
  reload(): Promise<void>;
}

export function boardSmilies(repos: { smilies: Pick<Repositories["smilies"], "all"> }): BoardSmilies {
  let list: readonly Smiley[] = [];
  let version = "";
  let loaded: Promise<void> | undefined;
  const reload = async () => {
    const fresh = await repos.smilies.all();
    // Not the order: moving a smiley changes no post.
    const rendered = fresh.map((s) => JSON.stringify([s.code, s.image, s.emotion])).sort();
    version = fresh.length ? createHash("sha256").update(rendered.join("\n")).digest("hex").slice(0, 16) : "";
    list = fresh;
  };
  return {
    get list() {
      return list;
    },
    get version() {
      return version;
    },
    reload: () => {
      loaded = reload();
      return loaded;
    },
    async ready() {
      loaded ??= reload();
      try {
        await loaded;
      } catch (e) {
        // The next page tries again.
        loaded = undefined;
        throw e;
      }
    },
  };
}

/** The list as readers pick from it: each image once, with all its codes. */
export function shownSmilies(list: readonly Smiley[]): ShownSmiley[] {
  const byImage = new Map<string, ShownSmiley>();
  for (const s of list) {
    const known = byImage.get(s.image);
    if (known) known.codes.push(s.code);
    else byImage.set(s.image, { url: smileyUrl(s.image), description: s.emotion || s.code, codes: [s.code] });
  }
  return [...byImage.values()];
}

/** What a form with a message box shows next to it. */
export async function editorSmilies(ctx: { smilies: BoardSmilies }): Promise<EditorSmilies> {
  await ctx.smilies.ready();
  const all = shownSmilies(ctx.smilies.list);
  return { first: all.slice(0, SMILIES_IN_EDITOR), more: all.length > SMILIES_IN_EDITOR };
}

const oneLine = (text: string) =>
  text
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

/** A code as typed, or null: one line, with something visible, and nothing a pack can't hold. */
export function readSmileyCode(typed: string): string | null {
  const code = typed.trim();
  return code && code === oneLine(code) && [...code].length <= SMILEY_CODE_MAX && !code.includes("=+:")
    ? code
    : null;
}

/** A description as typed, cut to its limit; empty is allowed (the code stands in for it). */
export const readSmileyDescription = (typed: string) =>
  [...oneLine(typed.replaceAll("=+:", " "))].slice(0, SMILEY_DESCRIPTION_MAX).join("");

export type SmileyImageProblem = "empty" | "large" | "type" | "dimensions";

/** Checks an uploaded image, drops its metadata and stores it. Returns its path in the store. */
export async function storeSmileyImage(
  dataDir: string,
  bytes: Uint8Array,
): Promise<{ image: string } | { problem: SmileyImageProblem }> {
  if (!bytes.length) return { problem: "empty" };
  if (bytes.length > SMILEY_IMAGE_BYTES) return { problem: "large" };
  const info = readImageInfo(bytes);
  const clean = info && stripMetadata(bytes, info.type);
  if (!clean) return { problem: "type" };
  if (info.width > SMILEY_IMAGE_PIXELS || info.height > SMILEY_IMAGE_PIXELS) return { problem: "dimensions" };
  const hash = createHash("sha256").update(clean).digest("hex").slice(0, 32);
  const image = `upload/${hash}${EXTENSIONS[info.type]}`;
  const full = inside(uploadsDir(dataDir), `smilies/${image}`);
  if (!full) return { problem: "type" };
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, clean);
  return { image };
}

/** A stored image's bytes, or null if there is no such file. */
export async function readSmileyImage(dataDir: string, image: string): Promise<Uint8Array | null> {
  const full = inside(uploadsDir(dataDir), `smilies/${image}`);
  return full ? readFile(full).catch(() => null) : null;
}

type Refused = { error: string; status: 400 | 404 };

/**
 * Changes the list with its audit entry, one change at a time on every replica: the settings
 * lock is the board's one lock for admins' changes (as faq.ts, censor.ts). The change must
 * refuse before it writes. This process renders with the new list at once, others with their
 * next settings refresh.
 */
export async function changeSmilies<T extends object>(
  locals: App.Locals,
  change: (
    repos: Repositories,
    list: Smiley[],
  ) => Promise<
    Refused | { result: T; audit?: { action: string; id?: number; details: Record<string, unknown> } }
  >,
): Promise<Refused | T> {
  const { ctx } = locals;
  const out = await ctx.db.updateSettings(async (_store, repos) => {
    const done = await change(repos, await repos.smilies.all());
    if ("result" in done && done.audit)
      await repos.audit.append({
        actorId: locals.user?.id ?? null,
        action: done.audit.action,
        targetType: "smiley",
        targetId: String(done.audit.id ?? ""),
        details: done.audit.details,
      });
    return done;
  });
  if (!("result" in out)) return out;
  await ctx.smilies.reload();
  return out.result;
}

/** Puts the smilies in this order, writing only the ones that moved. */
export async function orderSmilies(repos: Pick<Repositories, "smilies">, list: readonly Smiley[]) {
  for (const [position, s] of list.entries())
    if (s.position !== position) await repos.smilies.update(s.id, { position });
}

/** Adds the built-in smilies whose codes are free, after the others. Returns how many. */
export async function addBuiltInSmilies(
  repos: Pick<Repositories, "smilies">,
  locale: SupportedLocale,
): Promise<number> {
  const t = translator(locale);
  const list = await repos.smilies.all();
  const taken = new Set(list.map((s) => s.code));
  const free = BUILT_IN_SMILIES.filter(([code]) => !taken.has(code)).slice(
    0,
    Math.max(0, SMILIES_MAX - list.length),
  );
  let position = nextPosition(list);
  for (const [code, image, key] of free)
    await repos.smilies.create({ code, image, emotion: t(`smiley-${key}`), position: position++ });
  return free.length;
}

export const nextPosition = (list: readonly Smiley[]) => (list.at(-1)?.position ?? -1) + 1;
