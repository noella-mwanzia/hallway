# Phase 1 review: One persona from the command line

**Date:** 2026-08-21 · **Branch:** `phase-1` (cut from `main` after the Phase 0 merge)

## How it was checked

From a fresh clone of `phase-1` in a scratch folder: `pnpm install --frozen-lockfile`, then `pnpm turbo run build lint typecheck test e2e` → **30/30 tasks successful** in 67 s. Unit/integration tests: `@hallway/shared` 48, `@hallway/agent` 78, `@hallway/cli` 9. Playwright (demo-buggy): 20 passed. The gate command was run offline for all three personas against the built demo-buggy (in `packages/cli/test/run-command.test.ts`) and by hand from the terminal.

## Gate

> `pnpm hallway run --persona <p> --url <u> --goal <g>` completes against demo-buggy and writes `issues.json`, a step log, screenshots and a Playwright trace. It also respects the allowlist and all limits.

| Gate item | Verdict |
|---|---|
| The command completes against demo-buggy | **Met offline (live check queued).** Offline it runs the real loop, browser, tools and recorder with the explorer stand-in for the model; a scripted policy also completes the full clean flow with outcome `succeeded` (`agent/test/loop.test.ts`). Whether the real model completes it is the owner's live check 1. |
| Writes `issues.json`, a step log, screenshots, a trace | **Met.** Every file is written and schema-checked (`agent/test/run-to-dir.test.ts`, `cli/test/run-command.test.ts`); the trace opens in `playwright show-trace`. |
| Respects the allowlist | **Met.** Route guard plus DNS-level host-resolver rules (decision 013): off-site navigations, clicks, subresources, popups, redirects (including after an allowed hop) and payment URLs are blocked, recorded and leave the persona where it was. Tested in `agent/test/browser.test.ts` and through the CLI. |
| Respects all limits | **Met.** Steps, wall clock, dollars, task budget, refusal, max_tokens, a model that stops calling tools and model errors all end `blocked` with a reason (`agent/test/loop.test.ts`). |

## Tickets

| Ticket | Status | Review |
|---|---|---|
| HW-101 Browser session | done | Constraints really applied (checked from inside the page and in the trace). The guard was strengthened in HW-104 after a real escape (redirects) turned up; that's exactly what the end-to-end run is for. |
| HW-102 Snapshot | done | Built on Chrome's own accessibility tree, so names are the ones assistive tech gets; the unnamed delete button shows up as `- button [ref=eN]`. Placement flags (`[below fold]`, `[off-screen]`) let a phone persona notice what a person couldn't see. ≈230 tokens for the dashboard. |
| HW-103 Tools | done | Never throw; results say what changed. Two honesty fixes landed later: "nothing changed" after a client-side navigation (settle timing) and off-screen alerts being reported to the persona. |
| HW-104 Agent loop | done (offline) | Own loop over `ModelClient` (decision 012). The scripted end-to-end proof is strong for plumbing and caching order, and says nothing about model quality: that's Phase 2's job. |
| HW-105 Credentials | done | Password grep covers the result, logs, transcript and every request sent to the model. Decides open question 4 (decision 014). |
| HW-106 Step log + artifacts | done | Steps written as they happen (Phase 3's live view needs that); cost matches a hand calculation. |
| HW-107 Starter personas | done | A leak check stops persona text from naming planted bugs; it caught one hint. |
| HW-108 CLI | done (offline) | Offline by default with a clear banner; the live path refuses without a key. |
| HW-109 Baseline | done (offline) | Tooling only; the committed offline file says plainly it isn't a quality baseline. |

## Risks

- **No live signal yet.** Everything about persona *quality* (does the model notice the bugs, follow the frustration rule, report sensibly) is unmeasured until the owner runs live check 1 and 2. Phase 2 builds the scoring so those runs produce numbers, but its gate numbers are owner-only as well.
- **Snapshot names come from Chrome's AX tree.** That's the right source, but it ties the snapshot to Chromium. Firefox/WebKit personas would need another path.
- **Settle heuristic.** Actions wait for a quiet DOM and network (cap 4 s). Apps with constant polling or animation will always hit the cap: slower runs, still correct.
- **Host-resolver allowlist** relies on a Chromium flag. A hosted browser (HW-401) needs an equivalent network control.
- **CI time** will grow with the browser tests. Watched on this push.

## Addendum: GitHub CI on the merge

The first CI run of the merged `main` (45716820063) failed: ESLint globbed `packages/db/tsup.config.bundled_*.mjs`, a temporary file tsup writes and deletes while building, and the parallel build removed it mid-lint (ENOENT). Not reproducible on demand locally (timing). Fixed by ignoring `**/*.bundled_*.mjs` in the shared ESLint config and in `.gitignore`; re-pushed.

## Verdict

**Go.** Every Phase 1 ticket is done or done (offline) with its live check queued in `docs/owner-inbox.md`; the gate is met offline. Merge `phase-1` into `main` with `--no-ff`, push `main`, then cut `phase-2`.
