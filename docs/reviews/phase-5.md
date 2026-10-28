# Phase 5 review: In your workflow

**Date:** 2026-10-08 · **Branch:** `phase-5`

## How it was checked

Fresh clone of `phase-5`: `pnpm install --frozen-lockfile`, `pnpm turbo run build lint typecheck test` → **43/43**; the committed action bundle matched a fresh build; `pnpm turbo run e2e --concurrency=1` → demo-buggy 20, web 15. Unit/integration: shared 49, agent 93, eval 18, db 6, jobs 13, storage 3, cli 14, action 4, web 2, demo-buggy 11, parcel-tracker 7.

## Gate

> A GitHub Action runs a saved cast against a pull request's preview URL and posts only *new* issues as a pull request comment.

| Gate item | Verdict |
|---|---|
| A GitHub Action runs a saved cast against a PR's preview URL | **Met offline.** `packages/action` runs a saved scenario through the public API with the preview URL (input or Vercel `deployment_status`), tested end to end against built demo-buggy and the local API. |
| Posts only *new* issues as a PR comment | **Met offline (live check queued).** Against a local stand-in for GitHub's REST API: one comment with only `new` issues (screenshot, replay link), updated in place on the next run. "New" comes from HW-502's comparison, which passes both acceptance tests (0 falsely new across two differently-worded runs; exactly the turned-off bug `fixed`). Posting on a real PR is the owner's (inbox 11). |

## Tickets

| Ticket | Status | Review |
|---|---|---|
| HW-501 Saved scenarios | done | Templates with `{{preview_url}}`, one shared `createScenarioRun` for UI/CLI/API. |
| HW-502 Fingerprint + diff | done | One-to-one matching with a tiebreaker for unclear pairs; unclear-and-rejected stays `new` (a duplicate beats a hidden regression). Acceptance tested with a scripted persona that actually detects bugs, not one told about them. The live tiebreaker's quality rides on the owner's evals. |
| HW-503 API + keys | done | Framework-free handler shared by the dashboard and tests; keys hashed, shown once, revocable. Workspace scoping is a placeholder until HW-601. |
| HW-504 GitHub Action | done (offline) | Self-contained bundle committed and checked in CI; marker-based upsert keeps one comment per scenario. |
| HW-505 Export to GitHub Issues | done | Prefilled "new issue" links only; Hallway never files issues itself. |

## Risks

- **No auth on the dashboard yet** (API keys protect only the API). Phase 6 adds accounts, workspaces and domain verification, so don't deploy publicly before then.
- **The Action needs a dashboard reachable from GitHub.** That means deploying the web app (with Neon/R2/Trigger.dev) or tunnelling for a first test.
- **Fingerprints are title/route based.** Apps where the same symptom appears on many routes, or titles in other languages, will lean more on the tiebreaker.

## Addendum: GitHub CI on the merge

The merged `main` (45738869179) failed in `web:e2e`: the live-view latency test measured 2.8 s on GitHub's 2-CPU runner (5 browsers + dashboard + demo app). Rather than loosen the 2 s bound, the live view now does less work per update: it reads only each persona's last 40 steps and a step count instead of every step, and the screencast sends smaller, less frequent frames (480 px, every 4th frame, quality 40). The next run still measured 2.25 s, so the database read came out of the critical path: the job runner's event now carries the recorded step and the stream pushes it to the tile immediately (a `step` message), with the periodic full refresh kept for status and counts; frames are capped at ~1/s per persona. Re-pushed.

**Later, during Phase 6:** CI still measured 2.2–2.6 s. Four more changes, each on `phase-5` and re-merged:
- the step is pushed before the database write;
- the stream reads state once a second instead of on every step;
- the test judges only steps that ended after the stream connected (that turned out not to matter: there was no catch-up);
- the dashboard's offline stand-in pauses 750 ms per turn, still several times faster than a real model turn, which leaves the browser idle.

The new spread logging then showed the real cause. The median was 50 ms, but a few updates spiked to 1.6–2.6 s: the run page's 4-second server refresh replaced the live state with a database read that could be older than steps already pushed, so a tile briefly **stepped back** to an older step. Fixed by merging refreshes newest-step-wins. CI on `main` then went green (45886614822: slowest update 262 ms, none over 2 s). The 2 s bound never changed.

## Verdict

**Go.** All Phase 5 tickets are done or done (offline); live checks queued. Merge `phase-5` into `main` with `--no-ff`, push, cut `phase-6`.
