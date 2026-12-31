// SPDX-License-Identifier: AGPL-3.0-or-later
// Who's online (#142, ADR 0033): what each request leaves behind, and saving it. A page view only
// puts an entry in memory; a timer hashes guests' addresses and writes everything in one batch,
// because nothing per request may write or do crypto (AGENTS.md).
//
// Members who hide their online status (phpBB2 user_allow_viewonline, #134) are counted but not
// named, except for themselves and for members with `members.seeHidden` (administrators, as in
// phpBB2), who see them marked as hidden. The profile's "Online now" follows the same rule.
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import {
  hideOnline,
  type Id,
  type Logger,
  type Millis,
  type OnlineRepository,
  type Permissions,
  type Place,
} from "@postmodem/core";
import type { RequestEvent } from "@sveltejs/kit";
import type { Platform } from "./platform.ts";
import { readsAhead } from "./visits.ts";

/** "Online" means seen in the last 10 minutes (M1 slice 3; phpBB2 said 5). */
export const ONLINE_WINDOW_MS = 10 * 60_000;
export const ONLINE_FLUSH_MS = 10_000;
/** How much one process remembers between two flushes; the rest isn't counted (a flood). */
export const MAX_SESSIONS = 10_000;
export const MAX_GUESTS = 1_000;
const WARN_EVERY_MS = 60_000;

/** Which of these members hide their online status. */
export async function hiddenMembers(platform: Pick<Platform, "preferences">, ids: Id[]): Promise<Set<Id>> {
  const values = await platform.preferences.valuesFor(hideOnline, ids);
  return new Set(ids.filter((id) => values.get(id)));
}

/** Whether this viewer may see that a member is online, given whether the member hides it. */
export const mayShowOnline = (perms: Permissions, memberId: Id, hidden: boolean) =>
  !hidden || perms.viewer.userId === memberId || perms.can("members.seeHidden", null);

/** Pages who's online names by themselves. An allowlist: a page added later is "other", private. */
const PLACE_OF: Readonly<Record<string, Place["kind"]>> = {
  "/": "index",
  "/search.php": "search",
  "/memberlist.php": "members",
  "/groupcp.php": "groups",
  "/faq": "faq",
  "/faq/bbcode": "faq",
  "/viewonline.php": "online",
};
/** Content in any URL style (ADR 0012): its `load` sets locals.place once it lets the reader in. */
const CONTENT_ROUTES = "/-/";
/** Read ahead by the editor's smiley picker: the member hasn't gone anywhere. */
const NOT_A_PLACE = new Set(["/smilies"]);

/** Where a page view puts the member, or undefined when it says nothing about that. */
export function placeOf(routeId: string, fromLoad: Place | undefined): Place | undefined {
  if (routeId.startsWith(CONTENT_ROUTES)) return fromLoad;
  if (NOT_A_PLACE.has(routeId)) return undefined;
  return { kind: Object.hasOwn(PLACE_OF, routeId) ? PLACE_OF[routeId]! : "other", id: null };
}

/**
 * Whether the visitor was served a page: not an error, a redirect, a form post, a file, an API
 * answer or something the browser only read ahead. SvelteKit answers its client's requests for a
 * page's data with status 200 even when the page is refused or moved, and says so in the body.
 * User text can't fake that: its quotes are escaped in JSON. A member's visits are decided by the
 * route alone, before the page is made (opensPage in visits.ts, ADR 0034).
 */
export async function isPageView(event: RequestEvent, response: Response): Promise<boolean> {
  if (event.request.method !== "GET" || response.status !== 200 || !event.route.id || event.isSubRequest)
    return false;
  if (readsAhead(event.request)) return false;
  const type = response.headers.get("content-type") ?? "";
  if (!event.isDataRequest) return type.startsWith("text/html");
  if (!type.startsWith("application/json")) return true; // streamed: no page of ours does
  const body = await response.clone().text();
  return !body.startsWith('{"type":"redirect"') && !body.includes('{"type":"error"');
}

/** The eight 16-bit groups of a valid IPv6 address. */
function groups(address: string): number[] {
  const v4 = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(address);
  const hex = v4
    ? `${v4[1]}${(Number(v4[2]) * 256 + Number(v4[3])).toString(16)}:${(Number(v4[4]) * 256 + Number(v4[5])).toString(16)}`
    : address;
  const [head = "", tail] = hex.split("::");
  const parse = (part: string) => (part ? part.split(":").map((g) => Number.parseInt(g, 16)) : []);
  const [a, b] = [parse(head), parse(tail ?? "")];
  return tail === undefined ? a : [...a, ...Array<number>(8 - a.length - b.length).fill(0), ...b];
}

/**
 * What one guest is counted by: an IPv4 address, or an IPv6 address's /56 network. One household
 * or server has at least 2^64 IPv6 addresses; counting each would let one visitor set the record.
 */
export function guestKey(ip: string): string | undefined {
  const version = isIP(ip);
  if (version === 4) return ip;
  if (version !== 6) return undefined;
  const g = groups(ip.split("%")[0]!);
  if (g[5] === 0xffff && g.slice(0, 5).every((x) => x === 0))
    return [g[6]! >> 8, g[6]! & 255, g[7]! >> 8, g[7]! & 255].join(".");
  return `${[g[0]!, g[1]!, g[2]!, g[3]! & 0xff00].map((x) => x.toString(16)).join(":")}::/56`;
}

type Seen = { place: Place; at: Millis };
type Guest = { present: boolean; at: Millis };

