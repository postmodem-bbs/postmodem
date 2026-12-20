# ADR 0032 — Posts are written in BBCode only; mentions are core

- Status: proposed · 2026-12-20 · the owner dropped Markdown on 2026-12-20; mentions in core
  await their review. A deliberate exception to [ADR 0004](0004-core-is-vanilla-phpbb2.md)
  for mentions; changes the scope of
  [#40](https://github.com/postmodem-bbs/postmodem/issues/40) in [M2.md](../milestones/M2.md)

## Context

M2's slice 12 planned "Markdown input and mentions", and DESIGN.md described posts written in
Markdown and BBCode together. No document said how either would work, and neither is in
PACKAGES.md: they come from neither phpBB2 nor Przemo.

Markdown would mostly be a second way to write what BBCode already does (`**text**` for
`[b]text[/b]`). Both in one post needs rules for every place they overlap (`[*]` and `*`,
`[url]` and `[text](link)`), ordinary text would change meaning (`2 * 3 * 4`, a line starting
with `#`), and everything that reads a post's source (search, excerpts, quoting, hiding
`[hide]`) would have to know both.

Mentions do something BBCode can't: tell a member that a post is addressed to them.

## Decision

**Posts are written in one dialect, BBCode ([ADR 0014](0014-post-markup.md)). There is no
Markdown in posts.** If members really ask for it, the way to add it is an explicit tag,
`[md]…[/md]`, whose content is Markdown only. The two then never mix, and no existing post
changes. That would take an ADR of its own.

**Mentions are part of the core, in posts only.**

- **Syntax.** `@name`, or `@"a name"` for a name with spaces or other characters. It is found
  like a web address is: not inside `[code]`, `[img]`, `[email]` or a link, nor in the middle
  of a word or an e-mail address. Case doesn't matter, as at sign-in. It isn't a tag, and the
  source keeps what the author typed.
- **Link.** The name of an active local member links to their profile; any other name stays
  text. Members are looked up when a post is rendered, in one query for a page of posts, and
  the link is cached with the post. It uses the member's id in phpBB2's address, which leads
  to the profile in every URL style ([ADR 0012](0012-configurable-permalinks.md)) and after
  the member is renamed. At most 50 names in a post become links.
- **E-mail.** A new topic or reply e-mails the members it mentions, in their language. Only
  members who can read the forum get one, never the author, and at most 10 per post. Names in
  a quote or in `[hide]` don't count: the first weren't written now, and the second aren't
  for everyone. Editing a post sends nothing.
- **No double e-mail.** A member who watches the topic and gets reply e-mails right away gets
  the mention instead of the reply e-mail. A daily digest still lists the topic.
- **Choice and limits.** Members switch these e-mails off under Notifications on their account
  page (`core.mentionMail`, on by default). One author can cause a few an hour to the same
  member, then fewer, as with e-mail sent through the board (#132).
- **Suggestions.** With JavaScript, typing `@` and the first letters in the post editor offers up
  to six active members whose names start so, the most active first, and choosing one writes the
  mention with its quotes. The names come from `GET /mentions?q=`, open to whoever may see the
  member list (`core.memberlist.guests` for guests). They show in place of the toolbar, so they
  never cover the text on a phone. Nothing is chosen until an arrow key or a tap, so Enter still
  starts a new line.
- Private messages, signatures and the FAQ don't have mentions.

## Consequences

- PACKAGES.md §0.2 lists mentions as a core exception. DESIGN.md, EXTENSION-POINTS.md,
  [ADR 0009](0009-federation-optional-module.md), M1.md and M2.md no longer promise Markdown
  in posts. The `pages` add-on keeps Markdown for static pages: they aren't posts.
- The renderer's version goes up, so posts render again as they are read. Imported posts that
  contain `@name` get links; nobody is e-mailed about them.
- A name that becomes a member's after the post was rendered links only once the post is
  rendered again (an edit, or a new renderer version).
