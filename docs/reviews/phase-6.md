# Phase 6 review: Hardening and launch

**Date:** 2026-10-28 · **Branch:** `phase-6`

## How it was checked

Fresh clone of `phase-6`: `pnpm install --frozen-lockfile`, then `pnpm turbo run build lint typecheck test` → **43/43**, then `pnpm turbo run e2e --concurrency=1` → **demo-buggy 20, web 25** (slowest live tile update 13 ms). Unit and integration test counts: shared 49, agent 96, eval 18, db 9, jobs 25, storage 4, cli 14, action 4, web 2, demo-buggy 11, parcel-tracker 7. The guide's quick start was followed in that clone: seed, `pnpm --filter web start`, the landing page served, the demo account signed in, and the example run listed.

## Gate

> An outside user can sign up, add an app with a verified domain, run a cast within a spending cap, and read the docs, with all the safety rules in PLAN.md checked by tests.

| Gate item | Verdict |
|---|---|
| Sign up | **Met.** First-party accounts with workspaces and invites (HW-601). Sign-in is throttled and redirects stay on the site (HW-608 security pass). |
| Add an app with a verified domain | **Met offline.** DNS TXT, file or meta tag verification. Hosted runs outside verified domains are refused, with a 403 from the API (HW-602). Real DNS lookups are injected in tests. |
| Run a cast within a spending cap | **Met.** Monthly cap at creation and again before start (API 402), and the per-run cap is split per persona in the jobs. There's also a usage page (HW-603). |
| Read the docs | **Met offline.** `docs/guide/` goes from nothing to a CI comment, and every label and response shape was checked against the code (HW-606). |
| All safety rules checked by tests | **Met.** The HW-604 suite maps every rule to its tests and adds a hostile prompt-injection page. A model that obeys everything still can't leave the site, pay, or leak the password. The suite found a real allowlist gap (a redirect to another port), now fixed. |
| …by an outside user | **Owner.** Needs a person and live personas (inbox live check 14). |

## Tickets

| Ticket | Status | Review |
|---|---|---|
| HW-601 Accounts and workspaces | done | First-party auth (decision 019): scrypt passwords and hashed sessions, every query scoped to a workspace. Isolation is proven at the db, API and web e2e levels. |
| HW-602 Domain verification | done | Three proof methods, subdomains covered. Local targets only from the CLI or an explicit local-dev flag. |
| HW-603 Spending caps + usage | done | Caps are enforced by the jobs, not the model. Messages say how much was spent and when runs resume. |
| HW-604 Safety test suite | done | Hostile page with every escape route at once. Fixed the port-redirect gap with a hop-by-hop guard, plus a backstop under throttling. Real-model refusal queued (inbox 12). |
| HW-605 Observability | done | JSON logs carry run and persona ids. Errors go through a tracker interface (log stand-in, Sentry adapter; account queued). The staff `/admin` view shows failed runs with their cause and last steps, plus cost outliers. |
| HW-606 Docs | done (offline) | Seven guide pages. Found and fixed a quick-start trap (seed and dashboard used different database folders). |
| HW-607 Landing page | done (offline) | Hero, recorded live grid (labelled as scripted), demo-buggy before/after, sign-up, terms. Keyboard and phone-width checks pass. Hallway's own live run is queued (inbox 13). |
| HW-608 Launch checklist | blocked (owner) | Security pass (3 fixes, `docs/reviews/security.md`), backup/restore built and tested, terms draft. The final eval (≥ 70% recall) and an outside user need the owner. |

## Also this phase: the live-view latency check on CI

The Phase 5 merge kept failing CI's "every tile updates within 2 s" check (2.2–3.0 s on GitHub's 2-CPU runner; under 100 ms here). After four partial fixes, logging the spread found the cause: a real UI bug. The run page's 4-second server refresh replaced the live state with a database read that could lag behind already-pushed steps, so a tile briefly jumped back to an older step. Refreshes now merge newest-step-wins. CI on `main` is green: run 45886614822, slowest 262 ms. The bound is unchanged. Details are in the Phase 5 review addendum.

Changes that stay:
- Steps are pushed before the database write.
- The stream reads state once a second.
- The test judges steps from after the stream connected.
- The offline stand-in pauses 750 ms per turn (a real model turn is seconds). This was a reasonable load fix but not the root cause; it also makes the offline demo watchable.

## Risks

- **Live quality is unproven until the owner's evals run.** Every live check is built and verified offline. The launch gate is recall ≥ 70%.
- **Single instance assumptions:** the sign-in throttle is in memory, and local PGlite is single-process. Hosted Postgres plus a shared limiter come before scaling out (launch items).
- **Sentry, Neon, R2 and Trigger.dev accounts** don't exist yet, so the hosted paths are exercised only against local stand-ins.

## Verdict

**Go.** Every Phase 6 ticket is done, done (offline) or blocked (owner): HW-608's last two items are the final live eval and an outside user. The gate is met offline, and its "outside user" part is queued (inbox 14). CI on `main` is green. Merge `phase-6` into `main` with `--no-ff` and push. This is the last phase, so the finish steps follow.
