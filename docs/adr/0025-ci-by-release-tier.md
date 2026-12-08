# ADR 0025 — CI by release tier, and release notes on the board

- Status: accepted · 2026-11-29 · amends [ADR 0001](0001-container-first-delivery.md) (when
  images are built) and [CONTAINERS.md §6](../CONTAINERS.md#6-cicd-pipeline)
- A push to `main` also runs the full tier, after the merge: see
  [ADR 0030](0030-full-e2e-on-every-push-to-main.md) (proposed).

## Context

Every pull request built an amd64 image and ran three e2e jobs (about 7 minutes), and then
ran again in the merge queue with the multi-arch image and all eleven e2e jobs (10 to 12
minutes) before it could land. A docs-only change paid the same. Actions minutes are free
for a public repository, so the cost is not money: it is the wait between "ready" and
"merged", paid once per pull request, every day.

The image built for a merge was only ever published as `:edge`. Releases rebuilt it anyway,
since the release image carries its version.

TriviaCON, the maintainer's other project, ran one quick source check on pull requests and
built its packages only for release tags. That worked well.

## Decision

**Pull requests and `main` are checked from source. Images are built only for release
tags, and the depth of testing follows the semver component that changed.**

| Event                                                   | What runs                                                                                                                                                       |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pull request, push to `main`                            | `dco`; lint, typecheck, unit tests (Postgres, Valkey, Meilisearch, the Przemo fixture), SPDX and licences, the changelog's format, `pnpm build`, the CLI smoke   |
| `vX.Y.0`, `vX.0.0` tag (pre-releases such as `-rc.1` too) | **Full:** the multi-arch image, every e2e job (both modes, both profiles, three browsers, every theme), the URL styles, the load test, the demo tour, the installer |
| `vX.Y.Z` tag with `Z > 0`                               | **Quick:** the multi-arch image, one e2e job (solo, Chromium, with the demo tour and load test), the installer                                                  |
| Manual run (`workflow_dispatch`)                        | Full or quick against any branch, for a risky change before it merges; nothing is published                                                                    |

- **No merge queue.** Pull requests merge, squashed, once `Lint, typecheck, unit tests,
  licences` and `dco` pass. `Build image` and `E2E` are no longer required checks.
- **Patches still ship an image.** The image is how most boards run Postmodem (ADR 0001),
  and a patch is often a security fix. A source-only patch would leave every `:0.x` board
  without it.
- **Image tags.** A stable release gets `:X.Y.Z`, `:X.Y`, `:X`, `:latest` and `:edge`. A
  pre-release gets `:X.Y.Z-pre` and `:edge` only. `:edge` is therefore **the newest
  tagged build, pre-releases included**, not the newest commit on `main`. To put a change
  on `:edge` without a release, tag a pre-release.
- **`main` stays releasable** by the same rule as before: every commit came through a pull
  request whose source checks passed. Browser, theme and image problems now surface at the
  next tag instead of at merge time. A failed tag is fixed with a new patch tag; tags are
  never moved (the `release-tags` ruleset).

### Release notes

- **`CHANGELOG.md`** ([Keep a Changelog](https://keepachangelog.com/)) is the one source.
  Each pull request adds a line under `## Unreleased`, in `Added`, `Changed`, `Deprecated`,
  `Removed`, `Fixed` or `Security`, ending with its number (`(#172)`). A pull request
  with nothing a board owner would notice (CI, tests, internal docs) adds none.
- **The next version follows from it.** Anything under `Added`, `Changed`, `Deprecated` or
  `Removed` makes a minor release (a major after 1.0 when the line says **Breaking**);
  only `Fixed` and `Security` make a patch. `node scripts/changelog.mjs next` prints it.
- **Cutting a release:** rename `## Unreleased` to `## X.Y.Z — YYYY-MM-DD`, open a new
  empty `## Unreleased`, merge that, tag the merge commit. The GitHub release takes its
  notes from that section (`node scripts/changelog.mjs notes X.Y.Z`).
- **On the board** (#175): every footer links to **Release notes** (`/release-notes`), a
  page rendered from the `CHANGELOG.md` bundled in the build, so a board shows the notes
  of the version it runs. Only the demo board also has a **Release notes** forum, one
  thread per released version, patches included, posted by a `Postmodem` account that
  can't sign in. Other boards don't get it: nothing posts into a real board's forums
  (owner's decision, 2026-11-30).
- **No guided or pop-up tours.** The demo board's feature tour stays what it is: a
  category of ordinary forums and threads.

## Consequences

- Waiting for a merge drops from about 15 minutes (pull request, then queue) to the source
  checks, about 3.
- A Firefox, WebKit or theme regression can sit on `main` until the next minor tag. Run
  the full suite by hand on a change that is likely to cause one.
- Releases carry more weight: tag often enough that problems surface close to their
  cause. A patch tag is cheap (about 6 minutes) and also refreshes `:edge`.
- The `fixtures` and `pages` workflows are unchanged: they already run only when their
  own files change.
