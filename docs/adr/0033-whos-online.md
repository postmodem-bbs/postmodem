# ADR 0033 — Who's online: last pages on sessions, guests as keyed hashes, the record in a table

- Status: accepted · 2026-12-24 · amends [ADR 0016](0016-accounts-and-sessions.md) (what a session holds) and, for
  naming topics, is an exception to [ADR 0004](0004-core-is-vanilla-phpbb2.md) ·
  [#142](https://github.com/postmodem-bbs/postmodem/issues/142)

## Context

phpBB2 counted members, hidden members and guests, kept the record, and had viewonline.php, which
said which forum each member was in. It wrote a session row on every page view, with the guest's
IP address. Postmodem may not write, hash or scan on each request, may run as several replicas, and
stores no more about people than it needs. #142 asks for the forum or the topic.
PACKAGES.md leaves "who read this topic" to the topic-viewers package, off by default and without
times.

## Decision

- **Pages are noted in memory and saved every 10 seconds** by each web process.
- **A session holds the last page its member opened**: a kind from a fixed list, a forum or topic
  id, and the time. Never a history or a URL. It goes with the session, or about 20 minutes after
  the member's last page (online means seen in the last 10; a timer clears the rest).
- **The page names a forum or topic only to viewers who may read it now.** Everything else,
  private pages included, is one identical "Elsewhere on the board".
- **The topic is named, not only its forum**, unless the member hides their online status. Unlike
  topic-viewers, this is one member's current page, kept for minutes, not a list of a topic's readers.
- **Guests are counted, not listed.** Their address (IPv6: its /56 network) is hashed with
  HMAC-SHA256 under the board's secret key before it is stored, and deleted within the hour. No cookie.
- **Signing in ends the guest entry before the session exists**, saved at once rather than with the
  next batch: otherwise another replica could count one person twice and raise a record that never
  falls. It is one hash in a sign-in, which hashes a password or a token anyway; the rule against
  crypto per request is about hooks and layouts.
- **Guests may open the page**, whatever core.memberlist.guests says. Search engines are told not
  to index it.
- **The record is a row of its own, not a setting.** It is measured, not chosen, and must only rise,
  in one statement, whichever replica writes it.

## Consequences

- Counts and locations can be 10 to 15 seconds behind.
- Whoever has both the database and the secret key can find a guest's IPv4 address by trying them
  all, for guests of the last minutes or in a backup. Backups don't contain the key.
- Guests behind one address count once; crawlers count. A botnet can set a record that
  stays, and so can one visitor with a large IPv6 block: a /48, which providers do hand out, is 256
  networks of /56.
- Boards with their own privacy notice must add a paragraph about this.
