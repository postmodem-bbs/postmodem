# ADR 0031 — A lean image, and everything else as a downloadable extension

- Status: proposed · 2026-12-14 · would amend
  [ADR 0026](0026-every-extension-is-enabled-by-an-admin.md) ("Bundled and on the
  marketplace"), [ADR 0019](0019-package-tiers-and-essentials-profile.md) (what the `przemo`
  profile is) and [CATALOGUE.md](../CATALOGUE.md#questions-for-the-owner), decision 4
- Builds on ADR 0028 (theme bundles, enabling by digest), itself still proposed in
  [#196](https://github.com/postmodem-bbs/postmodem/pull/196)

## Context

On 2026-11-30 we decided that every first-party package and theme ships in the image and is
also listed on the marketplace. With about 40 tier B packages planned and 16 themes waiting in
#196, that makes the image a catalogue: most of what an admin sees under **Extensions** would be
things they never asked for. Przemo's board was like that, and most admins turned a large share
of it off again (ADR 0019).

The owner's aim is a rather bare product: vanilla, plus the Przemo features and improvements
that earn their place. Anything else is an extension an admin adds to a board that is already
running. The model for how that should feel is the Steam Workshop: a mod can be downloaded but
inactive, or downloaded but made for another version of the game, and the game lists it with a
warning either way.

## Decision

**The image carries the core, the tier A packages and three themes. Every other extension is
downloaded into the board. The admin panel lists everything installed, whether or not it is on
or works, and says why when it doesn't.**

### What ships in the image

| Extension                                             | Where it comes from                 |
| ----------------------------------------------------- | ----------------------------------- |
| Core                                                  | The image                           |
| Tier A packages                                       | The image, on in `essentials`       |
| Classic, Modern, Terminal                             | The image                           |
| Tier B packages                                       | Download                            |
| Every other theme, the 16 from #169 included          | Download: the marketplace's first content |
| Tier C and third-party extensions                     | Download, from their authors        |

- An extension moves into the image by moving to tier A, with a reason in PACKAGES.md §2.11.
- What ships in the image is updated with the image. The marketplace lists it as
  **Included** and offers no separate download or update for it.
- The `vanilla` and `essentials` profiles stay as they are. **`przemo` becomes a collection**:
  a named list of extensions to download together, as Workshop collections are. Installing a
  collection still turns nothing on without the admin's confirmation (ADR 0026).

### What the admin sees

Installed, enabled and working are three separate facts, and the panel shows all three.

| State                        | Meaning                                                             | The admin can                  |
| ---------------------------- | ------------------------------------------------------------------- | ------------------------------ |
| **Available**                | On the marketplace, not on this board                               | Install                        |
| **Off**                      | Installed and usable, not enabled                                   | Enable, uninstall              |
| **Off, can't be enabled**    | Installed, but made for another version, or fails a check           | See why, uninstall             |
| **On**                       | Enabled and working                                                 | Disable                        |
| **On, not working**          | Enabled, but incompatible, changed, broken or missing on this server | See why, disable              |

**Update available** can accompany any installed state. Every entry keeps its name and version,
incompatible ones included.

An extension that stops working stays in the list and keeps its data. The board starts and runs
without it, and a theme falls back to Classic. Once the same files work again, after a board
update for example, the extension is on again without another decision.

### Compatibility

- **`engine` is a range of the extension API version**, not of the board's release. The
  extension API is what extensions build against: the SDK (EXTENSION-POINTS §1.2) and, for
  themes, the tokens and the markup their CSS relies on. It gets a new major version only when
  something in it breaks, so a board release that breaks nothing disables nothing.
- **There is no "enable anyway".** A game loses a save; a board can lose other people's posts. A
  later ADR may allow it for themes, where the worst case is an ugly page.
- **No extension requires another one.** Dependencies stay optional, as in PACKAGES.md: the
  part that needs a missing extension hides itself. What two extensions both need belongs in
  the platform. There is no dependency resolver.
- **Before a board update**, the admin can see which enabled extensions won't work on the new
  version. The marketplace offers the newest version of an extension that fits the board.

### Updates

**No extension updates itself.** The panel says an update is available, and the version the
admin enabled keeps running until they take it. Updating is one action: it downloads the new
version, checks it, and enables exactly those files (ADR 0028). If a check fails, the old
version stays. "Update all" does the same for each one.

### Until the marketplace exists

The marketplace comes with M5, after 1.0. A `.pmext` file is enough before then:

- **Themes:** the 16 themes leave the image before 0.2.0, the first release that would have
  carried them. They are published as `.pmext` files with each release, and an admin copies the
  ones they want into `<dataDir>/extensions`.
- **Tier B packages:** only themes load from disk at first (#196); add-ons and modules follow with the SDK
  in M4. The tier B packages built in M3 stay in the image, off, until then, and leave it before
  Beta. Their IDs and tables don't change, so a board that used one installs the file, enables it and has
  its data back.
- **Boards without internet access** keep working this way after the marketplace arrives.

## Open questions

1. **Does the marketplace move before 1.0?** If it doesn't, 1.0 ships with files copied by hand.
   Recommended: keep it in M5, and judge the manual route with real boards in Beta.
2. **Can a tier-2 module be installed from the panel?** It runs on the server with full trust.
   [CONTAINERS.md §9](../CONTAINERS.md#9-open-decisions) recommends leaving that off unless the
   operator opts in. With tier B downloaded, this affects far more boards than before. It has to
   be settled with M4's module loading.
3. **Which collection does an import get?** An imported Przemo board may hold data for tier B
   packages it hasn't installed. Recommended: the import names them and points to the downloads.
   Settle it in Beta with the importer slices (ADR 0024).

How the marketplace is hosted, signed and reached stays with
[#70](https://github.com/postmodem-bbs/postmodem/issues/70).

## Consequences

- A new board is small and its extension list is short. An admin who wants all of Przemo has an
  extra step.
- First-party extensions use the same format, loader and checks as third-party ones, so gaps in
  the platform show up in our own work first.
- Tier B extensions and themes can be released apart from the board, and each needs its own
  version, changelog and compatibility range.
- CI can no longer test every first-party extension just by building the image. It has to
  install the downloadable ones on a test board.
- `engine` has to mean the extension API version before #196 merges, because its guide makes
  the manifest public. That change belongs in ADR 0028.
- If accepted, these documents change in the same pull request:
  - [ADR 0026](0026-every-extension-is-enabled-by-an-admin.md) and
    [ADR 0019](0019-package-tiers-and-essentials-profile.md): a note under their status;
  - [CATALOGUE.md](../CATALOGUE.md): the introduction and decision 4;
  - [PACKAGES.md](../PACKAGES.md#5-distribution-profiles) §2.11 and §5: tier B is downloaded,
    and `przemo` is a collection;
  - [DESIGN.md](../DESIGN.md#10-delivery-plan) §6, §7, §10 and §11: the states, the shipped
    themes, the delivery plan and the list of decisions;
  - [PLATFORM-SERVICES.md](../PLATFORM-SERVICES.md#14-lifecycle) §1 and §14: `engine`, the
    states and updates;
  - [EXTENSION-POINTS.md](../EXTENSION-POINTS.md#12-registration) §1.2: `engine`;
  - [CONTAINERS.md](../CONTAINERS.md#54-extension--theme-development) §5.4 and §9: installing
    and updating;
  - [Beta.md](../milestones/Beta.md): how tier B packages reach an imported board.
- Issues to update: #49 and #58 (tier B is downloaded), #60 and #62 (loading modules from
  disk), #70 (states, updates, collections), #108 and #110 (imports). Moving the 16 themes out
  of the image needs an issue of its own in M3.
