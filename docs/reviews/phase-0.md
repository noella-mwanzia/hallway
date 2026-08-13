# Phase 0 review: Foundations

**Date:** 2026-08-11 · **Branch:** `phase-0` (cut from `main` at `4a5837a`)

## How it was checked

From a fresh clone of `phase-0` in a scratch folder: `pnpm install --frozen-lockfile`, then CI's exact command `pnpm turbo run build lint typecheck test e2e` → **30/30 tasks successful** in 55 s. Unit tests: `@hallway/shared` 35, `@hallway/agent` 28, `demo-buggy` 11. Playwright: 20 passed (10 bug reproductions, 9 clean-mode checks, 1 coverage check).

## Gate

| Gate item | Verdict |
|---|---|
| `pnpm build lint test` passes in CI | **Met locally with CI's exact command; confirmed on GitHub on the `main` push below.** The workflow has never run on GitHub before this push, so the run is checked right after it, and anything red is fixed before Phase 1 work starts. |
| demo-buggy runs locally | **Met.** `pnpm --filter demo-buggy dev` serves the full flow on `localhost:4100`; a fresh clone gets there in 11 s. |
| Its bug answer key is committed | **Met.** `apps/demo-buggy/bugs.json` (validated by `AnswerKey`) + generated `BUGS.md`; each bug reproduced by `e2e/bugs.spec.ts`. |

## Tickets

| Ticket | Status | Review |
|---|---|---|
| HW-001 Monorepo scaffold | done | Solid. The `source` export condition means tests and `tsc` read TypeScript source, and only runtime uses `dist`; no stale-build class of bugs. `exactOptionalPropertyTypes` is off on purpose (Zod output types fight it). |
| HW-002 CI | done (offline) | One lean job: pnpm and Turborepo caches, Playwright browser cache, no schedule, no matrix, no secrets, `HALLWAY_LIVE=0`. PR behaviour proven locally (a type error fails it); a real throwaway PR is in the owner inbox. |
| HW-003 Shared schemas | done | Strict objects everywhere (typos fail loudly), `blockedBy` tied to `blocked`, `Bug`/`AnswerKey` included early. Every schema has a valid and an invalid fixture. Watch: `Step.tool` is a closed enum, so new tools must be added there. |
| HW-007 No-spend guards | done | The most important ticket of the phase, and it held up to testing: the socket guard first let an HTTPS request through (it mistook the URL path for a unix socket); the raw-socket test caught it and it's fixed. The guard fails a test even when the test swallows the error (proved with a child Vitest run). `LiveModel` is unreachable without `HALLWAY_LIVE=1` + key, and ESLint confines the SDK import to one file. |
| HW-004 demo-buggy | done | Small but complete Tasklet flow with per-bug switches by URL, cookie or env. Clean mode is walked by Playwright on desktop, at 375px, keyboard-only and on slow 3G. One unplanted bug found and fixed (stale header after sign-up). |
| HW-005 Bugs + answer key | done | Ten bugs across six categories, each reproduced in isolation (`only:<id>`) by following its repro steps. Expected personas use the Phase 2 cast so HW-203 can check coverage. The off-screen error was made genuinely off-screen after the first version proved zoomable on mobile. |
| HW-006 Dev ergonomics | done | `.env.example` explains Rule 1; CONTRIBUTING covers setup, commands and the ticket workflow; the pre-commit hook runs Prettier. |

## Risks

- **First real CI run is the push itself.** Mitigated: the exact command passes from a clean clone; if GitHub differs (e.g. Playwright system deps), it is fixed immediately on `phase-1` and pushed with the Phase 1 exit (or sooner if CI on `main` is red, since a red `main` is worse than an early push).
- **Snapshot quality (HW-102) depends on Playwright's `ariaSnapshot`,** available in 1.49 (the pinned version, matching the cached browsers). Upgrading Playwright later means re-checking the snapshot tests.
- **FakeModel cache simulation is a proxy.** It proves the loop is add-only and that cache numbers are logged; real cache hit rates are a live check (HW-104).
- **The planted bugs are known to the builder.** Personas and prompts will be written by the same agent that planted the bugs; the eval must not leak bug descriptions into prompts. Phase 2 review checks this explicitly.

## Addendum: first GitHub run

The first CI run on `main` (run 45709137915) **failed**: `demo-buggy`'s typecheck ran `next typegen` while `next build` was running in parallel and cleaning `.next`, so `tsc` couldn't find `.next/types/routes.d.ts` (TS6053). It had passed locally by timing luck. Fixed on `phase-0`: `demo-buggy#typecheck` now depends on its own `build` in `turbo.json`, and the script is plain `tsc`. Checked with three forced (`--force`, `.next` deleted) runs from a clean clone, all 29/29. The second run (45709821508) got past that and failed on `test/lint-rule.test.ts`: its first `ESLint.lintText` loads the config and plugins, which took over 6 s on the cold runner (the default test timeout is 5 s). Fixed with a warm-up `beforeAll` that has a 60 s timeout. The third run, **45710125671, passed in 2 min 40 s** (under HW-002's 3-minute target), which closes the gate item.

## Verdict

**Go.** Every Phase 0 ticket is done (HW-002 done offline), the gate is met with the CI run confirmed on push. Merge `phase-0` into `main` with `--no-ff`, push `main`, then cut `phase-1`.
