# ADR 0028 — Theme bundles are unsigned and may carry processed CSS

- Status: accepted · 2026-12-14 · amends [ADR 0026](0026-every-extension-is-enabled-by-an-admin.md)
  for the first kind loaded from disk, themes ([#187](https://github.com/postmodem-bbs/postmodem/issues/187)).
  Signing, CSS, the manifest and enabling by digest were decided on
  [#196](https://github.com/postmodem-bbs/postmodem/pull/196).

## Context

ADR 0026 lets extensions arrive as files in `<dataDir>/extensions` and keeps every one of them
off until an admin enables it. It describes themes as "tokens and CSS" and lists a signature
among the checks a bundle may fail, without saying who signs or which keys a board trusts.
PLATFORM-SERVICES already defines the manifest (§1), how add-on CSS is processed (§9.3) and the
install step, signature included (§14).

The first version of theme bundles (#196) answered these narrowly: an Ed25519 signature checked
against keys in `<dataDir>/theme-keys/`, no CSS beyond five fixed snippets, and a manifest of
its own. A later version dropped the signature and allowed CSS, checked by searching it for
banned text. Searching text is always one trick behind (a `/*` inside a string, an escape, a
`url()` carried in through a token), so this ADR settles the format on the documented design
instead, before the guide makes it public.

The board may also run as several replicas that share a database but, on several hosts, not one
`/data` (CONTAINERS §4.3). Whatever a replica finds in its own `extensions/` folder is true only
on that host.

## Decision

**Theme bundles are not signed. Their manifest is the one PLATFORM-SERVICES §1 defines. Their
CSS is parsed and rebuilt from an allow list, in the theme's own cascade layer. A bundle from the
data volume is enabled for the exact files the admin enabled, and nothing a replica finds on its
own disk changes what is enabled for the board.**

### No signatures, for now

A bundle is a manifest, `tokens.json` and an optional `theme.css`. Nothing in it is a
signature, and the board keeps no trusted keys. Nobody signs bundles yet, there is no source of
trusted keys, and whoever can write a bundle into `/data` can write a key next to it, so the
admin's Enable step (ADR 0026) is the real gate. Signing comes back with the marketplace (#70),
in its own ADR for every kind of extension.

### The manifest follows PLATFORM-SERVICES §1

`postmodem.extension.json` has `$schema` (`https://schemas.postmodem.app/extension/1.json`),
`id`, `kind`, `tier`, `mode`, `version`, `engine` and a translated `name`
(`{ "en": …, "pl": … }`, `en` required). Unknown keys are an error. `kind` is new to §1: ADR
0026 needs it to list extensions by kind, and its values are the kinds ADR 0026 names:
`package`, `add-on`, `module`, `theme`. A theme is `kind: "theme"`, `tier: 1` and
`mode: "declarative"`, since it carries no code. A kind the board can't load from disk yet is
listed with that reason.

`engine` is a range of the extension API version, not of the board's version
([ADR 0031](0031-lean-image-and-marketplace-add-ons.md#compatibility)). For a theme, that API is
the tokens and the markup its CSS relies on. It starts at `1.0.0` and gets a new major version
only when something in it breaks, so a board release that breaks nothing disables no theme. A
bundle outside the range is listed with its name and version, and can't be enabled.

### CSS is processed at install, as §9.3 says

`theme.css` (at most 64 KiB) is parsed with a CSS parser (css-tree) and rebuilt from the parse
tree. Anything not on the allow list is refused, and the bundle is listed with the reason like
any other failed check:

- **Rules:** style rules, nesting included, with any selector.
- **At-rules:** `@media`, `@supports`, `@container` and `@layer`. Everything else is refused:
  `@import`, `@font-face`, `@namespace`, `@keyframes` and any at-rule added to CSS later.
- **Functions:** `var()`, `calc()` and the other math functions, the colour functions,
  gradients, and the transform and filter functions. Everything else is refused: `url()`,
  `image-set()` (prefixed or not), `attr()`, `env()` and any unknown function.
- **Escapes** in any name, markup (`<`) in strings, and anything the parser can't read are
  refused, so nothing can be spelled in a way the check doesn't see.

The rebuilt CSS is wrapped in `@layer theme.<id>` and checked against the size limit again.
Core's own styles are in `@layer core`, and both stylesheets declare `@layer core, theme;` first,
so a theme's rules come after core's whatever their specificity (DESIGN §7). Unlike an
add-on's, a theme's CSS isn't put in `@scope`: a theme styles the whole page, not a slot of its
own. Fonts stay the ones the tokens name (the CSP allows fonts from the board only), and images
belong to a later version of the format.

The tokens end up in custom properties, so each has a grammar of its own that can't express a
function call either: colours are `#rrggbb`, lengths are numbers with `px` or `rem`, font lists
are names, and the listing shadow is lengths, a colour from `#hex`, `rgb[a]()` or `hsl[a]()`
with numbers only, and `inset`.

### A bundle from the data volume is enabled by digest

Enabling a bundle from the data volume puts `theme:<id>@<digest>` in the enabled list: the
digest of the files the admin enabled. Built-in themes and the bundles that ship with the image
stay `theme:<id>`.

- **Changed files wait for an admin.** If the files on a replica differ from the ones enabled,
  that replica serves Classic instead and the panel says the bundle is enabled for other files,
  with **Enable these files** and **Disable**. An upgrade is a change of files, so it is enabled
  again; in return, nothing an admin hasn't seen is served.
- **Enable approves what the page showed.** The panel posts the digest it listed. If the
  replica that answers has other files, because they changed since or its folder differs,
  nothing is enabled and the admin is told to look again. The CLI enables the files it finds.
- **Missing files are shown per replica.** If a replica has no files for an enabled bundle, it
  serves Classic and its panel lists the bundle as enabled but missing on that server, with
  **Disable**. When the same files come back, the bundle is on again: they are the files the
  admin enabled.
- **No replica writes board state because of its disk.** Scans only change what that replica
  shows and serves. Only an admin or the CLI changes the enabled list, and every change has an
  audit entry.

This amends two points of ADR 0026 for bundles from the data volume. "Replacing the files keeps
that state" becomes "replacing the files needs an admin to enable them again", and "removing and
re-adding them does not turn an extension back on" becomes "the same files coming back are on
again, other files wait for an admin". The point of both rules stays: nothing turns on that an
admin hasn't enabled. An enabled bundle that fails a check (an `engine` range the extension API
no longer satisfies, say) stays in the list, is shown as enabled but unusable, and can be disabled.

### The fixed style snippets go

The shipped bundles that used one carry the same rule as CSS instead.

## Consequences

- The guide documents the bundle format: `postmodem.extension.json`, `tokens.json`,
  `theme.css`, in a directory named for the ID or a `<id>.pmext` ZIP.
- This ADR changes these documents, in the same pull request:
  - [PLATFORM-SERVICES §1](../PLATFORM-SERVICES.md#1-the-manifest): the `kind` field and its
    values;
  - [PLATFORM-SERVICES §9.3](../PLATFORM-SERVICES.md#93-css--assets): theme CSS, layered but not
    scoped, and core's own layer;
  - [PLATFORM-SERVICES §14](../PLATFORM-SERVICES.md#14-lifecycle): signatures come with the
    marketplace;
  - [ADR 0026](0026-every-extension-is-enabled-by-an-admin.md): a note under its status;
  - [DESIGN §6.4](../DESIGN.md#64-package-format) and
    [CONTAINERS §5.4](../CONTAINERS.md#54-extension--theme-development): bundles aren't signed
    yet;
  - [CONTAINERS §2.4](../CONTAINERS.md#24-data-layout): themes are installed in `extensions/`,
    like every other kind;
  - [DESIGN §8](../DESIGN.md#8-accessibility--i18n), [M2](../milestones/M2.md) and
    [M2c](../milestones/M2c.md): which themes "each shipped theme" means for the tests, now
    that 19 ship, and theme bundles in M3 instead of M5;
  - [the guide](../guide/configure.md#theme-bundles).
- The loader that reads directories, `.pmext` files and the manifest is not specific to
  themes, so other kinds reuse it, and the same rules (no trust from files alone, problems
  shown, nothing on until enabled, enabled by digest) apply to them.
- Each replica needs the same `extensions/` folder to serve the same themes. `postmodem backup`
  and `restore` include it.
- A board that installs a bundle trusts its author with how the board looks, within the allow
  list. Contrast is checked for the tokens in both colour modes; what the CSS does with colours
  and layout is part of the admin's decision to enable it. The themes that ship with the image
  are checked with axe in CI in both modes.
- When the marketplace arrives, a separate ADR decides signing for every kind of extension.
