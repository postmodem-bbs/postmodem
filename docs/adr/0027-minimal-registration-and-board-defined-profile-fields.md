# ADR 0027 — Registration asks for the minimum; profile fields are the board's own

- Status: accepted · 2026-12-07 · a deliberate exception to
  [ADR 0004](0004-core-is-vanilla-phpbb2.md) for profile fields; settles the open decision
  of [#133](https://github.com/postmodem-bbs/postmodem/issues/133) in
  [M2c.md](../milestones/M2c.md) ·
  [ADR 0037](0037-imported-profile-fields.md) (proposed) refines the import

## Context

phpBB2 fixed its profile fields in the schema: location, website, occupation, interests and
four messenger IDs (ICQ, AIM, Yahoo, MSN). Przemo kept the columns, added on/off switches for
each (`cicq`, `cyahoo`, `cmsn`, `cgg`, `cjob`, `cinter`), reused `user_aim` for the
Gadu-Gadu number, added gender and an admin-defined custom fields page with "required at
registration".

Postmodem has location and website as columns. #133 had to decide what happens to the rest,
and the proposal was to put occupation and interests into core, and keep the messenger IDs as
a list a board can switch off. The four messenger services have all closed (AIM 2017, Yahoo
2018, MSN 2013, ICQ 2024), and the MSN and Yahoo fields often held e-mail addresses, which
Postmodem never shows (#132). Fixing those fields in core would carry phpBB2's choices of 2002
forward for good.

Registration asks for a username, an e-mail address, a password and acceptance of the rules.
Nothing checks a member's age, although data protection law sets age thresholds (GDPR
Article 8: 16, or as low as 13 where a member state chose; COPPA in the US: 13).

## Decision

The owner decided this on 2026-12-07.

**Registration asks only for what an account needs. Every other profile field is defined by
the board's admins, in core.**

- **Registration** asks for a username (the member's name on the board), an e-mail address,
  a password and acceptance of the rules, behind the invisible anti-bot check. Nothing else,
  unless an admin makes a field required.
- **Minimum age.** A board setting: off (the default), 13, 16 or 18. When it is on,
  registration asks the member to confirm "I am at least N years old", and the account keeps
  which age was confirmed and when, as it keeps the version of the rules it accepted. No date
  of birth is asked for or stored for this. Which age to set is the board operator's call.
- **Profile fields are admin-defined, in core.** The field builder planned for the
  `custom-fields` package (#150) moves into core and into M2c, on the entity-fields service
  (PLATFORM-SERVICES §5):
  - types: text, textarea, select, number and date, with limits;
  - per field: optional, or required at registration; who can see it (everyone, members,
    staff, or the member only); whether the member can edit it or only staff;
  - where it shows: the profile, the post author card, above or under posts;
  - every field is personal data: it is in the member's export and removed with the account.
- **Ready-made fields.** A new board starts with "From" (location) and "Website", optional and
  shown as today, which its admins can change or delete. The `location` and `website` columns
  move into them. Gender and the like are a select field an admin adds, so the `gender`
  package isn't needed.
- **Dates** (a birthday, for instance) are calendar dates without a time, so time zones
  can't move them, and "today" is the board's day. Day and month are required, the year is
  optional. The member chooses separately whether to show the day and month (the birthday)
  and the year (the age). The form uses day and month lists and a four-digit year, which work
  without JavaScript. On non-leap years, 29 February is celebrated on 28 February.
- **A birth date is not the age check.** It is optional, never decides whether someone may
  register, and is not compared with the confirmed age by default. A board may choose to have
  its admins told when a member's birth date is under the board's minimum age.
- **Birthdays** stay a package (`birthdays`, [CATALOGUE.md](../CATALOGUE.md) items 21–22). It
  uses a date field, its own or one the admin picks, for the index list ("birthdays today" and
  upcoming), the profile, and a greeting the member can switch off.
- **The import keeps everything.** For each old profile column that holds data, the importer
  creates a field and copies the values: occupation, interests, ICQ, AIM, Yahoo, MSN, and on
  a Przemo board Gadu-Gadu (`user_aim`, with the member's `user_viewaim` choice), gender and
  Przemo's custom fields. Visibility follows the old board's switches. Fields for closed
  messenger services come in visible to the member and staff only, so the board's admins
  decide whether to show them.

## Consequences

- Profile fields no longer follow the parity rule. vanilla phpBB2's fixed fields become
  ready-made or imported fields, and none of their data is lost. PACKAGES.md lists the field
  builder as a core exception (§0.2), and the `custom-fields` and `gender` packages are
  dropped.
- M2c grows by the field builder (#150, about 4–5 days in place of 3) and the age setting.
  #133 becomes the import of the old fields into board-defined ones. M3 loses #150.
- The entity-fields service gets fields that are defined at run time and stored in the
  database, besides those packages declare in code, and a date type with two visibilities.
- Registration renders the fields an admin made required, and members who joined before a
  field became required are asked to fill it in.
- `/account`, the profile, the post author card and #191's admin edit page show the fields
  through the same renderer, in place of the fixed location and website inputs.
