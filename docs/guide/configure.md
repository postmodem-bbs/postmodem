# Configuring a board

A board has two kinds of settings:

- **Infrastructure**: where it runs, its database, mail, search. Set by whoever runs the
  container, never from the browser. Read at start-up.
- **Board settings**: name, registration, posting limits, URL style, packages and the rest.
  Changed in the admin panel (**Admin** → Board settings) or with `postmodem settings`.
  A package's own settings, such as the time limit for editing posts, are linked from its row
  under **Admin** → **Extensions** while the package is enabled.
  Running servers pick changes up within a few seconds.

## Infrastructure

Each setting comes from, in order (later wins): its default, `/data/postmodem.toml`, a
`POSTMODEM_*` environment variable, then `POSTMODEM_*_FILE` (the value read from a file, for
Docker secrets). Invalid configuration stops the board at start-up with a message naming the
variable. A misspelt `POSTMODEM_*` variable gets a warning with the likely intended name.

`postmodem config print` shows the effective configuration and where each value came from,
with secrets hidden. `postmodem doctor` checks it along with the data directory, database,
migrations and mail.

| Variable | Default | What it is |
|---|---|---|
| `POSTMODEM_PUBLIC_URL` | `http://localhost:8080` | the board's address exactly as visitors type it (links in e-mails, cookies) |
| `POSTMODEM_DATA_DIR` | `/data` | where the SQLite database, uploads, backups and the generated secret key live |
| `POSTMODEM_DATABASE_URL` | `sqlite://<data>/db/postmodem.sqlite` | or `postgres://user@host:5432/db` |
| `POSTMODEM_DATABASE_PASSWORD(_FILE)` | | the Postgres password, kept out of the URL |
| `POSTMODEM_SECRET_KEY(_FILE)` | generated into `<data>/secrets` | signs sessions and tokens; at least 32 characters. Every replica of a stack must share it, or a guest served by two of them is counted twice in "Who is online". Changing it breaks the unsubscribe links in mass e-mails already sent |
| `POSTMODEM_HOST`, `POSTMODEM_PORT` | `0.0.0.0`, `8080` | where the web server listens |
| `POSTMODEM_MAIL_URL` | `log://` | `smtp://user:pass@host:587` or `smtps://…:465`; `log://` writes e-mails to the log instead |
| `POSTMODEM_MAIL_FROM` | `noreply@<public host>` | the sender, e.g. `"Our Board" <forum@example.org>` |
| `POSTMODEM_PROFILE` | `essentials` | the packages that are on until an admin picks: `vanilla` (none), `essentials` or `przemo` ([PACKAGES.md §5](../PACKAGES.md)) |
| `POSTMODEM_REGISTRATIONS_PER_IP_HOUR` | `10` | registrations one address may make per hour before delays start; `0` for none (LAN parties, schools, CI) |
| `POSTMODEM_SEARCH_URL` | `builtin://` | the database's own search, or `meilisearch://search:7700` with `--profile search` |
| `POSTMODEM_SEARCH_KEY(_FILE)` | | the Meilisearch API key |
| `POSTMODEM_COUNTERS_URL` | `memory://` | view counters' buffer; `valkey://valkey:6379` shares it between replicas (`--profile scale`) |
| `POSTMODEM_REALTIME_URL` | `memory://` (SQLite), `postgres://` (Postgres) | live updates between processes; or `valkey://valkey:6379` |
| `POSTMODEM_TRUSTED_PROXIES` | | proxy addresses or CIDRs, comma-separated ([install.md](install.md#behind-a-reverse-proxy)). If they are missing or wrong, every guest counts as one in "Who is online" |
| `POSTMODEM_PROXY_HOPS` | `0` (`1` with trusted proxies) | how many proxies stand between visitors and the board |
| `POSTMODEM_LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `POSTMODEM_SOURCE_URL` | this release's source on GitHub | the footer's "Source code" link (AGPL); set it if you run modified code |
| `POSTMODEM_DEMO` | off | `1`: an empty board starts as the [demo](demo.md). Never for a real board |

Used once, by `postmodem init` (the first administrator): `POSTMODEM_ADMIN_USERNAME` (default
`admin`), `POSTMODEM_ADMIN_EMAIL`, `POSTMODEM_ADMIN_PASSWORD(_FILE)`.

Accepted but not used yet (planned, [CONTAINERS.md §3](../CONTAINERS.md#3-configuration)):
`POSTMODEM_CACHE_URL`, `POSTMODEM_QUEUE`, `POSTMODEM_STORAGE_URL`, `POSTMODEM_AV_URL`,
`POSTMODEM_EXTENSIONS`.

The same settings in `/data/postmodem.toml` use lower-case names without the prefix:

```toml
public_url = "https://forum.example.org"
mail_url = "smtp://forum:secret@mail.example.org:587"
log_level = "info"
```

## Board settings

```bash
postmodem settings list
```

```bash
postmodem settings set core.registration.inviteOnly true
```

Values are JSON, or plain text for strings. The ones people change most:

| Setting | Default | |
|---|---|---|
| `core.board.name`, `core.board.description` | `Postmodem`, empty | shown in the header and page titles |
| `core.board.defaultLocale` | `en` | `en` or `pl`; each member can pick their own |
| `core.board.defaultTheme` | `classic` | each member and guest can pick their own |
| `core.registration.open`, `core.registration.inviteOnly` | `true`, `false` | invite links: `postmodem invite create` |
| `core.registration.verifyEmail` | `true` | new accounts confirm their e-mail address |
| `core.registration.minimumAge` | `0` | `13`, `16` or `18`: new members confirm they are at least that old (`0`: not asked); existing members aren't asked again |
| `core.newMembers.posts` | `3` | until then: no links in posts, no private messages |
| `core.posting.floodSeconds`, `core.posting.perHour` | `15`, `30` | seconds between a member's posts, and posts per hour |
| `core.email.massPerMinute` | `60` | mass e-mail: messages a minute, at most (1 to 300); stay below what your mail provider allows |
| `core.urls.style` | `classic` | `classic` (phpBB2's `viewtopic.php?t=3`), `numbered` or `slug` ([ADR 0012](../adr/0012-configurable-permalinks.md)) |
| `core.extensions.enabled` | the profile's packages, Classic, Modern and Terminal | rather: `postmodem ext enable <id>`; replaces `core.packages.enabled` on the first switch |
| `core.demo.enabled` | `false` | set by `postmodem demo`: the sign-in page offers the demo accounts |

## Theme bundles

Classic, Modern and Terminal ship with Postmodem, enabled by default. Classic is always
available as the fallback. Every other theme is a bundle you install
([ADR 0031](../adr/0031-lean-image-and-marketplace-add-ons.md)). Bundles found in
`<dataDir>/extensions` appear under **Admin** → **Extensions**, off until you enable them
there or with `postmodem ext enable <id>`. Postmodem looks at the folder when it starts and
again every few seconds.

### Getting the 16 Postmodem themes

From 0.2.0, each [release](https://github.com/postmodem-bbs/postmodem/releases) carries 16
more themes as `.pmext` files, such as `library.pmext` and `summit.pmext`. CI has installed
each of them on a test board and checked it with axe in light and dark mode before the release
was published. To install one:

1. Download the files you want from the release's **Assets**.
2. Copy them into the board's `extensions` folder, `/data/extensions` in the image:

   ```bash
   docker cp library.pmext postmodem:/data/extensions/
   ```

   For a stack, use `docker compose cp library.pmext web:/data/extensions/`, and give every
   web replica the same folder.
3. Within a few seconds the theme is listed under **Admin** → **Extensions**. Enable it there
   or with `postmodem ext enable library`. Members can then choose it in the theme picker.

**Updating:** a newer release may carry a newer version of a theme. Nothing updates by itself.
Replace the file with the new one. Readers get Classic until you look at the theme under
**Admin** → **Extensions** and choose **Enable these files**. To remove a theme, disable it,
then delete its file.

A bundle from the data volume is enabled for the files you enabled
([ADR 0028](../adr/0028-theme-bundles-unsigned-with-css.md)):

- If its files change (an upgrade, say), readers get Classic until you enable the new files:
  the panel offers **Enable these files**.
- If its files are missing, the panel says so and readers get Classic. When the same files
  come back, the theme is on again.
- Each replica reads its own `extensions/` folder, so with several replicas on several hosts,
  give every one of them the same folder. `postmodem backup` and `restore` include it.

### Making a bundle

A bundle is a directory named for the theme's ID, or a ZIP named `<id>.pmext`, with these
files at its root:

- `postmodem.extension.json`, the manifest
  ([PLATFORM-SERVICES §1](../PLATFORM-SERVICES.md#1-the-manifest)). Other keys are refused:

  ```json
  {
    "$schema": "https://schemas.postmodem.app/extension/1.json",
    "id": "my-theme",
    "kind": "theme",
    "tier": 1,
    "mode": "declarative",
    "version": "1.0.0",
    "engine": "^1.0.0",
    "name": { "en": "My theme", "pl": "Mój motyw" }
  }
  ```

  `engine` is a semver range of the extension API version, which is `1.0.0` and separate from
  the board's version: it gets a new major version only when a change can break extensions
  ([PLATFORM-SERVICES §1.2](../PLATFORM-SERVICES.md#12-compatibility)). `name` needs at least
  `en`.
- `tokens.json`: both colour palettes and the other theme tokens. Postmodem checks their
  contrast in light and dark mode and generates the stylesheet from them. Each token takes
  plain values only: colours as `#rrggbb`, lengths in `px` or `rem`, no functions.
- `theme.css` (optional, at most 64 KiB): rules added after the core styles. Postmodem parses
  it and rebuilds it from what themes may use:
  - style rules with any selector, nesting included;
  - the at-rules `@media`, `@supports`, `@container` and `@layer`;
  - the functions `var()`, `calc()` and the other math functions, colour functions,
    gradients, transforms and filters.

  Anything else is refused, including `url()`, `image-set()`, `@import`, `@font-face`,
  `attr()` and escapes in names, so a theme can't load anything from another site. Your rules
  win over the core styles whatever their specificity.

The [Summit theme's sources](../../extensions/summit/) show the three files. To turn a
directory into a `.pmext` file, run `postmodem ext pack <dir>... [--out <dir>]`: it runs the
checks a board runs and writes nothing if one fails. It needs no board, so `pnpm cli ext pack
extensions/summit` works from a source checkout. A bundle that fails a check on a board is
listed with the reason and can't be enabled. Bundles aren't signed: anyone who can write to
the data folder can add one, so look at a bundle before you enable it.
