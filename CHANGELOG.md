# Changelog

What changed for people who run or use a Postmodem board, newest first. Each pull request
adds its line under **Unreleased**; cutting a release turns that into a version
([ADR 0025](docs/adr/0025-ci-by-release-tier.md), [CONTRIBUTING.md](CONTRIBUTING.md#changelog-and-releases)). Changes
nobody running a board would notice (CI, tests, internal docs) are left out.

## Unreleased

### Added

- Private messages are conversations: a message and its answers are on one page, and **Archive** puts
  a conversation away until the next message. You can edit or withdraw a message until the other
  member has opened it, delete several conversations at once, and report a message to the board's
  staff. There is no limit on how many you keep, so the inbox limit setting is gone. Existing
  messages are grouped into conversations by their subjects when the board is updated, and an
  import brings phpBB2's four folders. If your board has its own privacy notice, add what happens
  to a reported message: the built-in notice has text to copy (#PR).
- Forum pruning, as in phpBB2: **Admin** → **Forums** → **Pruning** lists a forum's topics without
  a reply for a number of days and removes them once you confirm, or does it on a schedule, which
  is off until you switch it on. Stickies, announcements and polls stay. Pruned topics go to the
  forum's trash destination if it has one, else they are deleted, as by a moderator. An import
  brings phpBB2's settings, switched off (#237).
- Search shortcuts, as in phpBB2, at the top of the board index: new posts since your last visit,
  your posts, and unanswered topics. Search can also look for any of the words, show topics
  instead of posts, keep to a time range, and sort by time, subject, title, author or forum.
  Old `search.php?search_id=…` links work (#236).
- A minimum age for registration: under **Admin** → **Board settings** → **Registration** choose
  13, 16 or 18, and new members have to tick "I am at least N years old". The account keeps the
  confirmed age and when, never a date of birth. Off by default; existing members aren't asked
  (#235).
- Who's online, as in phpBB2: the index counts members, hidden members and guests, and shows the
  record with its date, which an import brings along. **See where everyone is** lists the members
  and the forum or topic each is reading, if you may read it too. Guests are only counted, never
  by a stored address. If your board has its own privacy notice, add a paragraph about this:
  the built-in notice has one to copy (#234).
- Groups for members, as in phpBB2: **Groups** in the header lists them, and you can join an open
  group, ask to join a closed one, or leave. Group moderators answer requests and add or remove
  members without admin access, and e-mails tell them about requests and members about answers.
  Hidden groups are seen only by their members and administrators. **Existing open groups become
  closed** with this update, because anyone can now join an open group and get its permissions:
  open them again under **Admin** → **Groups** (#232).
- Post options, as in phpBB2: switch BBCode or smilies off for one post, and attach your
  signature or not. **Account** → **Posting** sets what the boxes start with. The reply form
  shows the topic's latest posts below it. Imported boards keep each post's options (#230).
- One editor for posts, private messages, quick reply and signatures. All of them have the
  formatting buttons and smilies, and quick reply suggests names after `@`. New buttons: list,
  numbered list, text colour and text size (#229).
- Smilies are under the message box of posts and private messages: pick one and its code is
  written where you were typing. `/smilies` lists them all. Administrators add, order and delete
  them under **Admin** → **Smilies**, and import or export phpBB2 packs (`.pak` with its images).
  16 more built-in smilies, and screen readers now read a smiley's description, not its code
  (#227).
- A word censor: administrators list words and their replacements under **Admin** → **Word
  censor**, with `*` for any letters. Titles, posts, polls, signatures, private messages and
  e-mails show the replacement; the text itself is kept, search still finds it, and deleting a
  word brings it back. An import brings phpBB2's list (#219).
- Writing posts on a phone: an iPhone no longer zooms into form fields, typing `@` and a few
  letters suggests members' names, a new topic's poll is folded under **Add a poll**, and the
  formatting buttons are one row that stays in view (#223).
- Mentions: `@name` in a post, or `@"two words"` for a name with a space, links to the member's
  profile and e-mails them about the new topic or reply, if they can read it. Members switch
  these e-mails off under **Notifications** on their account page (#218).
- Packages' own settings are in the admin panel: **Admin** → **Extensions** links each enabled
  package that has any to a form, such as the time limit for editing posts or the rules for
  passwords. They are kept while a package is off (#220).
- Polls: add one when starting a topic (a question, options and a length in days), vote once
  per member, and see the results at any time with **View results**. The author can change or
  delete the poll until someone votes; moderators can at any time, and can end it now, with
  their changes to a voted poll in the moderation log. Topic lists mark topics with a poll.
  Administrators set the most options a poll may have, and an import brings phpBB2's limit
  (#213).
- The member list sorts by the profile fields shown in it (text, link, list and number
  fields, such as "From"), for readers who may see everyone's value; members without one
  come last. **Top posters** lists the ten with the most posts, and phpBB2's
  `mode=location` and `mode=topten` links work again (#204).
- Forum and topic pages end with phpBB2's "Jump to" box: every forum you can see, grouped
  by category, and a **Go** button that works without JavaScript (#203).
- A FAQ and a BBCode guide, linked from the header and from the editor; phpBB2's `faq.php`
  links lead to them. Administrators edit the FAQ under **Admin** → **FAQ**: add, change,
  reorder and delete questions, or restore the built-in ones, which show in each reader's
  language until changed. The guide lists every tag the board accepts with a rendered
  example (#202).
- A profile field can be required: registration asks for it, and members who haven't filled
  it in are reminded on every page until they do (#197).
- Profile fields are the board's own: under **Admin** → **Profile fields**, administrators
  add text, link, number, list and date fields (a birthday, say), choose who sees each, who
  can change it, and whether it shows on the profile, next to posts or in the member list.
  "From" and "Website" become two ready-made fields that keep every member's values. A date's
  owner chooses whether the day and the year (their age) show (#195).
- Administrators can manage built-in packages and themes from **Admin** → **Extensions** or the
  `postmodem ext` command. Classic stays available as the fallback. The audit log now records
  `extension.enabled` and `extension.disabled` where it recorded `package.enabled`,
  `package.disabled` and `packages.changed`, so filters on the old names miss newer
  entries (#194).
- Theme bundles: a board can install themes in its extensions folder and enable them from
  **Admin** → **Extensions** or `postmodem ext`. A bundle's CSS is checked and rebuilt, and
  changed files wait until an administrator enables them again. `postmodem backup` includes
  the extensions folder (#196).
- 16 more themes come with each release as `.pmext` files to download, from Library to
  Wasteland Post. Copy one into the extensions folder and enable it under **Admin** →
  **Extensions**. `postmodem ext pack` turns a theme's directory into such a file (#215).
- Administrators can edit a member under **Admin** → **Members** → **Edit**: rename them
  (with registration's rules, the old name kept in the audit log), change their e-mail
  address, profile, signature, avatar, rank and preferences, switch the account off and back
  on, or delete it, keeping or removing posts as the board's settings say. An import brings
  accounts the old board had switched off in as switched off, no longer as banned (#191).
- Members can hide their online status: they're left out of "who is online" and their
  profile shows no "Online now", except to themselves and to administrators, who see them in
  italics. An import carries it over, with phpBB2's "always attach my signature" and "always
  allow BBCode / smilies" choices kept for posts' own switches (#189).
- Board settings for signatures: switch them off for the whole board (they're hidden, not
  deleted) and set the longest signature a member may save. An import carries the old
  board's settings over (#188).
- A **Release notes** link in every board's footer, to the notes of each version up to the
  one the board runs. The demo board also has a Release notes forum, one thread per
  version (#178).
- Members without an avatar show a grey silhouette on their profile, beside their posts
  and in their account settings (#177).
- Profiles put the avatar, name, rank and an "Online now" marker together, and show a
  member's share of all posts and posts a day (#177).
- An installer that sets up a solo or stack board, or a demo, in one command (#171).
- `postmodem demo`: a demo board in one command, with one-click demo accounts on the
  sign-in page (#168), and a feature tour that shows every visible feature (#170).
- Profile pages show the avatar, signature and rank, with ways to get in touch: a private
  message, an e-mail through the board, or a search for the member's posts (#156).
- Avatars: upload one, take it from a link, or pick one from the board's gallery, within
  the board's size limits (#155).
- Ranks by post count, and special ranks given by an administrator (#153).
- Members choose their time zone, language and date format (#152).
- Classic, Modern and Terminal themes, each light and dark (#125).
- Notification preferences and daily digests (#99).
- Moderators can move posts to the trash and recover them (#88).
- Hide-until-reply content (#89).
- Optional Meilisearch search (#94), and search for packages' content (#91).
- `postmodem backup` for Postgres boards (#93).
- Members can change their e-mail address themselves (#82).
- Sign-in protection against password guessing (#83).

### Changed

- `:edge` is the newest tagged build, pre-releases included, instead of the newest commit
  on `main`. Tag a pre-release to put a change on it (#176).
- A board built from source, or an image built from an untagged commit, reports its
  version from git, such as `0.1.0+54.g2fc237e`, instead of `0.0.0-dev` (#178).
- The image has `postmodem` on the PATH (#167).
- Account export and erasure include packages' data (#92).
- Client IP addresses are resolved through trusted proxy chains (#95), and logged with
  each request (#90).

### Deprecated

- `postmodem packages` is now an alias of `postmodem ext` for packages only, and will be
  removed in a later release; use `postmodem ext list|enable|disable` (#194).

### Fixed

- **Find all posts by** on a profile lists the member's posts instead of asking for words to
  search for (#236).
- **Last seen** on a profile is when the member last opened a page. A tab left open no longer
  moves it (#236).
- Text typed while a page was still loading, such as a post on a slow connection, is no longer
  erased when loading finishes (#222).
- In Safari, a post or other form sent at the moment the header's message count was updating could
  be lost. It is now always sent (#222).
- **Board settings** refuses an emptied number field instead of saving it as 0 (#220).
- Pages with the avatar gallery no longer jump while its images load, which could make a click
  miss, for example on the form that deletes a member's account (#217).
- Registering works without JavaScript again, and no longer fails with "The form was
  incomplete" when sent before the page has finished loading. On a board with more than one
  web process, a settings change in **Admin** → **Settings** is no longer dropped as
  "Nothing changed." (#207).
- `pnpm cli` from a source checkout loads its translations (#166).
- A Postgres board only reads its own schema, not others in the same database (#116).
- Without JavaScript, quoting a post, editing one, previewing, or replying to a private
  message no longer comes back with an empty message box (#213).

### Security

- A long post made of dots or punctuation can't hold the server for seconds while it renders
  (#218).
- BBCode tag arguments are parsed in linear time, so a crafted post can't stall the
  board (#107).

## 0.1.0 — 2026-11-19

The first public beta: reading, writing, moderating and importing a phpBB2 or Przemo
board. The full notes are on the
[GitHub release](https://github.com/postmodem-bbs/postmodem/releases/tag/v0.1.0).

### Added

- Postmodem 0.1.0, the public beta (M2a).
