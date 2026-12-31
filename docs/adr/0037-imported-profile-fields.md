# ADR 0037 — Imported profile fields: never more public than before, never required

- Status: proposed · 2026-12-31 · refines the import in
  [ADR 0027](0027-minimal-registration-and-board-defined-profile-fields.md) ·
  [#133](https://github.com/postmodem-bbs/postmodem/issues/133)

## Context

ADR 0027 has the importer turn phpBB2's and Przemo's profile columns into board-defined fields and
"keep everything". Some things on the old board have no counterpart here:

- Przemo let **each member** hide their Gadu-Gadu number (`user_viewaim`), and an administrator
  switch a custom field off for one member (`user_allow_field_N`). A field here has one visibility
  for every member.
- A Przemo custom field could be for staff only and not editable: a note **the member never saw**.
  If it was also required, the member typed it **at registration only**, and never saw it again.
  Staff could change it since. Here a member always sees their own values, on the profile and in
  the export.
- Przemo **hid values without deleting them**: a choice taken off the list, or a text shorter than
  the field's minimum. It cut longer ones to the maximum.
- A field by posts could be left out of **some forums**. Here a place by posts means every forum.
- Fields could be required. Here a required field is asked of every member who hasn't filled it in.

Przemo 1.13 dropped Gadu-Gadu, later also ICQ, Yahoo and MSN. Its upgrade scripts delete their
columns and settings, among them the two that tell a Przemo board's Gadu-Gadu from AIM (`cgg`,
`user_viewaim`). Gender and the custom fields stayed.

## Decision

- **Hidden values get a field of their own**, "Gadu-Gadu (hidden)" or "<name> (hidden)", which only the
  member and administrators see. It is made only if a member had hidden a value.
- **A field switched off on the old board** comes in visible to the member and administrators only.
  Closed messengers that were on are visible to the member and staff, as ADR 0027 says. If guests
  couldn't open profiles, a public field becomes one for members.
- **Fields whose stored values the member couldn't see are not imported**: notes for staff, and
  fields asked at registration and then shown to staff only. The report gives the field's old
  number and which of the two it is. This is an exception to "keeps everything".
- **Values the old board hid are not imported** either: a choice that isn't on the list, compared
  as stored, or a length outside the limits. This also holds when a list has too many choices for
  a list here and becomes a text field. If a field's limits hid every value (a maximum under the
  minimum, or of 0), the field comes in without limits, for the member and administrators only.
- **A field that some forums didn't show** loses its place by posts in all of them. It stays on
  the profile, if it was there; if not, only the member and administrators see it.
- **Each field is recognised by its own columns and settings.** `cgg` or `user_viewaim` decide only
  whether `user_aim` is Gadu-Gadu or AIM. Any of Przemo's field switches, or its table of custom
  fields, makes it a Przemo board, where a missing switch means off. So a 1.13 board brings its
  gender and custom fields, and a `user_aim` left there is private.
- **No imported field is required.** The report says which were, and an administrator can switch
  it on.
- **Values are checked, not cleaned.** One with control characters, a failed decoding, a length or a
  choice the field doesn't allow is left out and reported by member id, never by content. "None"
  in a list of images (`no_image.gif`) is an empty value, not a wrong one.

Documents changed with this: ADR 0027 (a pointer here), [PARITY.md](../PARITY.md) and
[guide/importing.md](../guide/importing.md).

## Consequences

- Whoever wants the hidden notes or the left-out values still has them in the old database.
- Showing more later is one change in the admin panel. Taking back what was shown isn't possible,
  so the importer errs towards showing less.
- Two things stay as they were. "From" and "Website" fill the ready-made fields, which everyone
  sees, also when guests couldn't open profiles on the old board. And lengths are counted in
  characters, not bytes: on a board converted to UTF-8, a value Przemo cut may show whole.
- A per-member choice for every field would replace the "(hidden)" fields. It needs its own design.