export interface Visit {
  /** The member's session, or null for a guest. */
  sessionId: string | null;
  ip: string;
  place: Place | undefined;
  now: Millis;
}

export class OnlineTracker {
  #members = new Map<string, Seen>();
  #guests = new Map<string, Guest>();
  #flushing: Promise<void> | undefined;
  #timer: ReturnType<typeof setInterval> | undefined;
  #ignored = 0;
  readonly #warned = { full: 0, failed: 0 };
  readonly #repo: OnlineRepository;
  readonly #log: Pick<Logger, "warn">;
  readonly #hash: (key: string) => string;
  readonly #now: () => Millis;

  constructor(
    repo: OnlineRepository,
    opts: {
      secretKey: string;
      log: Pick<Logger, "warn">;
      now?: () => Millis;
      hash?: (key: string) => string;
    },
  ) {
    this.#repo = repo;
    this.#log = opts.log;
    this.#now = opts.now ?? Date.now;
    // Keyed: without the key, whoever has the database could try every IPv4 address in minutes.
    const secret = `${opts.secretKey}:online-guests`;
    this.#hash = opts.hash ?? ((key) => createHmac("sha256", secret).update(key).digest("hex").slice(0, 32));
  }

  /** Notes a page view: memory only, and it never throws, so no page can slow down or fail by it. */
  visited(visit: Visit): void {
    if (visit.sessionId !== null) {
      if (visit.place)
        this.#put(this.#members, MAX_SESSIONS, visit.sessionId, { place: visit.place, at: visit.now });
      return;
    }
    const key = guestKey(visit.ip);
    if (key) this.#put(this.#guests, MAX_GUESTS, key, { present: true, at: visit.now });
  }

  /**
   * The visitor at this address is becoming a member, so it stops counting as a guest's. It is
   * marked, not deleted: another replica may still save an earlier page view.
   *
   * Saved at once, past the flood cap, and awaited before the session is made: if both rows
   * counted even for a moment, any replica's flush could raise a record that never falls. One
   * hash and one write in a sign-in, which does both anyway; AGENTS.md's rule is about hooks and
   * layouts. It never throws: counting mustn't keep anyone out.
   */
  async signedIn(ip: string): Promise<void> {
    const key = guestKey(ip);
    if (!key) return;
    const mark = { present: false, at: this.#now() };
    try {
      await this.#repo.saveGuests([{ id: this.#hash(key), ...mark }]);
    } catch (e) {
      this.#put(this.#guests, MAX_GUESTS, key, mark); // the next flush tries again
      this.#warnFailed(e);
    }
  }

  #put<T>(map: Map<string, T>, max: number, key: string, value: T): void {
    if (map.size < max || map.has(key)) map.set(key, value);
    else {
      this.#ignored++;
      if (this.#mayWarn("full")) {
        this.#log.warn("who's online: too many visitors at once, some aren't counted", {
          ignored: this.#ignored,
        });
        this.#ignored = 0;
      }
    }
  }

  /** At most one warning of a kind a minute; never with an address in it. */
  #mayWarn(kind: "full" | "failed"): boolean {
    const now = this.#now();
    if (now - this.#warned[kind] < WARN_EVERY_MS) return false;
    this.#warned[kind] = now;
    return true;
  }

  #warnFailed(e: unknown): void {
    if (this.#mayWarn("failed"))
      this.#log.warn("could not save who's online", { error: (e as Error).message });
  }

  /** Puts entries that couldn't be saved back, unless the visitor has been seen again since. */
  #giveBack<T>(from: Map<string, T>, to: Map<string, T>, max: number) {
    for (const [key, value] of from) if (!to.has(key) && to.size < max) to.set(key, value);
  }

  /** Saves everything noted so far, then raises the record if more are online than ever. */
  flush(): Promise<void> {
    this.#flushing ??= this.#flush().finally(() => {
      this.#flushing = undefined;
    });
    return this.#flushing;
  }

  async #flush(): Promise<void> {
    const [members, guests] = [this.#members, this.#guests];
    if (!members.size && !guests.size) return; // an idle board does no work
    this.#members = new Map();
    this.#guests = new Map();
    const attempt = async (save: () => Promise<void>, undo?: () => void) => {
      try {
        await save();
      } catch (e) {
        undo?.();
        this.#warnFailed(e);
      }
    };
    await attempt(
      () => this.#repo.saveMembers([...members].map(([sessionId, seen]) => ({ sessionId, ...seen }))),
      () => this.#giveBack(members, this.#members, MAX_SESSIONS),
    );
    await attempt(
      () => this.#repo.saveGuests([...guests].map(([key, seen]) => ({ id: this.#hash(key), ...seen }))),
      () => this.#giveBack(guests, this.#guests, MAX_GUESTS),
    );
    await attempt(async () => {
      const now = this.#now();
      const s = await this.#repo.summary(now - ONLINE_WINDOW_MS, now);
      const total = s.members + s.hidden + s.guests;
      if (total > (s.record?.total ?? 0)) await this.#repo.raiseRecord(total, now);
    });
  }

  /** Started by the processes that serve pages. */
  start(intervalMs = ONLINE_FLUSH_MS): void {
    if (this.#timer) return;
    this.#timer = setInterval(() => void this.flush(), intervalMs);
    this.#timer.unref();
  }

  /** Before the database closes: saves what is left. */
  async close(): Promise<void> {
    clearInterval(this.#timer);
    await this.flush(); // one already running took only what came before it
    await this.flush();
  }
}
