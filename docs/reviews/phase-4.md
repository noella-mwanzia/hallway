# Phase 4 review: Dashboard

**Date:** 2026-09-21 · **Branch:** `phase-4` (cut from `main` after the Phase 3 merge)

## How it was checked

From a fresh clone of `phase-4`: `pnpm install --frozen-lockfile`, then `pnpm turbo run build lint typecheck test e2e` → **41/41 tasks successful** in 2 min 52 s. Unit/integration: shared 48, agent 93, eval 18, db 6, jobs 5, storage 3, cli 12, demo-buggy 11, parcel-tracker 7. Playwright: demo-buggy 20, **web 12** (seeded pages, report filters, two-click replay, new run vs CLI, live view latency, real-run video/trace, persona editor).

## Gate

> Someone who has never seen Hallway can start a run from the UI, watch it, and open an issue's replay without touching the CLI.

| Gate item | Verdict |
|---|---|
| Start a run from the UI | **Met (automated).** Form → server action → `run.orchestrate`; same outcomes and step counts as the CLI (`new-run.spec.ts`). |
| Watch it | **Met (automated).** Live tiles with screencast frames; every tile update under 2 s after its step on a 5-persona run (`live.spec.ts`). |
| Open an issue's replay | **Met (automated).** Two clicks from issue to the exact step; video seeks there; trace downloads (`pages.spec.ts`, `live.spec.ts`). |
| …by someone who has never seen Hallway | **Not met yet: owner (real people).** HW-408 is `blocked (owner)` with a ready-to-run kit (`docs/first-user-test.md`, inbox item 10). The "outside user" test is owner-only. |

## Tickets

| Ticket | Status | Review |
|---|---|---|
| HW-401 Live view decision | done | Public-docs comparison, cost for 100 runs/month, decision 018 (self-hosted; keeps the DNS-level allowlist). Spike behind the interface, never connected. |
| HW-402 App shell | done | Server components over `@hallway/db`; plain CSS tokens with light/dark (decision 017, a deliberate deviation from Tailwind/shadcn). |
| HW-403 New run | done | Same path as the CLI, proven by comparing a UI run with a CLI run. |
| HW-404 Live view | done | CDP screencast + SSE; latency measured in the browser, not assumed. In-process only for now (see risks). |
| HW-405 Report | done | Filters as GET params (shareable); evidence with quotes, screenshots and step links. |
| HW-406 Replay | done | Found and fixed missing HTTP Range support (video couldn't seek). |
| HW-407 Persona editor | done | Live schema checks; built-in ids protected; custom personas run like built-ins. |
| HW-408 First-user test | blocked (owner) | Needs people; kit prepared. |

## Risks

- **Live view across processes.** Frames live in the web server's memory, which works with the in-process job runner. On Trigger.dev workers they'd need a relay (database rows, Trigger.dev realtime, or a small pub/sub): to do with the deploy (HW-605 observability is the natural place).
- **PGlite is single-process.** The web server owns `.hallway/db`; the CLI's `--remote` needs its own folder (documented). Neon removes this.
- **No auth yet.** Anyone who can reach the dashboard can start runs: Phase 6 (HW-601/602) adds accounts and domain verification. Don't expose it before then.
- **CI time:** about 4–5 minutes, almost all in real build/test work (installs ≈ 30 s). Trimming would mean dropping tests, so it stays.

## Addendum: GitHub CI on the merge

The first CI run of the merged `main` (45731863335) failed in `web:e2e`: the live-view test's 5-persona run didn't reach `succeeded` within 180 s, because on the runner every test suite ran at once (unit tests took ~10× longer than locally). It also showed a real weakness: if the live stream dropped, the page's periodic refresh couldn't recover the tiles, because `LiveRun` ignored new server data after mounting. Fixed on `phase-4`: `LiveRun` adopts fresh server state; CI runs the e2e suites in their own step after the unit tests (no tests removed); the live test allows 400 s for the run to finish while keeping the 2 s latency assertion. Two more CI-only failures followed and were fixed the same way: the slow-3G test's 10× ratio (the busy runner made even the unthrottled load slow; now an absolute ≥ 2.5 s gap), and the live-view latency measuring from when a step *started* rather than when it was *recorded* (a step is written after its action finishes, up to several seconds later; the tile timestamp is now the recording time, and the < 2 s bound is unchanged). Even then the busy runner measured 3.1 s, so the live view now **pushes**: the job runner emits an in-process event when a step is recorded and the SSE stream wakes at once instead of polling every 400 ms; CI also runs the two browser e2e suites one at a time. Re-pushed.

## Verdict

**Go.** Every Phase 4 ticket is done except HW-408, which is `blocked (owner)` with its kit ready. The gate's mechanics are met and tested end to end; the newcomer part is queued for the owner. Merge `phase-4` into `main` with `--no-ff`, push `main`, then cut `phase-5`.
