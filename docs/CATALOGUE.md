# Extension catalogue: Przemo's add-on list

Status: **draft** · 2026-11-30 · companion to [PACKAGES.md](PACKAGES.md) and
[ADR 0026](adr/0026-every-extension-is-enabled-by-an-admin.md)

> **Design document.** It says what is planned, not only what is built.

Przemo's own site publishes a list of the add-ons in *phpBB modified by Przemo*
(przemo.org, "Lista dodatków"). The site says the list covers most of the roughly 300 add-ons, not all
of them. PACKAGES.md was cut from Przemo's uninstaller, which is the source of truth for which
tables and settings Przemo added; this list is the source for **what people know the
add-ons as**. The owner wants every add-on on it available on a Postmodem board (2026-11-30):
bundled with the image, and listed on the marketplace too. Exceptions are the rows marked
*Dropped* and *Review*. Each row says where the add-on lives in Postmodem.

**Status:**

- **Built:** in Postmodem today, in a package or in core.
- **Core:** vanilla phpBB2 or a PACKAGES.md §0.2 exception, planned in core (mostly M2c).
- **Planned:** a package already in PACKAGES.md, not built yet.
- **New:** not in PACKAGES.md yet. Several of these aren't in the Przemo source this
  project imports from, so a later Przemo version or a separate download must have added them.
- **Dropped:** left out, for the reason given (PARITY.md, PACKAGES.md §2.10).
- **Review:** the owner wants it, but an earlier decision ruled against it
  (privacy, security, or core versus package). The owner decides.

Counts: Built 30 · Core 18 · Planned 68 · New 18 · Dropped 14 · Review 4 · 152 add-ons.

The tables below are grouped by status, with *Dropped* last. The **#** column keeps the
add-on's position on Przemo's list.

### Review (4)

Your decision: an earlier decision ruled against these.

| # | Add-on (as Przemo lists it) | Postmodem | Note |
|---|---|---|---|
| 8 | Admin Private Messages Viewer | `reports` | PARITY reworked it to reported messages only. Reading members' private messages is the privacy problem it was dropped for |
| 12 | Allow HTML Only for Mod or/and Admin | `html-markup` | Tier C as hostile to security: HTML in posts |
| 55 | Graphically User Agent | `post-user-agent` | Tier C as hostile to privacy |
| 152 | Who Viewed Topic | `topic-viewers` | Tier C as hostile to privacy |

### New (18)

