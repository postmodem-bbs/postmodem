// SPDX-License-Identifier: AGPL-3.0-or-later
// Post rendering with a per-post cache (posts.rendered + render_version) and per-reader holes.
import { type Id, nameKey, type Post, type Repositories, type User } from "@postmodem/core";
import {
  escapeHtml,
  mentionsIn,
  RENDER_VERSION,
  renderHtml,
  resolveHoles,
  type SourceText,
} from "@postmodem/markup";
import { makeUrls } from "../urls.ts";
import type { BoardCensor } from "./censor.ts";
import { type BoardSmilies, boardSmilies } from "./smilies.ts";

/** A text, with the switches a post may have (#140). */
export type PreviewText = string | { source: string; bbcode?: boolean; smilies?: boolean };

export interface Renderer {
  /** Render stale posts, then include only the private fragments this reader may see. */
  render(
    posts: Post[],
    visibleHoles?: (keys: ReadonlySet<string>) => Promise<ReadonlySet<string>>,
  ): Promise<Map<Id, string>>;
  /** Fill reader-dependent holes. */
  forReader(
    html: string,
    viewerName: string | null,
    messages: { guest: string; hiddenContent: string },
  ): string;
  /**
   * HTML for text that isn't cached (posting preview, private messages), with the reader's
   * holes filled: [you] is the reader; [hide] stays hidden (it's about topic replies).
   */
  preview(
    source: PreviewText,
    reader?: { name: string | null; messages: { guest: string; hiddenContent: string } },
    /** Link mentioned members: for posts only (ADR 0032). */
    options?: { mentions: boolean },
  ): Promise<string>;
}

/** At most this many names in a post become links (ADR 0032). */
const MENTION_LINKS = 50;
const BBCODE = "bbcode-phpbb2";
/** Cached links use phpBB2's addresses, which every URL style accepts (ADR 0012). */
const classic = makeUrls("classic");

/**
 * Links to the members mentioned in these sources, found with one query. The address is phpBB2's:
 * it leads to the profile in every URL style, so a cached link survives a change of style.
 */
async function mentionLinks(repos: Repositories, sources: SourceText[]) {
  const names = sources.flatMap((source) => mentionsIn(source, MENTION_LINKS));
  const members: Map<string, User> = names.length ? await repos.users.byUsernames(names) : new Map();
  return (source: SourceText) => {
    if (!members.size) return undefined;
    const linked = new Set(mentionsIn(source, MENTION_LINKS));
    return (name: string) => {
      const user = linked.has(name) ? members.get(nameKey(name)) : undefined;
      return user?.status === "active" ? classic.user(user) : null;
    };
  };
}

interface Fragment {
  key: string;
  html: string;
}

interface CachedPost {
  html: string;
  fragments: Fragment[];
}

const cacheMarker = "<!--pm-render-cache-->";
const fragmentMarker = /<!--pm-render-fragment:(\d+)-->/g;

export function createRenderer(
  repos: Repositories,
  tags: ReadonlyMap<string, string> = new Map(),
  censor: BoardCensor = { text: (text) => text, version: () => "" },
  smilies: BoardSmilies = boardSmilies(repos),
): Renderer {
  const tagKey = JSON.stringify([...tags].sort());
  // What the stored HTML depends on besides the post: packages' tags, the censor's list
  // (#138) and the smilies (#139). Each reader's page checks it, so a changed list needs no
  // sweep over the posts and every replica follows with its settings refresh. Plain HTML means
  // none of them applies.
  const cachePrefix = () => {
    const words = censor.version();
    const sm = smilies.version;
    return tags.size || words || sm ? `${cacheMarker}${tagKey}${words}/${sm}\n` : "";
  };

  const prepare = (post: Post, mention?: (name: string) => string | null): CachedPost => {
    const fragments: Fragment[] = [];
    const html =
      post.format === BBCODE
        ? renderHtml(post, {
            smilies: post.smilies ? [...smilies.list] : [],
            censor: censor.text,
            mention,
            captureHole(tag, render) {
              const key = tags.get(tag);
              if (!key) return;
              const html = render();
              const index = fragments.push({ key, html }) - 1;
              return `<!--pm-render-fragment:${index}-->`;
            },
          })
        : escapeHtml(censor.text(post.source)).replace(/\n/g, "<br>");
    return { html, fragments };
  };

  const readCache = (post: Post, prefix: string): CachedPost | undefined => {
    const cached = post.rendered;
    if (post.renderVersion !== RENDER_VERSION || cached === null) return;
    if (!prefix) {
      if (!cached.startsWith(cacheMarker)) return { html: cached, fragments: [] };
      return;
    }
    if (!cached.startsWith(prefix)) return;
    try {
      const parsed: CachedPost = JSON.parse(cached.slice(prefix.length));
      if (typeof parsed.html === "string" && Array.isArray(parsed.fragments)) return parsed;
    } catch {
      // A stale or unreadable cache can always be rebuilt from the post.
    }
  };

  return {
    async render(posts, visibleHoles) {
      await smilies.ready();
      const prepared = new Map<Id, CachedPost>();
      const keys = new Set<string>();
      const prefixNow = cachePrefix();
      const cached = new Map(posts.map((post) => [post.id, readCache(post, prefixNow)]));
      const stale = posts.filter((post) => !cached.get(post.id) && post.format === BBCODE);
      const mentions = await mentionLinks(repos, stale);
      for (const post of posts) {
        let entry = cached.get(post.id);
        if (!entry) {
          // The lists can change during a wait: the prefix and the HTML must be of one moment.
          const prefix = cachePrefix();
          entry = prepare(post, mentions(post));
          const stored = prefix ? prefix + JSON.stringify(entry) : entry.html;
          await repos.posts.setRendered(post.id, stored, RENDER_VERSION, post);
        }
        for (const fragment of entry.fragments) keys.add(fragment.key);
        prepared.set(post.id, entry);
      }
      const visible = visibleHoles && keys.size ? await visibleHoles(keys) : new Set<string>();
      return new Map(
        [...prepared].map(([id, { html, fragments }]) => {
          // Children are captured before their parent, so only earlier indices may be nested.
          const fill = (text: string, before: number): string =>
            text.replace(fragmentMarker, (_marker, index: string) => {
              const n = Number(index);
              const fragment = n < before ? fragments[n] : undefined;
              return fragment && visible.has(fragment.key) ? fill(fragment.html, n) : "<!--pm-hole:hide-->";
            });
          return [id, fill(html, fragments.length)];
        }),
      );
    },
    forReader: (html, viewerName, messages) => resolveHoles(html, { viewerName, messages }),
    preview: async (source, reader, options) => {
      const mention = options?.mentions ? (await mentionLinks(repos, [source]))(source) : undefined;
      await smilies.ready();
      const smiley = typeof source === "string" || source.smilies !== false;
      const html = renderHtml(source, {
        smilies: smiley ? [...smilies.list] : [],
        censor: censor.text,
        mention,
      });
      return reader ? resolveHoles(html, { viewerName: reader.name, messages: reader.messages }) : html;
    },
  };
}
