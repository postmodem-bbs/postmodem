// SPDX-License-Identifier: AGPL-3.0-or-later
// The address of a search (#143), with phpBB2's parameter names and values:
//   /search.php?search_keywords=…&search_author=…&search_forum=ID&search_terms=any
//     &show_results=topics&search_time=DAYS&sort_by=0…4&sort_dir=ASC&start=N
//   /search.php?search_id=newposts | egosearch | unanswered
// Every option is checked against a list of what it may be, and anything else means the
// default: an old or tampered link never fails, and nothing from it reaches a query as text.
// Pure: the server and the page both use it.

/** The ready-made searches, in phpBB2's order. */
export const SHORTCUTS = ["newposts", "egosearch", "unanswered"] as const;
export type Shortcut = (typeof SHORTCUTS)[number];

/** How far back to look, in days; 0 is any time. */
export const SEARCH_DAYS = [0, 1, 7, 14, 30, 90, 180, 364] as const;
/** Time, post subject, topic title, author, forum. */
export const SEARCH_SORTS = [0, 1, 2, 3, 4] as const;
export type SearchSort = (typeof SEARCH_SORTS)[number];

export interface SearchForm {
  keywords: string;
  author: string;
  /** 0: every forum. */
  forum: number;
  match: "all" | "any";
  show: "posts" | "topics";
  days: (typeof SEARCH_DAYS)[number];
  sort: SearchSort;
  order: "desc" | "asc";
}

export interface SearchRequest {
  form: SearchForm;
  shortcut: Shortcut | null;
  /** Przemo's name for what is `newposts` here. */
  lastVisit: boolean;
  /** Any other search_id: phpBB2 numbered each visitor's results, and they are long gone. */
  expired: boolean;
}

/** The choice whose value in the address is exactly `given`, else the first, the default. */
const choice = <T extends string | number>(given: string | null, choices: readonly T[]): T =>
  choices.find((c) => String(c) === given) ?? choices[0]!;

export function parseSearch(params: URLSearchParams): SearchRequest {
  const id = params.get("search_id") ?? "";
  const shortcut = SHORTCUTS.find((s) => s === id) ?? null;
  const lastVisit = id === "lastvisit";
  const forum = params.get("search_forum") ?? "";
  return {
    form: {
      keywords: (params.get("search_keywords") ?? "").slice(0, 200),
      author: (params.get("search_author") ?? "").trim().slice(0, 100),
      forum: /^[1-9][0-9]{0,14}$/.test(forum) ? Number(forum) : 0,
      match: choice(params.get("search_terms"), ["all", "any"]),
      show: choice(params.get("show_results"), ["posts", "topics"]),
      days: choice(params.get("search_time"), SEARCH_DAYS),
      sort: choice(params.get("sort_by"), SEARCH_SORTS),
      order: choice(params.get("sort_dir"), ["DESC", "ASC"]) === "ASC" ? "asc" : "desc",
    },
    shortcut,
    lastVisit,
    expired: id !== "" && !shortcut && !lastVisit,
  };
}

const page = (start: number) => (start ? `&start=${start}` : "");

/** A page of a search. Options left at their default aren't written. */
export function searchHref(form: SearchForm, start = 0): string {
  const { keywords, author, forum, match, show, days, sort, order } = form;
  return [
    `/search.php?search_keywords=${encodeURIComponent(keywords)}&search_author=${encodeURIComponent(author)}`,
    forum ? `&search_forum=${forum}` : "",
    match === "any" ? "&search_terms=any" : "",
    show === "topics" ? "&show_results=topics" : "",
    days ? `&search_time=${days}` : "",
    sort ? `&sort_by=${sort}` : "",
    order === "asc" ? "&sort_dir=ASC" : "",
    page(start),
  ].join("");
}

export const shortcutHref = (shortcut: Shortcut, start = 0) =>
  `/search.php?search_id=${shortcut}${page(start)}`;
