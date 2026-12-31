// SPDX-License-Identifier: AGPL-3.0-or-later
// /search.php — phpBB2's search (M2 slice 6, #143), with its parameters (lib/search.ts): by
// words, by author or both, and the three shortcuts. What is shown is made in
// lib/server/search-results.ts, always from the forums the reader may read.
import { SEARCH_RESULTS_MAX, searchTerms } from "@postmodem/core";
import { redirect } from "@sveltejs/kit";
import { parseSearch, shortcutHref } from "#lib/search.ts";
import { forRequest } from "#lib/server/packages.ts";
import { searchPlan } from "#lib/server/search.ts";
import {
  type Lookup,
  loadResults,
  newSince,
  type SearchResults,
  searchableForums,
} from "#lib/server/search-results.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ url, locals, getClientAddress, setHeaders }) => {
  const { form, shortcut, lastVisit, expired } = parseSearch(url.searchParams);
  if (lastVisit) redirect(301, shortcutHref("newposts"));
  // "Your posts" and "since your last visit" need to know whose. The way back is built from the
  // shortcut's name alone: nothing else in the address is carried through signing in.
  if (shortcut && shortcut !== "unanswered" && !locals.user)
    redirect(303, `/login.php?redirect=${encodeURIComponent(shortcutHref(shortcut))}`);

  const { ctx, user } = locals;
  const { repos } = ctx.db;
  const forums = searchableForums(locals.perms, await repos.nodes.tree());
  const base = {
    form,
    forums: forums.map((n) => ({ id: n.id, title: `${"— ".repeat(n.depth)}${n.title}` })),
    shortcut,
    /** The moment "new posts" counts from. */
    since: shortcut === "newposts" && user ? newSince(user) : null,
    limit: SEARCH_RESULTS_MAX,
    problem: null as "terms" | "author" | "throttled" | "expired" | null,
    seconds: 0,
    results: null as SearchResults | null,
  };
  const words = form.keywords.trim() !== "";
  if (!shortcut && !words && !form.author) {
    if (!expired) return base;
    setHeaders({ "x-robots-tag": "noindex" });
    return { ...base, problem: "expired" as const };
  }
  setHeaders({ "x-robots-tag": "noindex" });
  const terms = searchTerms(form.keywords);
  // Also with an author: showing all their posts would hide that the words were ignored.
  if (!shortcut && words && !terms.length) return { ...base, problem: "terms" as const };

  const now = Date.now();
  const ip = getClientAddress();
  const wait = await ctx.throttles.search.wait(ip, now);
  if (wait > 0) return { ...base, problem: "throttled" as const, seconds: Math.ceil(wait / 1000) };
  await ctx.throttles.search.fail(ip, now);

  let lookup: Lookup;
  if (shortcut === "unanswered") lookup = { kind: "unanswered" };
  else if (shortcut === "newposts") lookup = { kind: "newposts", since: base.since! };
  else if (shortcut === "egosearch") lookup = { kind: "egosearch", userId: user!.id };
  else {
    const author = form.author ? await repos.users.byUsername(form.author) : null;
    if (form.author && !author) return { ...base, problem: "author" as const };
    lookup = { kind: "search", terms, authorId: author?.id ?? null, form };
  }
  const plan = searchPlan(ctx.packages.searchContributions());
  const results = await loadResults(
    {
      repos,
      provider: ctx.externalSearch ?? repos.search,
      forums,
      locale: locals.locale,
      censor: ctx.censor.text,
      // A shortcut ignores the address, so packages don't get to read it either.
      filters: plan.filters(shortcut ? new URLSearchParams() : url.searchParams),
      excerpt: (post) => plan.excerpt(post, 240, ctx.censor.text),
      decorate: forRequest(locals).decorate,
    },
    lookup,
    url.searchParams.get("start"),
    now,
  );
  return { ...base, results };
};
