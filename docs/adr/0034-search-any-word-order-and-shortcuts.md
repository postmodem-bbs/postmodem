# ADR 0034 — Search: any word, results in a chosen order, and shortcuts

- Status: proposed · 2026-12-24 · amends [ADR 0021](0021-database-search-provider.md) (every
  word must match; results are always newest first) and the Meilisearch part of
  [CONTAINERS.md](../CONTAINERS.md#meilisearch), for
  [#143](https://github.com/postmodem-bbs/postmodem/issues/143)

## Context

phpBB2's search had more than ours: all the words or any of them, results as posts or as
topics, a time range, five orders in two directions, a search by author alone, and three
ready-made searches (`search_id=egosearch`, `unanswered` and `newposts`). They are vanilla, so
core has them in every profile ([PACKAGES.md §0.1](../PACKAGES.md)).

ADR 0021 says that providers require every term to match, and that Meilisearch sorts by date
and requires all query words. If each of the two database engines and Meilisearch did the new
options its own way, the same search would give a different order and different counts on
each: they don't sort text alike, and Meilisearch has no "any word" that finds every match.

## Decision

- **Every word is required unless the reader chooses any word.** Each word still matches as a
  prefix, except in Meilisearch's "all words", where only the last does (ADR 0021).
- **A provider only finds posts.** It returns the newest 1000 matching posts the reader may
  see, and whether there are more. It is always given the forums to look in, and never leaves
  out a hit afterwards that it has counted.
- **The core does the rest, once, for every provider.** It shows those posts, or their topics,
  in the chosen order. Text sorts by the reader's language, on the text as it is shown. With
  more than 1000 matching posts, the page says that it covers the newest 1000.
- **Meilisearch supplies candidates.** "Any word" sends it one request per word. The time range
  is checked against the database, as the forum, author and text of each hit already are. Its
  index settings don't change, so no board has to rebuild its index. If one request fails, the
  database answers the whole search.
- **Searches by author alone and the shortcuts read the board's own tables**, whichever
  provider is installed: they look for no words.
- **"New posts" counts from the end of the member's previous visit**, in every profile. As in
  phpBB2, a visit ends 60 minutes after its last page. Only opening a page starts or continues
  one, decided by the route in one place (`apps/server/src/lib/server/visits.ts`): an open tab
  updates its header and event stream by itself, also at night, and posts written before that
  would never be listed. The board keeps the one moment per member (`users.last_visit_at`) and
  shows it only to them.
- **The shortcuts are linked at the top of the board index**, where phpBB2 showed them, and on
  the search page.

## Alternatives

- Sorting and paging in each provider: three implementations with three collations, and
  Meilisearch boards would have to rebuild their index for every field that can be sorted by.
- Letting `unread-tracking` replace "new posts" with its exact list, as Przemo did: the same
  link would mean different things on different boards. That is for a later package issue.
- The shortcuts in every page's header: it is already tight on a phone.

## Consequences

- A search reads up to 1001 small rows instead of one page of them. On 300,000 posts of about 27
  words, "any word" with eight broad prefixes took 1.3 to 1.5 seconds on SQLite and 0.9 on
  Postgres ("all words" 0.8). `core.search.perMinute` limits it, and it counts the shortcuts too.
- `users.last_seen_at`, the profile's "last seen", is now when the member last opened a page. A
  tab left open no longer moves it. Sessions, and "online now" with them, still count every
  request.
- An order by title or author covers the newest 1000 matching posts, not every match.
- A new provider has one thing to do: find the newest matching posts in the given forums.
