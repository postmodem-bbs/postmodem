# ADR 0030 — The full e2e suite runs on every push to `main`

- Status: proposed · 2026-12-09 · amends [ADR 0025](0025-ci-by-release-tier.md) (what runs on
  a push to `main`) and [CONTAINERS.md §6](../CONTAINERS.md#6-cicd-pipeline)

## Context

ADR 0025 checks pull requests and `main` from source only and runs the image and the e2e
suite for release tags. It named the cost: "A Firefox, WebKit or theme regression can sit on
`main` until the next minor tag. Run the full suite by hand on a change that is likely to
cause one."

That cost arrived on 2026-12-08. The manual full run on #196 failed five e2e jobs, none of
them on anything #196 touched (#206, #207):

- two bugs had reached `main`: registering without JavaScript always failed, and a settings
  save on the stack board could be dropped;
- tests for #135, #136, #148 and #150 failed in Firefox, WebKit or the stack job.

Each had merged with green checks, because pull requests and `main` run no browser at all.
They surfaced on the next contributor's branch, who had followed AGENTS.md and run the full
tier, and who then had to work out which failures were theirs. Running a tier by hand
depends on the author guessing that a change is risky. None of these four looked it.

## Decision

**Every push to `main` runs the full tier after it lands, as a tagged `vX.Y.0` does. It
doesn't gate the merge. A failure opens one tracking issue.**

| Event                                        | What runs                                                                                     |
| -------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Pull request                                 | Unchanged: the source checks                                                                  |
| Push to `main`                               | The source checks, then **full**: an amd64 image (not pushed), every e2e job, the installer   |
| `vX.Y.0`, `vX.0.0` tag; `vX.Y.Z` tag, `Z > 0` | Unchanged: full; quick                                                                        |
| Manual run                                   | Unchanged: full or quick against any branch, nothing published                                |

- **Not a gate.** The required checks stay `Lint, typecheck, unit tests, licences` and
  `dco`, and merging waits only for them, as ADR 0025 decided. The full tier runs on the
  merge commit, so a failure points at the pull request that caused it, not at the next
  branch that happens to run it.
- **One run at a time.** Runs on `main` aren't cancelled. While one runs, GitHub keeps only
  the newest waiting run, so after a burst of merges the commits in between are tested
  together in the next run.
- **A failure opens an issue.** When a run on `main` fails, a `report` job opens an issue
  titled "CI on main is failing" (label `bug`), naming the commit, its pull request, the run
  and the failed jobs. If one is already open, it adds a comment instead. A maintainer closes
  it once `main` is green again. It doesn't depend on whoever merged reading GitHub's e-mail.
- **Nothing is published.** As on a manual run, the image is a single-arch artifact for the
  e2e jobs. `:edge` stays the newest tagged build (ADR 0025).
- **Pull requests stay source-only.** Running the quick tier (one Chromium job) on every
  pull request was considered and rejected. It brings back the wait that ADR 0025 removed,
  and it would have caught none of the failures above: they were all Firefox, WebKit or
  stack. The manual full run stays the way to test a risky change before it merges.

## Consequences

- A browser, theme or image regression shows up within one run of the merge that caused
  it, about 10 minutes, not at the next release tag or on someone else's branch.
- A contributor's manual full run fails only on their own change, as long as their branch
  is up to date with `main`.
- Each merge uses about 17 runner jobs. Actions minutes are free for a public repository,
  and nobody waits for them.
- `main` can be red after a merge, and the merge stays. The fix is the next pull request,
  or a revert when the fix isn't obvious.
- A tagged release still runs its own tier on the image it publishes. A green `main` makes
  a red tag rarer but doesn't replace it.
