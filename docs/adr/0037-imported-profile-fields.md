# ADR 0037 — Imported profile fields: never more public than before, never required

- Status: proposed · 2026-12-31 · refines the import in
  [ADR 0027](0027-minimal-registration-and-board-defined-profile-fields.md) ·
  [#133](https://github.com/postmodem-bbs/postmodem/issues/133)

## Context

ADR 0027 has the importer turn phpBB2's and Przemo's profile columns into board-defined fields and
"keep everything". Three things on the old board have no counterpart here:

- Przemo let **each member** hide their Gadu-Gadu number (`user_viewaim`), and an administrator
  switch a custom field off for one member (`user_allow_field_N`). A field here has one visibility
  for every member.
- A Przemo custom field could be for staff only and not editable: a note **the member never saw**.
  Here a member always sees their own values, on the profile and in the export.
- Fields could be required. Here a required field is asked of every member who hasn't filled it in.

## Decision

- **Hidden values get a field of their own**, "Gadu-Gadu (hidden)" or "<name> (hidden)", which only the
  member and administrators see. It is made only if a member had hidden a value.
- **A field switched off on the old board** comes in visible to the member and administrators only.
  Closed messengers that were on are visible to the member and staff, as ADR 0027 says. If guests
  couldn't open profiles, a public field becomes one for members.
- **Values the member never saw are not imported.** The report names the field. This is the
  exception to "keeps everything".
- **No imported field is required.** The report says which were, and an administrator can switch
  it on.
- **Values are checked, not cleaned.** One with control characters, a failed decoding, a length or a
  choice the field doesn't allow is left out and reported by member id, never by content.

Documents changed with this: ADR 0027 (a pointer here), [PARITY.md](../PARITY.md) and
[guide/importing.md](../guide/importing.md).

## Consequences

- Whoever wants the hidden notes or the left-out values still has them in the old database.
- Showing more later is one change in the admin panel. Taking back what was shown isn't possible,
  so the importer errs towards showing less.
- A per-member choice for every field would replace the "(hidden)" fields. It needs its own design.
