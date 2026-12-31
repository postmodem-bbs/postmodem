# Moving a phpBB2 / Przemo board to Postmodem

> **Experimental.** The importer moves the core phpBB2 / Przemo data, and it is tested in CI
> against a generated Przemo board. It gets no new features until the
> [Beta phase](../milestones/Beta.md) before 1.0
> ([ADR 0024](../adr/0024-importer-work-in-the-beta-phase.md)), when every package's own data
> follows. Until then, try it on a copy and keep your old board running.

The importer reads your old board's MySQL/MariaDB database directly and fills a **fresh**
Postmodem board. Your old board stays untouched: run the import as often as you like.

## 1. Start a fresh board, but don't create an admin

Start Postmodem (solo or stack) as usual, but skip `postmodem init`: your old
administrators come along and keep their passwords.

## 2. Try a dry run

From the same machine or container, with a database user that can read the old tables:

```bash
docker compose exec postmodem /nodejs/bin/node /app/postmodem.js import przemo \
  --source 'mysql://user:password@old-db-host:3306/forum' --dry-run
```

- `--prefix phpbb_` if your tables use another prefix (`$table_prefix` in `config.php`).
- `--charset latin2|cp1250|utf8` only if the report shows text decoded the wrong way; by
  default every value is checked on its own, because old boards often mix them.
- Put the URL in a file and use `POSTMODEM_IMPORT_SOURCE_FILE` to keep the password out of
  your shell history.

The dry run reads and converts everything, then throws it away, and prints a summary. The
full report is written to the data directory (or `--report <file>`).

## 3. Import

Run the same command without `--dry-run`. If it stops (network, disk, a crash), run it
again: it continues where it stopped. A board of 200,000 posts takes a few minutes.

## 4. Read the report

- **Issues** are the oddities the importer found and handled: posts whose topic was
  deleted, posts by deleted users, text stored in the wrong charset, counters phpBB2 got
  wrong. Each lists example ids, never content.
