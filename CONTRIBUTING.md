# Contributing to Postmodem

Thanks for helping! A few ground rules keep the project healthy.

## Developer Certificate of Origin (DCO)

Every commit must be signed off, certifying that you wrote the change or have
the right to submit it under the project's licences
([developercertificate.org](https://developercertificate.org/)):

```bash
git commit -s -m "Describe the change"
```

This adds `Signed-off-by: Your Name <you@example.org>`, which must match the
commit's author. There is no CLA: you keep your copyright.

The sign-off is checked at every step, by one script
([`scripts/dco.mjs`](scripts/dco.mjs)):

- `pnpm install` turns on the repository's git hooks (`core.hooksPath`
  `.githooks`). In an existing clone, run `pnpm run prepare` once.
- The `commit-msg` hook refuses an unsigned commit. The `pre-push` hook refuses
  to push unsigned commits, including rebased or cherry-picked ones.
- The `dco` CI job fails the pull request, and the main guard flags any commit
  on `main` without a sign-off.
- Commits made in GitHub's web interface require a sign-off (a repository
  setting).

Dependabot is the one exception. GitHub authors its commits under one address
and signs them off under another, so a bot listed in `scripts/dco.mjs` only
needs a sign-off line, and in CI only in a pull request the bot opened itself.
A commit you add to a Dependabot pull request is checked as yours.

Forgot it? `git rebase --signoff origin/main && git push --force-with-lease`.
`pnpm check:dco` checks your branch before you push.

**Coding agents** follow [AGENTS.md](AGENTS.md). An agent commits under, and
signs off as, the person it works for. It never bypasses the hooks or signs off
for anyone else. If you let an agent commit for you, its sign-off is your
certification.

## Licences

| Path                        | Licence           |
| --------------------------- | ----------------- |
| everything not listed below | AGPL-3.0-or-later |
| `packages/sdk/**`           | Apache-2.0        |
| `docs/**`                   | CC-BY-4.0         |

Every source file starts with an SPDX header, for example:

```ts
// SPDX-License-Identifier: AGPL-3.0-or-later
```

`pnpm check:spdx` verifies headers; `pnpm check:licenses` verifies that every
production dependency has a compatible licence. See
[ADR 0010](docs/adr/0010-agpl-core-apache-sdk.md).

## Before you open a pull request

```bash
pnpm check     # lint, typecheck, unit tests, SPDX headers, dependency licences
pnpm e2e       # end-to-end and accessibility tests (needs a running board)
```

Design decisions live in [`docs/`](docs/) and [`docs/adr/`](docs/adr/). If a
change contradicts an ADR, propose a new ADR first.

## Demo board

The demo board (`postmodem demo`) shows off everything a visitor can see, so **a pull request
that adds or changes something visible updates the demo in the same pull request**:

1. Add content that shows it to the feature tour in
   [`apps/server/src/lib/server/demo-content.ts`](apps/server/src/lib/server/demo-content.ts):
   a forum, a topic, a member, a message. Append it: the base board above it is the e2e
   fixture, and specs depend on its IDs.
