# ADR 0026 — Every extension is enabled and disabled by an admin

- Status: accepted · 2026-11-30 · extends [ADR 0003](0003-two-tier-extensions.md) and
  [ADR 0020](0020-first-party-package-runtime.md); applies the lifecycle in
  [PLATFORM-SERVICES.md §14](../PLATFORM-SERVICES.md#14-lifecycle) to every kind of extension
- Amended by [ADR 0028](0028-theme-bundles-unsigned-with-css.md) (proposed): bundles aren't
  signed until the marketplace, and a bundle from the data volume is enabled for the files an
  admin enabled, so changed files wait for an admin and the same files coming back are on again.

## Context

The board will be extended in more ways than it is today:

- **first-party packages**, built into the image and switched on and off in
  `/admin/packages` (ADR 0020);
- **tier-1 add-ons**: a manifest plus templates and CSS, with no server code (ADR 0003);
- **tier-2 modules**: trusted TypeScript built against the SDK;
- **themes**: tokens and CSS, the first add-ons expected to be installed from files on disk
  (#169 is parked until then).

Third-party extensions will arrive as files: a directory or a `.pmext` bundle in the data
volume, put there by `postmodem ext install`, by hand or, later, by the marketplace. If having
the files there were enough to turn an extension on, an admin would lose control of the board
to whoever can write to the disk, and could only turn something off from a shell.

## Decision

**Every extension, whatever its kind or tier, is enabled and disabled by an admin in the
admin panel. Installing an extension's files never turns it on.**

- **Installed is not enabled.** Files on disk make an extension *installed*: it is validated,
  listed and kept off until an admin enables it. The one exception is the board's own
  first-party packages: until an admin sets the enabled list, they follow the board's profile
  (ADR 0019), as they do today.
- **One list for everything.** The admin panel lists every installed extension: its kind
  (package, add-on, module, theme), tier, version, where it comes from (built in, or the data
  volume), and whether it is on. Each one has an enable/disable control. The same actions are
  available from the CLI (`postmodem ext enable|disable <id>`) for boards run without a
  browser. Both write the same setting and the admin audit log.
- **The database holds the state, not the files.** Whether an extension is on is stored in
  the board's settings. Replacing the files (an upgrade) keeps that state; removing and
  re-adding them does not turn an extension back on by itself.
- **Disabling keeps data.** As PLATFORM-SERVICES §14 says, a disabled extension stops
  rendering and its endpoints return 404, but its data stays until it is uninstalled.
  Tier-1 add-ons and themes switch at once; a tier-2 module switches on the next restart, and
  the panel says so.
- **A failed check means no Enable button.** An extension whose manifest, signature, engine
  range or checks fail (a theme below the contrast thresholds, for example) is listed with the
  reason and can't be enabled.
- **Missing files are shown, not forgotten.** If an enabled extension's files disappear, the
  panel lists it as missing. Whatever depended on it falls back safely: the board and its
  members fall back from a missing or disabled theme to Classic.
- **What can't be turned off.** Core itself and the Classic theme, which is what everything
  falls back to. Every other built-in theme and every package can be disabled.
- **Who may do it:** holders of `admin.packages`, the capability `/admin/packages` already
  checks.

## Consequences

- `/admin/packages` becomes the board's extension list. It grows a kind column and covers
  themes and installed add-ons as they arrive, rather than each kind getting its own page.
- The theme loader can't ship without the enable/disable controls. Built-in themes other than
  Classic become something an admin can switch off.
- The fixed theme list in core (`THEME_IDS`) turns into a registry of installed themes, and
  the board-default and member-preference settings must accept only enabled ones, with the
  fallback above.
- A board can't be taken over just by writing files to its data volume. Turning anything on
  still takes an admin.

## Follow-on: first-party packages become separate extension packages

Once this management works at least as an MVP, the Przemo features that are already built
move out into extension packages of their own. Until then they stay where they are.

- **What already exists.** Every Przemo feature built so far is already a package with its
  own key, settings, capabilities and migrations (ADR 0020). All of them live in
  `packages/modules`, and the server app still holds their pages and imports their internals:
  - `quick-reply`, `reports`, `unread-tracking`, `revisions`, `edit-policy`,
    `login-security`, `trash-bin`, `hide-until-reply`, `ip-logging`.
  - Pages in the app: `/report.php`, `/revisions`, `/unread`, `/admin/forums/trash`,
    `/admin/users/[id]/ips`.
  - Strings: their translations sit in the core catalogue.
- **Extracting one** means its directory carries everything: manifest, server code, pages,
  CSS, translations and migrations. The app only reaches it through extension points. When
  it's turned off or removed, nothing of it is left in core.
- **Already decided to move:** the profile's last visit. Przemo's add-on list names it
  ("User Last Visit", [CATALOGUE.md](../CATALOGUE.md)), so it goes into the
  `activity-stats` package, with no core exception.
- **Bundled and on the marketplace.** First-party packages and themes keep shipping with the
  image. Each is also a marketplace item, and browsing the marketplace shows an
  **Installed** tag on what the board already has.
  *(Amended by [ADR 0031](0031-lean-image-and-marketplace-add-ons.md): only the core, the tier A packages and
  Classic, Modern and Terminal ship with the image. The rest is downloaded.)*
- **The order:**
  1. The management MVP: registry, loading from disk, and enable/disable for every kind of
     extension (this ADR).
  2. Themes as the first bundles (#169).
  3. The packages, one at a time, starting with the most self-contained.
- **Features in core to check against the matrix before then:**
  - invites and new-member limits;
  - versioned board rules (PACKAGES.md lists `registration-rules`);
  - notification digests;
  - the online marker.

  Where one turns out to be a Przemo feature rather than vanilla, it gets its own package, or
  an exception in PACKAGES.md §0.2.
