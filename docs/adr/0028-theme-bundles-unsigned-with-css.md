# ADR 0028 — Theme bundles are unsigned and may carry CSS

- Status: proposed · 2026-12-08 · amends [ADR 0026](0026-every-extension-is-enabled-by-an-admin.md)
  for the first kind loaded from disk, themes ([#187](https://github.com/postmodem-bbs/postmodem/issues/187))

## Context

ADR 0026 lets extensions arrive as files in `<dataDir>/extensions` and keeps every one of them
off until an admin enables it. It describes themes as "tokens and CSS" and lists a signature
among the checks a bundle may fail, without saying who signs or which keys a board trusts.

The first version of theme bundles (#196) answered both questions narrowly:

- **Signatures.** Every bundle had to carry an Ed25519 signature, checked against public keys
  in `<dataDir>/theme-keys/`. Nobody signs first-party or third-party themes yet, there is no
  source of trusted keys, and the marketplace (#70) that could provide one doesn't exist.
  Whoever can write a bundle into the data folder can write a key next to it, so the check
  didn't keep anyone out that the admin's enable step doesn't already.
- **No CSS.** A bundle could only turn on five fixed style snippets. That is safe, but it isn't
  what ADR 0026 or #187 describe, and it means a theme can't do much beyond its colours.

Once the bundle format is documented in the guide it is public and hard to take back, so both
answers are settled here first.

## Decision

**Theme bundles are not signed. A bundle may carry its own CSS, checked so it can't load
anything from elsewhere. Enabling one remains an admin's decision, as ADR 0026 says.**

- **No signatures, for now.** A bundle is a manifest, `tokens.json` and an optional
  `theme.css`. Nothing in it is a signature, and the board keeps no trusted keys. The
  protection is ADR 0026's own: files on disk turn nothing on, and the admin panel shows where
  each extension comes from. Signing comes back with the marketplace (#70), which can say who
  vouches for a bundle; it will cover every kind, not themes alone.
- **CSS, within limits.** `theme.css` is appended to the stylesheet generated from the tokens
  and served from the board's own origin. On install it is checked, with comments removed:
  - at most 64 KiB;
  - no `@import`, `url(`, `image-set(` or `expression(`: the board's CSP allows images from
    any `https:` host (posts embed them), so a selector on an attribute plus a background URL
    could send page data away;
  - no backslash escapes, which could spell any of the above, and no `</`.

  A bundle that fails is listed with the reason and can't be enabled, like any other failed
  check. Fonts stay the ones the tokens name (the CSP allows fonts from the board only), and
  images belong to a later version of the format if themes need them.
- **The checks cover the tokens, not what CSS does with them.** Contrast is checked for the
  token palettes in both colour modes. CSS can still set colours, hide or move things; judging
  that is part of the admin's decision to enable a bundle. The themes that ship with the image
  are checked with axe in CI in both modes.
- **The fixed style snippets go.** The shipped bundles that used one carry the same rule as
  CSS instead.

## Consequences

- The guide can document the bundle format: `postmodem.extension.json`, `tokens.json`,
  `theme.css`, in a directory named for the ID or a `<id>.pmext` ZIP.
- The loader that reads directories, `.pmext` files and the manifest is not specific to
  themes, so other kinds reuse it, and the same rules (no trust from files alone, problems
  shown, nothing on until enabled) apply to them.
- A board that installs a bundle trusts its author with how the board looks, up to the limits
  above. The admin panel says a bundle comes from the data volume, which is the cue to look
  at it first.
- When the marketplace arrives, a separate ADR decides signing for every kind of extension.