- **Not imported** lists every table, column and setting the core didn't read, sorted by
  origin: Przemo features (private messages, attachments, Przemo's extras) that their
  packages will import, stock data nothing needs (search index, sessions, themes), and
  **data from other mods**, which nothing will import. Check that last line before you
  switch boards. If something is missing that you need, open an issue.
- Attach the file from `--report-bundle <file>` to bug reports: it holds no names or text.

## What carries over

Users (with their passwords: old MD5 and phpass hashes are upgraded at first sign-in, and
their avatars), groups and memberships, ranks, smilies, categories and forums including
Przemo sub-forums, forum permissions, topics, posts (with their
subjects, and BBCode, smilies or the signature switched off where the author did) and polls with
their original numbers and who voted in them (so nobody votes twice), the board name,
description and default language, and its avatar, signature and poll settings, the
list of censored words (HTML in their replacements is dropped), and the record of most users
ever online with its date. Members' profile fields come over too, as the next section explains.

Each forum's pruning settings come over **switched off**, so the new board deletes nothing by
itself. The report lists the forums where pruning was on (`pruning-switched-off`): switch it on
again under **Admin** → **Forums** → **Pruning** ([Pruning](administer.md#pruning-old-topics)).
Settings phpBB2 never acted on, such as 0 days, are listed as `invalid-pruning` and left out.

A phpBB2 group of the "open" type becomes a **closed** one: in phpBB2 its moderator approved every
request, which is what closed means here. In an open Postmodem group anyone joins at once
([Groups](administer.md#groups)).

Smiley and avatar images live in the old board's files, not its database. Point the import
at a copy of the old board's directory and it copies them too:

```bash
postmodem import przemo --source mysql://… --files /path/to/old/forum
```

Without `--files` the report says how many images are waiting. Remote avatars are kept only
if they are `https:` links.

phpBB2 stored passwords as unsalted MD5. They are replaced the first time each user signs in,
but accounts nobody uses keep theirs. Some months after the move, delete the leftovers; those
users can still get in through "forgot password":

```bash
postmodem user expire-legacy-passwords --inactive-months 6 --dry-run
postmodem user expire-legacy-passwords --inactive-months 6
```

`postmodem forum list` shows the imported tree with ids, and `postmodem forum recount`
fixes counters if you ever edit the database by hand.

With IP logging import enabled, legacy member addresses are dated using the member’s last
visit, so those timestamps are approximate. The Przemo importer copies IPv4 addresses
from the legacy hexadecimal fields and skips IPv6 addresses.

### Profile fields

"From" and "Website" fill the fields every board starts with. Each other old field that holds
data becomes a field of your own under **Admin** → **Profile fields**. Fields nobody filled in
aren't made. The report lists each new field, how many members have a value, and who sees it:

| Old field                           | On the new board                                                           |
| ----------------------------------- | -------------------------------------------------------------------------- |
| Occupation, interests               | Seen by everyone                                                           |
| ICQ, AIM, Yahoo, MSN                | Seen by the member and staff: these services have closed                   |
| Gadu-Gadu (Przemo)                  | Seen by everyone, if the member showed the number                          |
| Gadu-Gadu numbers their members hid | A second field, "Gadu-Gadu (hidden)", seen by the member and administrators |
| Gender (Przemo)                     | A choice of "Male" and "Female", seen by everyone                          |
| Fields you added in Przemo          | Their name, help text, type, choices, limits, places and audience          |

- **A field you had switched off** in Przemo's settings is seen only by the member and
  administrators. If guests couldn't open profiles, only members see the fields.
- **No field is required**, even if it was: a required field asks every member who left it empty.
  The report says which were, so you can switch it on again.
- **Notes for staff** that members never saw themselves aren't imported, because here members can
  always read what is stored about them. Nor are fields asked at registration and then shown to
  staff only. The report lists both (`custom-field-left-out`).
- **Values Przemo hid or that can't be read** (a choice no longer on the list, too short or too
  long, control characters) are left out and listed by member id as `unusable-field-value`.
- A list with more than 50 choices, or one over 100 characters, becomes a text field
  (`unusable-choices`). A field whose maximum is below its minimum, so that Przemo showed nothing,
  is seen only by the member and administrators (`unusable-limits`).
- Przemo's prefixes and suffixes, automatic links and pictures for choices don't come over.
  A field that some forums didn't show loses its place by posts, and stays on the profile if it
  was there.
- Przemo 1.13 boards have no Gadu-Gadu, and may have no ICQ, Yahoo or MSN. Their other fields come
  over the same way.

You can change who sees a field, or delete it, at any time. Why it works this way:
[ADR 0037](../adr/0037-imported-profile-fields.md).

## Your old links

With the default URL style (`classic`) the board answers phpBB2's own addresses
unchanged, with no redirect: `viewtopic.php?t=123&start=30`, `viewtopic.php?p=4567`,
`viewforum.php?f=7`, `profile.php?mode=viewprofile&u=42` and `index.php?c=3`. Categories got
new internal numbers, but `index.php?c=` keeps using the old ones. Przemo's sub-forum
categories became their forum, so their `index.php?c=` links go to that forum.

Search links work too: `search.php?search_author=…`, `search_keywords=…`,
`search_id=egosearch`, `unanswered` and `newposts`. Przemo's `search_id=lastvisit` leads to
`newposts`. A link with a number (`search_id=1903474214`) was one visitor's saved result list
and is gone: the page says so and offers a new search. Each member's first "new posts" list
starts at their last visit to the old board.

Prefer readable links? `postmodem settings set core.urls.style numbered` gives
`/t/123-topic-title`, and `slug` gives `/topic/topic-title`. Every style keeps working
in every setting: old links get a permanent (301) redirect to the current style, so
search engines follow along. phpBB2's `sid=` and `highlight=` parameters are dropped
the same way. See [ADR 0012](../adr/0012-configurable-permalinks.md).