Not in PACKAGES.md yet: each needs a tier and a priority ([#179](https://github.com/postmodem-bbs/postmodem/issues/179)).

| # | Add-on (as Przemo lists it) | Postmodem | Note |
|---|---|---|---|
| 1 | Add Topic to Bookmarks | `bookmarks` | Private bookmarks, apart from watching a topic |
| 18 | Avatar on Index | `listing-options` | Not in PACKAGES.md yet |
| 21 | Birthday | `birthdays` | Not in our Przemo source; entity field plus an index list |
| 22 | Birthday Send Congratulations | `birthdays` | A scheduled job |
| 39 | Edit Post Date | `admin-tools` | Not in PACKAGES.md yet |
| 50 | Groups on Profile | `groups-plus` | Not in PACKAGES.md yet |
| 69 | Last User Post Date | `activity-stats` | Not in PACKAGES.md yet |
| 70 | Level Mod | `level` | HP/MP/EXP bars; in our source as `clevel*`, not in PACKAGES.md |
| 81 | Merge Topic | `topic-merge` | Vanilla modcp splits but can't merge; not in PACKAGES.md |
| 86 | Normalise Topic | `title-normaliser` | No all-caps titles; a posting filter |
| 92 | Pafiledb Integration | `downloads` | Not in our source; `attachments` may cover it |
| 94 | Password-protected Forums | `forum-passwords` | Not in our source; roles may replace it |
| 95 | Photo Album Addon | `album` | Not in our source |
| 98 | Profile Links To Album Gallery | `album` |  |
| 104 | Quick Log in box on index | `quick-register` | A sign-in box; could share the package with quick registration |
| 110 | Reason for Disable Forum | core setting | A board closed for maintenance, with a reason; not built |
| 133 | Strong Modified ezPortal | `portal` | Not in our source |
| 135 | Take part in discussion | `listing-options` | Marks topics you've posted in |

### Planned (68)

A package already in PACKAGES.md, not built yet.

| # | Add-on (as Przemo lists it) | Postmodem | Note |
|---|---|---|---|
| 3 | Admin FAQ Editor | `pages` | FAQ as a Markdown page |
| 6 | Admin Voting | `polls-plus` | Who voted, for admins |
| 9 | Advanced Banned User Management | `bans-plus` |  |
| 11 | Allow Avatar | `avatar-plus` | Avatar on or off per post |
| 14 | Auto group | `groups-plus` | Auto-join by post count |
| 19 | Bantron Mod | `bans-plus` |  |
| 20 | Ban Check all Time | `bans-plus` | Ban checked on every request, not only at sign-in |
| 23 | Board Message MOD | `announcements` |  |
| 24 | Board Statistics | `stats` |  |
| 26 | ChatBox | `shoutbox` | One package with Small ShoutBox |
| 29 | Custom Profile Field | `custom-fields` | #150 |
| 30 | Custom Username Color Defined in Profile | `name-colours` |  |
| 31 | Custom Username Color Manage | `name-colours` |  |
| 32 | Custom User Rank | `ranks-plus` |  |
| 35 | Delete inactive users | `admin-tools` |  |
| 38 | Easy Banner Set on Index | `ads` |  |
| 41 | E-mail Notify on User Delete | `mod-notices` |  |
| 43 | Expire Posts/Topics | `expiry` |  |
| 45 | Double Post Merge | `post-merge` |  |
| 47 | Few BBCode | `bbcode-extras` |  |
| 48 | File Attachment Mod | `attachments` |  |
| 49 | Forum Name and Description Color | `listing-options` |  |
| 51 | Gender | `gender` |  |
| 52 | Generated page time | `debug-footer` |  |
| 53 | Global Announcment | `global-announcements` |  |
| 56 | Group Rank | `ranks-plus` |  |
| 58 | Highlight Bad Words | `censor-bypass` |  |
| 59 | Ignore Users | `ignore-users` |  |
| 60 | Ignore Topics | `ignore-topics` |  |
| 61 | Inactive Users | `admin-tools` |  |
| 64 | IP Search | `ip-logging` | Search members by IP: not built yet |
| 66 | Keep Em Moving Smilies | `bbcode-extras` | Smiley ordering |
| 67 | Search META tags | `seo` |  |
| 68 | Last Post Topic on Index | `listing-options` |  |
| 73 | Locked topics in bottom | `listing-options` |  |
| 80 | Disable BBCode Buttons | `bbcode-extras` |  |
| 82 | Message Icons | `post-icons` |  |
| 83 | MultiVote | `polls-plus` |  |
| 88 | No Images in Quotes | `bbcode-extras` |  |
| 97 | Printable Topics | `print` |  |
| 99 | Post, Topics Per Page | `display-preferences` |  |
| 100 | Profile Photo | `profile-photo` |  |
| 102 | Prune User Posts | `admin-tools` |  |
| 103 | Prune Users | `admin-tools` |  |
| 105 | Quick Register on index | `quick-register` |  |
| 117 | Required Profile Fields | `custom-fields` |  |
| 118 | Restrict BBCode for Anonymous | `bbcode-extras` |  |
| 119 | Resync Forum | `admin-tools` |  |
| 120 | Rotate Banners on Index | `ads` |  |
| 122 | Search Form in Viewforum | `seeker` |  |
| 123 | Search Posts by Time | `seeker` |  |
| 124 | Search Topic Title Only | `seeker` |  |
| 127 | Small ShoutBox | `shoutbox` |  |
| 131 | Staff Site | `staff` |  |
| 132 | Stop Posts Count From Increasing | `no-count-forums` |  |
| 134 | User Last Visit | `activity-stats` | Built in core profiles (#156); moves into the package, no core exception (owner, 2026-11-30) |
| 136 | Tell a Friend About Topic | `share` |  |
| 137 | Theme-dependant Rank Images | `ranks-plus` | Per-theme assets |
| 138 | Topic Color | `topic-colours` |  |
| 139 | Topic Sorting | `listing-options` |  |
| 140 | Topic Start Date In Mod CP | `topic-start-date` |  |
| 141 | Topic Start Date In Viewforum | `topic-start-date` |  |
| 145 | User Post Count Editor | `admin-tools` |  |
| 146 | Users Of The Day | `visitors` |  |
| 147 | Users Online Overlib effect | `post-preview` | Hover previews |
| 149 | Viewtopic Manage | `display-preferences` |  |
| 150 | Visit Counter | `visitors` |  |
| 151 | Warnings | `warnings` |  |

### Core (18)

Vanilla phpBB2 or a §0.2 exception, planned in core.

| # | Add-on (as Przemo lists it) | Postmodem | Note |
|---|---|---|---|
| 2 | Admin Account Actions | core admin: members | Activate, deactivate, delete; `/admin/users` |
| 4 | Admin Manage and Permissions Link in Viewprofile | core admin | Admin links on the profile page |
| 33 | Dates For Humans | core date formatting | "Today" and "yesterday"; profiles already use them |
| 34 | Delete All Smileys | core smilies admin | M2c |
| 36 | Disallow/Allow User Signature | core roles | A per-member grant, no package needed |
| 40 | E-mail Headers | core mail |  |
| 42 | End of Vote Display | core polls |  |
| 72 | Lock/Unlock in Posting Body | core moderation |  |
| 75 | Log in Box on Succesfull Registration | core registration |  |
| 77 | Major Size for Pm's and Signature Chars for Admin and Mod | core roles and quotas | PACKAGES.md §2.10 |
| 79 | Mass Smilies Add | core smilies admin | M2c |
| 90 | Optimize Database | core CLI | `postmodem doctor` |
| 111 | Rebuild Search | core CLI |  |
| 121 | Search Disable | core permissions | The search capability |
| 125 | Redirect After Registration | core registration |  |
| 128 | Sort Memberlist Per Letter | core memberlist | M2c |
| 143 | Turn Off Signatures | core roles |  |
| 144 | Turn Off Pm's | core roles |  |

### Built (30)

In Postmodem today.

| # | Add-on (as Przemo lists it) | Postmodem | Note |
|---|---|---|---|
| 5 | Admin Users List | core admin: members | `/admin/users` |
| 10 | Advanced Quick Reply Mod | `quick-reply` |  |
| 13 | Anti Robotic Register Flood | core CAPTCHA provider | Proof of work at registration (ADR 0022) |
| 17 | Avatar Gallery Hack | core avatars | Vanilla gallery (#131) |
| 25 | Categories Hierarchy | core node tree | PACKAGES.md §0.2 exception |
| 27 | Change Style on Index | core themes | The footer's theme picker |
| 37 | Disallow editing/deleting administrator posts | `edit-policy` |  |
| 54 | Guest Restrict | core permissions | Guest grants per forum |
| 57 | Hide Editing Post by Admin | `edit-policy` |  |
| 62 | IP Logger | `ip-logging` |  |
| 63 | Ip Only by Admin | `ip-logging` | The `user.viewIp` capability |
| 65 | Junior Admin | core roles | PACKAGES.md §0.2 |
| 71 | Limited Post Edit time | `edit-policy` |  |
| 74 | Log Actions MOD | core audit log | PACKAGES.md §0.2 |
| 76 | Log in Required | core permissions | Everyone without read |
| 78 | Mark Topic Unread | `unread-tracking` |  |
| 87 | Number of New Posts and Topics on Index.php | `unread-tracking` |  |
| 91 | Overall Forums Permission | core permissions |  |
| 101 | Protect Useraccount | `login-security` |  |
| 106 | Quick Reply Manage | `quick-reply` |  |
| 107 | Rank Images Drop Down Menu | core ranks admin | #130 |
| 108 | Read Tracking | `unread-tracking` |  |
| 109 | Read Tracking Unload Database | `unread-tracking` | Pruning old read state |
| 113 | Require Nickname for Anonymous | core posting | Guest name |
| 114 | Remote Avatar Size Check | core avatars | #131 |
| 115 | Remove Link Referer Address | core | Referrer policy |
| 116 | Report Post | `reports` |  |
| 126 | Signature Panel | core profile |  |
| 142 | Turn Off Avatars | core avatars | Settings and grants |
| 148 | Username in Notify Email For Private Message | core mail |  |

### Dropped (14)

Left out, for the reason given.

| # | Add-on (as Przemo lists it) | Postmodem | Note |
|---|---|---|---|
| 7 | Admin PHPinfo | — | No PHP; `postmodem doctor` reports the runtime |
| 15 | Autorepair Tables if Crashes | — | The database repairs nothing by itself; `postmodem doctor` |
| 16 | Autodate | — | Dropped in PARITY |
| 28 | Check Address | — | Container configuration (PACKAGES.md §2.10) |
| 44 | Forum Font | themes | A theme token, not an add-on |
| 46 | Fast phpBB | — | A PHP speed-up; nothing to port |
| 84 | MySQL | — | Postmodem runs on SQLite or Postgres |
| 85 | MySQLAdmin link | — | No web database console |
| 89 | OnMouseOver Hack | — | Dropped in PARITY |
| 93 | Page Loading | — | Dropped in PARITY |
| 96 | phpBBMyAdmin | — | No web database console |
| 112 | Redirect Time Set | — | No meta-refresh pages |
| 129 | SQL Access | — | No web database console |
| 130 | Stable Forum Width | themes | A theme token |

## Questions for the owner

1. **The Review rows** (open). Who viewed a topic, HTML in posts, the posting user agent and
   reading members' private messages were left to third parties or reworked for privacy and
   security (PACKAGES.md tier C, PARITY.md). Each needs its own discussion, with a privacy
   review, before it comes back.
2. **User last visit** (decided 2026-11-30). No core exception: it moves out of core profiles
   into the `activity-stats` package.
3. **New packages** (open, [#179](https://github.com/postmodem-bbs/postmodem/issues/179)). Each needs its functionality confirmed, a tier and a
   priority, then a row in PACKAGES.md.
4. **Bundled or marketplace** (decided 2026-11-30). Both. First-party packages are built with
   the board, so they ship bundled with the image. Every package and every theme, bundled or
   not, is also a marketplace item. Browsing the marketplace shows an **Installed** tag on the
   ones the board already has.
