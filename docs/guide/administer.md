# Running a board

## The command line

The image's entrypoint is the `postmodem` command line; one image, many roles. The same
commands run in every setup, called differently:

| Where the board runs | `postmodem doctor` is |
|---|---|
| a container named `postmodem` (`docker run`) | `docker exec -i postmodem postmodem doctor` |
| solo with Compose (the installer) | `docker compose -f compose.solo.yaml exec -T postmodem postmodem doctor` |
| a stack | `docker compose exec -T web postmodem doctor` |
| a source checkout | `pnpm cli doctor` (data in `var/data`; set `POSTMODEM_DATA_DIR` for another) |
| a build (`pnpm build`) | `node apps/server/build/postmodem.js doctor` |

`postmodem help` lists every command with its options. In short:

| Command | Purpose |
|---|---|
| `run` | web + worker + scheduler in one process (solo; the default) |
| `web`, `worker`, `scheduler` | one role each, for the stack |
| `migrate` | apply the database migrations (safe to run concurrently) |
| `init` | the first administrator, from `POSTMODEM_ADMIN_*` (does nothing if there is one) |
| `doctor` | check configuration, data directory, database, migrations, mail, demo mode |
| `config print` | the effective configuration and where each value came from, secrets hidden |
| `user set-password <name>` | set a password (prompted, from stdin or `--password-file`); signs them out everywhere |
| `ban`, `invite`, `group`, `forum` | the ban list, invite links, groups and the forum tree |
| `packages list \| enable \| disable` | the installed packages and which are on |
| `settings list \| get \| set` | board settings ([configure.md](configure.md#board-settings)) |
| `perms explain` | why a member may or may not do something in a forum, and which grants decided it |
| `backup`, `restore` | [below](#backups) |
| `search rebuild` | rebuild the search index |
| `import przemo` | move a phpBB2 / Przemo board over, experimental ([importing.md](importing.md)) |
| `demo`, `seed-demo` | the [demo board](demo.md) |
| `healthcheck`, `version` | used by Docker's `HEALTHCHECK`; the version and revision |

## The word censor

Under **Admin** → **Word censor** (`/admin/censor`, for those who may change board settings)
you list words and what to show instead. Topic titles, post subjects and texts, polls,
signatures, private messages, search results and notification e-mails then show the
replacement, for everyone.

- Words are matched whole, in upper or lower case. `*` stands for any letters or digits, or
  none: `spam*` also covers "spammer". A phrase works too. Phrases win over single words, and
  exact words over ones with `*`, so an exact word replaced with itself is an exception.
- The stored text doesn't change. The author still sees the original when editing, search
  finds it, and it shows again once you delete the word. Quoting a post copies the censored
  text.
- Link addresses keep working, so a censored word can still appear in the address of a link, or
  in a topic's own address when the board uses addresses with titles.
- A change reaches every page within a few seconds, and is recorded in the audit log.

## Groups

**Groups** in the header (`/groupcp.php`) lists the groups a member may see. The kind of a group,
set under **Admin** → **Groups**, says how people get in:

- **Open**: anyone signed in joins at once, and gets whatever the group gives access to. Check
  the group's permissions before you open it.
- **Closed**: members ask to join, and a group moderator accepts or refuses. The moderators get
  an e-mail about a request (the board's administrators, if the group has no moderator), and the
  member gets one with the answer.
- **Hidden**: only its members and administrators see it. A group moderator adds people.

Group moderators don't need admin access. They add and remove members, but only an
administrator appoints or removes a moderator.

## Pruning old topics

**Admin** → **Forums** → a forum → **Pruning** (for those who may manage forums) removes the
topics nobody has replied to for a number of days, as in phpBB2.

- **What stays:** stickies, announcements, topics with a poll (ended ones too) and links left by
  moved topics. A sub-forum has settings of its own. Locked topics do go.
- **Show what would go** lists the topics and changes nothing. Tick the box and press **Prune**
  to remove them: the list is good for 24 hours. A topic that changes after the list was made
  stays: one that got a reply, became a sticky, was moved in or was restored, say. The work runs in
  the background; reload the page to follow it. If the forum's trash destination changes before
  the work is done, pruning stops and the audit log says so (`moderation.prune-stopped`).
- **Automatic pruning** is off until you switch it on for a forum. Its first run is then a full
  period away; the page shows when. Switching it off also stops a scheduled
  run in progress, but not one you started by hand.
- **Where topics go:** to the forum's trash destination if the Trash bin extension is on and one
  is set, and an administrator can restore them from there. A restored topic is still old: the
  forum's next scheduled run takes it again, unless someone replies, you make it a sticky, or
  automatic pruning is off. Otherwise they are deleted, just as
  when a moderator deletes a topic: nobody sees them any more, and the board has no button to
  bring them back. They stay in the database, so pruning frees no disk space. Either way, their
  posts leave their authors' post counts.
- **Runs that were missed** while the board was down happen once, soon after it starts. This also
  applies to a backup you restore: if a forum's date has passed by then, it is pruned.
- After an import, automatic pruning is off everywhere ([importing.md](importing.md)).
- Settings, requests and every batch of removed topics are in the audit log.

## Mass e-mail

**Admin** → **Mass e-mail** sends a plain-text e-mail to all members or to one group, as in phpBB2.
It needs the permission `admin.mail`, which only full administrators have at first.

1. Write it and press **Preview**. You see the e-mail as members get it and exactly how many get it.
   **Send a test to me** sends it to your own address.
2. Tick the box, enter your password and press **Send now**. The page shows how far it is; reload it.

- **Who gets it:** active members with an e-mail address. Not accounts that never confirmed theirs,
  banned members, or members who switched these e-mails off. This is checked again just before each
  message, so opting out helps until the last moment. Whoever registers after you pressed the button
  doesn't get it.
- **Unsubscribing:** every message has a link that works without signing in, and mail programs
  can offer a button. Members find the same switch on their account page.
- **Speed:** at most `core.email.massPerMinute` messages a minute (60), one recipient each. Password
  resets and confirmations go out in between.
- **Once each:** nobody gets it twice. If the connection to the mail server breaks at the wrong
  moment, the board can't know whether a message arrived: it is listed as unclear and not repeated.
- **Trouble:** a member's mail server that says "later" is tried again, five times over some hours. If your
  own mail server can't be used, sending pauses and goes on by itself, for about a day.
- **Stop sending** can't be undone, and only one e-mail is sent at a time. The board stops by itself if
  the administrator who started it is banned or loses the permission, if the group is deleted, if
  the mail server refuses 20 messages in a row, or if the board was down for more than six hours.
  The last also protects you after you restore a backup made while an e-mail was being sent.
- The audit log says who sent one and to how many members, never to whom.

## Smilies

Under **Admin** → **Smilies** (`/admin/smilies`, for those who may change board settings) you
add, change, order and delete smilies: a code such as `:beer:`, an image and a description,
which screen readers read out. The first 20 images are under the message box, and `/smilies`
lists them all.

- **Images** are PNG, GIF, JPEG or WebP, up to 128 KB and 200 × 200 pixels, kept in
  `/data/uploads/smilies`. Several codes may share an image.
- **Import a pack** takes a phpBB2 smiley pack: a ZIP file, or the `.pak` file together with its
  images. Codes the board already has are kept unless you choose to replace them. An image that
  isn't in the pack is looked up among the board's own. Images without a `.pak` file get their
  names as codes. One upload may be up to 512 KB, so import a larger pack in parts.
- **Export** downloads the smilies in the same form: `smilies.pak` and the images in a ZIP file.
- **Built-in smilies** adds the ones that come with Postmodem and aren't on the list.
- A change reaches every page within a few seconds, older posts included, and is recorded in
  the audit log.

## Backups

**Solo (SQLite):** `postmodem backup` writes a consistent copy while the board runs (SQLite
`VACUUM INTO`) plus the uploads, into `/data/backups/<time>/` (or a directory you name):

```bash
docker compose -f compose.solo.yaml exec postmodem postmodem backup
```

Copy `/data/backups` somewhere else (another disk, another machine): a backup on the same
volume doesn't survive losing the volume. To restore, stop the board, then

```bash
docker compose -f compose.solo.yaml run --rm postmodem restore /data/backups/<time>
docker compose -f compose.solo.yaml up -d
```

The database and uploads it replaces are kept as `*.before-restore` until the next restore.

**Stack (Postgres):** the same command uses the image's PostgreSQL 18 client and the
board's database credentials. It writes a custom-format `postmodem.dump`, the uploads, and
`manifest.json`. An explicit destination must be new or empty. Copy the backup off the board's
volume:

```bash
docker compose exec -T web postmodem backup /data/backups/nightly
docker compose cp web:/data/backups/nightly ./nightly
```

To recover, stop the board's web, worker, and scheduler services. Restore the archive to a new, empty
database and make the backed-up uploads available at `/data/uploads` in the board's data volume
before starting it with the new database URL. Keep the original database and uploads until you
verify recovery. For the default Compose roles:

```bash
docker compose stop web worker scheduler
docker compose exec -T db createdb -U postmodem postmodem_restore
docker compose exec -T db pg_restore -U postmodem -d postmodem_restore \
  --single-transaction --no-owner --no-acl < ./nightly/postmodem.dump
```

The CLI's `restore` command handles SQLite. For Postgres use `pg_restore` from PostgreSQL 18 or
later. A source installation needs `pg_dump` on its PATH, at least as new as the server. The
archive covers the board database. Back up deployment configuration and secrets separately.
Uploads are copied as files after the database snapshot, so pause writes during backup if the
archive must capture both at the same instant. The board does not send backups off-host.

## Upgrades

Pull the new image (or set `POSTMODEM_IMAGE` in `.env` to a new version) and start the board
again:

```bash
docker compose pull && docker compose up -d
```

`migrate` runs first, and the web, worker and scheduler services start only after it
succeeds; solo mode migrates in-process when it starts. Back up before upgrading: there is no
downgrade. Releases change the database in expand/contract steps (a release never drops what
the previous one still reads), so a one-version rollback of the image works without restoring
the data. The release notes in [docs/releases/](../releases/) say what changed.

## Before going public

1. Real mail (`POSTMODEM_MAIL_URL`): without it nobody can confirm an account.
2. HTTPS: the stack's Caddy, or your own proxy ([install.md](install.md#behind-a-reverse-proxy)).
3. Never a demo board. If the board started from the demo, `postmodem doctor` says so: turn it
   off with `postmodem settings set core.demo.enabled false`, and change or ban the demo
   accounts (`postmodem user set-password <name>`, `postmodem ban user <name>`). Better: start
   from an empty board.
4. Invite-only while you start (`postmodem settings set core.registration.inviteOnly true`,
   links from **Admin** → Bans and invites or `postmodem invite create`).
5. The privacy notice: **Admin** → Board settings, if the built-in one doesn't fit; name who
   runs the board in it. A notice of your own must also say what "Who is online" keeps and
   shows: the last page each member opened, until soon after they leave, and a scrambled form of
   guests' addresses for less than an hour. Everyone, guests included, sees members' names and
   when they were last active, unless they hide it (administrators still see it, and
   profiles still show the last visit); only the forum or topic is limited to people who may read it. If the
   board asks for a minimum age, it must also say that each new member's account keeps the age
   they confirmed and when, never a date of birth. It should also mention the e-mails you may send to
   all members and how to unsubscribe. The built-in notice has text for all of these to copy (`/privacy`).
6. Scheduled backups, copied off the machine, and `/readyz` in your monitoring.

Spam protection is on by default: a proof-of-work check on registration, e-mail confirmation,
no links or private messages for new members' first posts, and limits on posts, searches,
sign-ins and registrations per member and per address.

## Checking that mail arrives

`postmodem doctor` checks that the board can reach its mail server. It doesn't check that
mail reaches anyone's inbox, or that the links in it work. Do this check by hand after you
set up real mail, change the mail server or the sender, or move the board to a new address.
It takes about ten minutes.

You need two addresses whose inbox you can read and that you can throw away. A
receive-only disposable inbox service (Trialbox, for example) works, and so do aliases of
your own. Use addresses on a provider that filters spam the way your members' providers
do: mail that only reaches a catch-all on your own server proves less. Below they are
**A** and **B**. The board is invite-only while you start, so make two invite links
(`postmodem invite create`).

1. **Confirmation.** Register account A with address A from the first invite link. The
   e-mail "Confirm your e-mail address for _board name_" arrives within a minute. Check that:
   - it isn't in the spam folder, and the sender is `POSTMODEM_MAIL_FROM`;
   - the link starts with `POSTMODEM_PUBLIC_URL`, over HTTPS, on the public host (not
     `localhost`, a container name or an internal address);
   - the link opens a page that says the address is confirmed.
2. **Password reset.** Sign out, choose **Forgot your password?** and give address A.
   "Reset your password on _board name_" arrives. Its `/reset` link sets a new password,
   and you can sign in with it.
3. **Reply notification.** Register and confirm account B with address B from the second
   invite link. As A, post a topic. As B, open it and choose **Watch this topic**. As A,
   reply. B gets "New reply in "_topic_"", or the daily digest if B's notification
   preference is a digest.
4. **Private message.** As B, send A a private message. A gets "New private message on
   _board name_". New members can't send private messages straight away: if B can't yet,
   send it from an administrator's account instead.
5. **Clean up.** Delete both accounts (**Admin** → the member → **Delete this account**),
   then delete both disposable inboxes.

If something fails:

| What you see | Where to look |
|---|---|
| No mail at all | `postmodem doctor`; the worker sends mail from the job queue, so check that the worker runs and read its log (`docker compose logs worker` in a stack) |
| Mail arrives in the spam folder, or the provider rejects it | the SPF, DKIM and DMARC records of the sender's domain, and whether the mail server may send for that domain |
| The link points to the wrong address | `POSTMODEM_PUBLIC_URL`, then restart the board |
| The link says it expired or was used | a mail scanner opened it first, or you used an older e-mail: ask for a new link once and use only the latest |

The automated tests don't replace this check. `pnpm e2e` reads the board's e-mails from
Mailpit ([develop.md](develop.md)), which catches them before they leave the machine. That
keeps the tests fast and the same on every run, but it can't show that a real mail server
delivers them.
