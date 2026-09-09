# Phase 3 review: A cast in parallel

**Date:** 2026-09-09 · **Branch:** `phase-3` (cut from `main` after the Phase 2 merge)

## How it was checked

From a fresh clone of `phase-3`: `pnpm install --frozen-lockfile`, then `pnpm turbo run build lint typecheck test e2e` → **40/40 tasks successful** in 108 s. Tests: shared 48, agent 92, eval 18, db 5, jobs 5, storage 3, cli 12, demo-buggy 11, parcel-tracker 7; Playwright 20. By hand: `pnpm db:migrate && pnpm db:seed`, and 5- and 10-persona `hallway run --remote` runs (offline timing in `evals/2026-09-08-load-offline.md`).

## Gate

> A 5-persona run on Trigger.dev finishes in under 10 minutes. Steps and issues are in Postgres, artifacts are in R2, and the synthesized report merges duplicate issues across personas.

| Gate item | Verdict |
|---|---|
| 5-persona run on Trigger.dev in under 10 minutes | **Met offline (live check queued).** The same task code on the in-process runner: 5 personas in 9 s offline (`jobs.test.ts`, the remote CLI run). Deployed Trigger.dev needs an account and live model runs: inbox live check 9 plus the Trigger.dev account. |
| Steps and issues in Postgres | **Met on the stand-in.** PGlite with the same Drizzle schema and migrations Neon would use; steps are written as they happen; a killed persona leaves a consistent `failed` record. Neon needs an account (inbox). |
| Artifacts in R2 | **Met on the stand-in.** The R2 store is exercised against a local S3-compatible server (SigV4-signed, presigned reads), and the same run works with either store. The real bucket needs an account (inbox). |
| Report merges duplicates across personas | **Met offline (live check queued).** The model synthesizer merges three personas' reports of one bug into one issue with three evidence links (FakeModel), with the bookkeeping enforced in code; the heuristic synthesizer does it offline; the eval scores the merged report. Live merge quality: inbox 4/8. |

## Tickets

| Ticket | Status | Review |
|---|---|---|
| HW-301 Database schema | done (offline) | Drizzle + one migration; PGlite replaces docker-compose (Docker unavailable) and stands in for Neon; JSON validated on write. |
| HW-302 Artifact storage | done | Local and R2 stores behind one interface; HMAC-signed local URLs ready for the dashboard; keys can't escape their root. |
| HW-303 Persist agent output | done | Live writes, compare-and-set finish, and no writes from a worker declared dead. Tested with a hung worker, not `kill -9` (PGlite durability on hard kill would be the thing under test). |
| HW-304 Jobs | done (offline) | Task logic shared by the in-process runner and the Trigger.dev v4 task files (typechecked, never deployed). Retries only for infrastructure failures; one crashing persona doesn't fail the run. |
| HW-305 Synthesizer | done (offline) | The model only decides grouping and wording; evidence, scores and outcomes come from data, with a heuristic fallback. Scored by the eval. |
| HW-306 CLI remote | done (offline) | Follows the run from the database with the local-run output; Trigger.dev path written for the owner. |
| HW-307 Load check | done (offline) | Offline timings and bottlenecks recorded; live numbers are the owner's. |

Also in this phase: the Phase 2 CI failure (redirect-restore event ordering on the slower runner) was fixed and confirmed green; the workspace export condition became `@hallway/source` (a dependency's own `source` condition was being picked up); the shared Vitest config got a 60 s hook timeout for PGlite and browser start-up.

## Risks

- **Nothing hosted has run.** Neon, R2 and Trigger.dev are covered by stand-ins and by code that typechecks against the real SDKs. Expect small integration fixes on first deploy (environment variables, Playwright on the worker image, network access from the worker to the app under test).
- **Network guard on hosted browsers**: the DNS-level allowlist (decision 013) is a Chromium launch flag; it carries over to Trigger.dev's Playwright extension (we launch the browser ourselves), but it must be rechecked there.
- **Per-run cost cap in jobs**: personas run in parallel on the job host, so the eval's sequential per-run cap (HW-206) isn't enforced there yet. HW-603 (monthly and per-run caps in the jobs) covers it; until then each persona's own cap applies.
- **CI time** keeps growing (3 min 30 s at the last push, more tests since). Watched on this push.

## Verdict

**Go.** Every Phase 3 ticket is done or done (offline); live checks and accounts are queued in `docs/owner-inbox.md`. Merge `phase-3` into `main` with `--no-ff`, push `main`, then cut `phase-4`.