2. Add a check that it's there to [`e2e/demo-tour.spec.ts`](e2e/demo-tour.spec.ts).
3. If it belongs in the guided tour, add a step to [`docs/LIVE-DEMO.md`](docs/LIVE-DEMO.md).
4. Add its line to [`CHANGELOG.md`](CHANGELOG.md) (see [Changelog and releases](#changelog-and-releases)).

To look at it, rebuild a local demo board: `pnpm cli demo --reset` (SQLite, with the board
stopped), or remove the container's volume. Every demo account signs in with one click from
the sign-in page; the password is `postmodem-demo`.

## Changelog and releases

[`CHANGELOG.md`](CHANGELOG.md) is the one source of release notes
([ADR 0025](docs/adr/0025-ci-by-release-tier.md)).

- **Every pull request** that a board owner or member would notice adds one line under
  `## Unreleased`, in `### Added`, `Changed`, `Deprecated`, `Removed`, `Fixed` or
  `Security`, ending with its pull request number (`(#172)`). Mark an incompatible change
  `**Breaking**`. CI, tests and internal docs add none.
- **The version follows from it.** `node scripts/changelog.mjs next` prints it: a patch
  when Unreleased holds only `Fixed` and `Security`, a minor otherwise, a major for a
  breaking change from 1.0 on.
- **Cutting a release:** in a pull request, rename `## Unreleased` to
  `## X.Y.Z — YYYY-MM-DD` and open a new empty `## Unreleased` above it. Once it has
  merged, tag the merge commit and push the tag:

  ```bash
  git tag -s vX.Y.Z -m "Postmodem X.Y.Z" && git push origin vX.Y.Z
  ```

  CI builds and tests the image for that tier, publishes it and opens the GitHub release
  with that version's notes. If the tag fails, fix it in a new patch: tags are never moved.
- **Pre-releases** (`vX.Y.Z-rc.1`, `-beta.1`) work the same way and move only `:edge`.

## Tracking work

Progress is tracked in the
[**Postmodem roadmap**](https://github.com/orgs/postmodem-bbs/projects/2)
GitHub Project. The
docs say _what_ and _why_; the Project says _where it stands_.

- Each milestone (M0–M5, with M2a–M2c, and Beta) is a repository milestone with one `epic` issue. Its
  slices and packages are sub-issues of that epic.
- Plans come from [`docs/milestones/`](docs/milestones/). When a plan changes,
  update the doc and its issues in the same change.
- Status flows Backlog → Ready → In progress → In review → Done. Reference the
  issue in your commit or pull request (`Closes #31`) so it closes on merge.
- Pull requests list their scope as the Project lays it out (milestone, epic,
  issues closed or advanced, dependencies). The
  [pull request template](.github/pull_request_template.md) asks for it.
- Feature issues say which side of [ADR 0004](docs/adr/0004-core-is-vanilla-phpbb2.md) they
  are on: `scope: vanilla` for what vanilla phpBB2 had (core, in every profile), and
  `scope: przemo` for what Przemo added (a package). Platform, ops and theming work takes
  neither.
- Owner-only tasks carry the `owner-action` label. Open questions carry
  `decision`, and are settled in an ADR.

## Branch rules

`main` is always releasable: every change reaches it through a pull request
that passed CI, and its history is never rewritten.

- **Pull requests only.** No direct pushes to `main`, no force-pushes, no
  deleting it. Pull requests are squash-merged, so `main` stays linear and each
  commit names its pull request (`… (#75)`). Merge with "Squash and merge" (or
  `gh pr merge <n> --squash --auto`) once the required checks pass.
- **Required checks:** `Lint, typecheck, unit tests, licences` and `dco`. They
  check the source: lint, typecheck, unit tests against Postgres, Valkey,
  Meilisearch and the Przemo fixture, SPDX headers, licences, the changelog's
  format, `pnpm build` and the CLI from source. They run again on the push to
  `main`.
- **Where CI runs what** ([ADR 0025](docs/adr/0025-ci-by-release-tier.md),
  [ADR 0030](docs/adr/0030-full-e2e-on-every-push-to-main.md)): pull requests
  are checked from source only. Every push to `main` then runs every e2e job
  (both modes, both profiles, three browsers, every theme) on the merged commit,
  without holding up the merge; a failure opens or updates the "CI on main is
  failing" issue. Release tags run the same full suite for a `vX.Y.0` or
  `vX.0.0` tag and one job (solo, Chromium) for a patch tag. A change likely to
  break a browser, a theme or the image runs a tier by hand first:
  **Actions → CI → Run workflow** on its branch, or
  `gh workflow run ci.yml --ref <branch> -f suite=full`. Bring the branch up to
  date with `main` before you do, so the run tests what will land.
- **Code scanning:** CodeQL (GitHub's default setup) must have analysed the
  pull request, and the pull request must not introduce a high or critical
  security alert, or an error-level alert. Fix the alert, or have a maintainer
  dismiss it with a reason when it's a false positive.
- **Reviews:** review threads must be resolved. While the project has one maintainer, no approving
  review is required; raise `required_approving_review_count` in the ruleset
  when that changes.
- **Release tags** (`v*`) are created once and never moved or deleted.
- **Emergencies:** an administrator may merge a pull request whose checks
  can't pass (a broken runner, say), still through the pull request. Say why in
  the pull request.

The rules are code, in [`.github/rulesets/`](.github/rulesets/). An
administrator applies a change to them with:

```bash
node scripts/rulesets.mjs apply
```

and `node scripts/rulesets.mjs check` compares GitHub with the files. The
**Main guard** workflow runs that check weekly and when the files change, and on
every push to `main` it fails if a commit got there without a merged pull
request or if `main` was force-pushed.

GitHub only enforces rulesets for public repositories or on a paid plan. Until
then the rules above hold by convention: the Main guard workflow reports a
breach after the fact, and the check prints a warning instead of failing. Turn
on the local hook that refuses pushes to `main` from your clone:

```bash
git config core.hooksPath .githooks
```
