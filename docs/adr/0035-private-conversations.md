# ADR 0035 — Private messages are conversations between two members

- Status: proposed · 2026-12-31 · an exception to [ADR 0004](0004-core-is-vanilla-phpbb2.md) in
  form: phpBB2's feature, without its four folders ·
  [#149](https://github.com/postmodem-bbs/postmodem/issues/149)

## Context

phpBB2 kept messages in four folders: inbox, outbox (sent, not read yet, still editable), sent
box and save box. Each had a size limit, and the save box was the way out of it. Postmodem has an
inbox with a limit and a sent folder. [PARITY.md §7](../PARITY.md#7-private-messages) planned
conversations with an archive, but also quotas per role and attachments, and
[DESIGN.md §9](../DESIGN.md#9-mapping-legacy-features-to-modules) several recipients.

The owner's direction (2026-12-31): borrow from webmail such as Gmail and keep it very simple.
No message limits, no attachments, one to one only.

## Decision

**A conversation has exactly two members and one subject.** *New message* starts one, a reply stays
in it. Nobody can be added. The board's own messages (a closed report) are conversations with one
member and no reply. Writing to oneself is no longer possible.

- **One per subject, not one per pair.** Forum messages are letters about something. Two members
  can archive or delete one matter and keep another, and a report shows staff one matter, not years
  of talk. New messages are never matched by subject: the reply form says where a reply goes.
- **What a member sees.** *Inbox* lists conversations by their latest message, newest first, unread
  in bold, including those they started. *Archive* holds the ones put away. Several can be ticked
  to archive or delete. Everything works without JavaScript.
- **No limits on how much is kept.** `core.pm.inboxLimit` and its error go. The limits on sending
  (`core.posting.perHour`, `core.newMembers.posts`) stay.
- **Not read yet.** Until the other member opens it, the author can edit a message or withdraw it
  for both (phpBB2's outbox). The author sees that it was read, not when.
- **Archiving only tidies up.** A new message, from either side, brings the conversation back.
- **Deleting a conversation removes the member's own copy** and leaves the other's, unread messages
  included. A later reply brings back only what is new. Deleting counts as having read, so nothing
  stays editable that nobody will open.

**Data.** `conversations` holds the subject, the two members in two columns (so no third fits) and
whether the board wrote it. `conversation_sides` has one row per member who still sees it: archived,
latest message and its time, indexed for the list. `private_messages` stays, with its ids, its read
time and each side's deletion, and gains `conversation_id` and an edit time. Unread is derived from
the read time, never stored twice; a partial index serves the header, which counts unread
conversations in the inbox.

**Concurrency.**

- Opening a page first marks its messages read, then shows only messages so marked. Editing and
  withdrawing are one statement each, on condition that the message is unread. So nobody reads a
  text that changes afterwards; an author who is too late is told, and keeps what they typed.
- Sending, withdrawing, archiving and deleting lock the conversation and update both sides in one
  transaction. Archive and delete cover only what the page showed, not a message that came since.

**Migration.** Tables and columns are only added, and the old columns keep their meaning, so the
previous release still runs. Existing messages are grouped by the rule below. A start-up job brings
in line what an older replica writes or deletes during a rolling update.

**Import.** All four folders arrive, with their message ids:

| phpBB2 (`privmsgs_type`) | Becomes |
|---|---|
| Inbox and outbox: new (1), unread (5) | one message both see, unread, so its author can edit it |
| Inbox: read (0) | the recipient's copy |
| Sent box (2) | the sender's copy |
| Save box: received (3), sent (4) | that member's copy, archived if all they have of the conversation was saved |

- phpBB2 wrote a second row when a message was read. Rows with the same sender, recipient, time and
  subject go into the same conversation, where each member sees their own copy.
- Within a pair, oldest first, a subject with "Re:" joins the latest conversation with the same
  subject. **Anything else starts its own**: no guessing from quotes or dates. The import report
  counts replies that found no conversation.
- A wrong guess can only join messages of the same two members, and never shows one a message they
  had deleted. A missing sender is shown as a deleted user, never as the board. A message whose
  recipient is missing is skipped and reported, as today.
- Files attached to Przemo's messages are not imported. The report counts them.

**When something happens to a member.**

| | |
|---|---|
| Ignored | `ignore-users` refuses new messages from them, and says so. Existing conversations stay. That is also the block: core has none, as phpBB2 had none |
| Banned | Nothing changes for the other member. A banned member can't sign in to read or write |
| Deleted | Their copies go ([ADR 0023](0023-account-deletion-and-post-retention.md)). The other member keeps theirs, under the deleted-user label, and can't reply |
| Export | The messages they can see, as now, plus conversation, archived and edit time |
| Reported | `reports` copies the message and a few before it, as far as the reporter sees them ([CATALOGUE.md](../CATALOGUE.md), question 1). It has been read by then, so it can't change. Staff have no other way in |

**Old links.** `privmsg.php` stays the address. `folder=inbox`, `outbox`, `sentbox` and our `sent`
open the inbox, `savebox` the archive. `mode=read&p=` opens the conversation at that message, and
`mode=reply`, `quote` and `edit` its forms. `mode=post&u=` takes phpBB2's member number, and still a
name. A message that isn't the reader's, or was withdrawn, is a plain 404.

**E-mail.** One when a conversation gets its first unread message, none for more until the member has
opened it. Never the text; none for an edit. The member's switch stays.

**Packages.** All of this is core, the same in the `vanilla` profile, which only lacks reporting and
ignoring. `pm.send` keeps its before-filter, given the conversation or none for a new one. New are
the slot `message.actions` (reports) and the event `message.sent`, with ids and no text. A message
to many, if it is ever built, sends each recipient a conversation of their own through `pm.send`.

## Alternatives

- **phpBB2's folders:** no surprises, but an exchange is split over two of them, and without limits
  the save box has no purpose.
- **One conversation per pair,** as in chat apps: simplest to import, with no subjects to choose.
  But unrelated matters share one endless page, archived and deleted only together, and a message
  to many would land in the middle of it.
- **A sent view:** the inbox already lists what a member started, with "not read yet".
- **Mark as unread:** the read time can't be taken back, because it ends editing, so this needs a
  second state per member. Archiving already separates done from not done.
- **Labels and filters:** ruled out by "very simple".

## Open for the owner

- **A star?** Proposed: no. The archive already keeps things, and it can be added later.
- **Search in one's messages?** Proposed: not in #149, but as an issue of its own, since nothing
  limits how much piles up. It must stay in the board's database: Meilisearch never gets private text.

## Consequences

- Dropped against phpBB2: the four folders and their limits, saving a single message, deleting a
  single message once it is read, and a list of sent messages only.
- Private messages grow without bound. Lists and conversations are paged, but an owner can't cap them.
- Imported replies whose subject the member had changed arrive as separate conversations.
- Accepting this changes, in the pull request that builds it: PARITY.md §4 (ignoring) and §7
  (quotas, attachments and the quota bar go); DESIGN.md §9 (`messages`); PACKAGES.md §0.1, §2.4
  (`ignore-users`), §2.6 (no message slot in `attachments`) and §2.10 (limit multipliers);
  CATALOGUE.md #77; EXTENSION-POINTS.md §3.1; PLATFORM-SERVICES.md §9.1; M2.md slice 5; M2c.md;
  the importing, administering and demo guides; the built-in FAQ and the privacy notice's text.
