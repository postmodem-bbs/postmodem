# ADR 0029 — The FAQ is a list the board's admins edit, in core

- Status: accepted · 2026-12-08 · a deliberate exception to
  [ADR 0004](0004-core-is-vanilla-phpbb2.md) for the FAQ; changes the scope of
  [#148](https://github.com/postmodem-bbs/postmodem/issues/148) in
  [M2c.md](../milestones/M2c.md)

## Context

phpBB2 had `faq.php`: a fixed list of questions and answers read from the language pack
(`lang_faq.php`), grouped into blocks, with an index of questions at the top. `faq.php?mode=bbcode`
was the BBCode guide, written the same way. A board that wanted different answers edited the
language files on the server. Przemo added an "Admin FAQ Editor" that edited those files from
the admin panel.

The design put the FAQ in core as static text from the Fluent files, and the editor in the
`pages` add-on (DESIGN.md §6, PACKAGES.md §2.9, PARITY.md, CATALOGUE.md item 3), which would
serve the FAQ as a Markdown page once add-on pages exist (PLATFORM-SERVICES §9.4).

That leaves a vanilla board with a FAQ its admins can't change. What the FAQ has to say depends
on the board: its rules, whom to ask, what the board's own forums are for. The board's rules
and its privacy notice are already core settings an admin edits, for the same reason.
Waiting for `pages` would also tie the FAQ to the tier-1 add-on pages service (M3 at the
earliest), and a FAQ written as one Markdown page loses phpBB2's index of questions.

The BBCode guide has the opposite problem: written by hand, it falls behind whenever a tag is
added, by the core or, later, by a package's declarative tags (PLATFORM-SERVICES §11).

## Decision

The owner decided this on 2026-12-08.

**The FAQ is an ordered list of questions and answers that the board's admins edit, in core.
The BBCode guide is generated from the renderer's tags.**

- **Entries.** Each entry is a question (plain text, up to 200 characters) and an answer
  (BBCode, up to 10,000 characters), rendered by the board's renderer as a post is. The page
  lists the questions first, each linking to its answer, as phpBB2 did. No grouping into
  blocks: a board with that many questions can order them.
- **Built-in entries.** A new board starts with a FAQ that covers what Postmodem does,
  written in the Fluent files, in English and Polish. A built-in entry follows each reader's
  language until an admin changes its question or its answer; from then on it is the typed
  text for everyone, as a built-in rank or profile field is ([ADR 0027](0027-minimal-registration-and-board-defined-profile-fields.md)).
- **The editor** is an admin page (`/admin/faq`, capability `admin.config`): add an entry,
  edit it, delete it, move it up or down, and restore the built-in list. It works without
  JavaScript, and every change writes an admin audit entry.
- **Storage.** The list is one board setting, `core.faq.entries`, read from memory and kept in
  step across replicas by the settings refresh. Its default is the built-in list. It is not a
  collection: there is one list per board, and it is small.
- **The BBCode guide** lists every tag the renderer accepts, in the order of its tag table,
  each with an example rendered by the board's renderer next to its source. A tag the guide
  has no written example for still appears, with a generated one, so a new tag can't be
  missing from it. A test fails when a core tag has no written example.
- **Addresses.** `/faq` and `/faq/bbcode`; phpBB2's `faq.php` and `faq.php?mode=bbcode`
  redirect to them. The header links to the FAQ, and the editor's BBCode hint links to the guide.

## Consequences

- PACKAGES.md lists the FAQ editor as a core exception (§0.2). The `pages` add-on keeps the
  board's other static pages, in Markdown, and no longer replaces the FAQ editor; CATALOGUE.md
  item 3 moves to the core table, and DESIGN.md §6 and PARITY.md say the same.
- #148 grows by the editor, about one day.
- Markdown isn't used for the FAQ: answers are written in the same BBCode as posts, so the
  guide on the next page applies to them too.
- When packages declare markup tags (PLATFORM-SERVICES §11), the guide lists their tags from the
  same table. A tag's manifest has no example field yet; such tags get the generated example
  until one is added, which takes a change to §11.
- An imported phpBB2 board starts with the built-in FAQ, not its old `lang_faq.php`: the old
  text describes phpBB2, not this board.
