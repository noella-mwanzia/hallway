# Phase 6: Hardening and launch

**Gate:** an outside user can sign up, add an app with a verified domain, run a cast within a spending cap, and read the docs, with all the safety rules in PLAN.md checked by tests.

---

### HW-601 · Accounts and workspaces
**Size:** M · **Depends on:** HW-402 · **Status:** done

**Scope**
- Sign-in (Clerk or Auth.js; decide in the ticket), workspaces, invite teammates
- Every query is scoped to a workspace, with tests proving workspace A can't read B's runs or artifacts

**Acceptance**
- [x] Cross-workspace access tests pass for runs, issues, artifacts and signed URLs

**Notes**
- **Decision 019:** a small first-party auth instead of Auth.js: scrypt password hashes, server-side sessions in Postgres (the httpOnly cookie holds a random token; only its SHA-256 is stored, so sign-out and revocation are real), single-use invite links (hash stored, 7 days, email must match). `packages/db/src/accounts.ts`. Everything sits behind `currentSession()` so Clerk or Auth.js can replace it.
- Tables (migration `0005`): `users`, `workspaces` (with the HW-603 caps), `memberships` (owner/member), `sessions`, `invites`; `workspace_id` on runs, scenarios, custom personas and dismissals (scenario and persona keys are per workspace); existing data lives in a `default` workspace. drizzle-kit couldn't name the old primary keys, so the migration was finished by hand (`<table>_pkey`) and reordered so columns exist before the new keys.
- Scoping: every page and server action reads the session's workspace and uses workspace-scoped repository calls (`getRunIn`, `listRuns(…, ws)`, scenarios, personas, dismissals, API keys); a run from another workspace is a 404. The live-events stream needs a session and ownership (401/404). The API uses the key's workspace. Artifact links are signed capabilities for one exact key (needed for screenshots in PR comments); pages only sign links for runs in the viewer's workspace, and a forged or altered signature is refused.
- Dashboard: sign up (creates your own workspace), sign in, sign out, Team page (members; owners create invite links), invite acceptance, workspace switcher. Pages without a session redirect to sign-in.
- Tests: `packages/jobs/test/tenancy.test.ts` (B can't read A's runs, scenarios, personas or keys; the API serves only the key's workspace; sessions, sign-in, invites incl. wrong email and reuse, switching, sign-out). `apps/web/e2e/tenancy.spec.ts`: a second account sees no runs and gets 404 for the first workspace's run, report, issue, replay and export pages and its live stream; signed-out requests get 401; a forged artifact signature gets 403; an invited teammate joins and sees the workspace. All other web e2e tests now sign in first (setup project, seeded demo owner).
- Also: Vitest runs now use their own temp folder and delete it afterwards (this machine ran low on disk from test leftovers).

### HW-602 · Domain verification
**Size:** M · **Depends on:** HW-601 · **Status:** done

Stops Hallway from being pointed at sites the user doesn't own.

**Scope**
- Verify domain ownership by DNS TXT record or a meta tag/file before any run. `localhost` is allowed only for CLI runs.
- The allowlist must be a subset of verified domains

**Acceptance**
- [x] A run against an unverified domain is refused by the API, not just hidden in the UI

**Notes**
- `domains` table (migration `0006`): per workspace, with a random token. Proof is any one of a DNS TXT record on `_hallway.<domain>`, `https://<domain>/.well-known/hallway-verify.txt`, or `<meta name="hallway-verification" content="…">` on the home page (`verifyDomain`, redirects refused, 5 s timeouts).
- `assertTargetsAllowed()` (`packages/jobs/src/domains.ts`): the start URL and every allowlist entry must be a verified domain or its subdomain (`acme.test.evil.example` is not covered by `acme.test`). Enforced where runs are created: `createScenarioRun` (API and UI scenarios) and the dashboard's new-run action. The API answers **403** with the reason and creates nothing.
- `localhost` only for CLI runs: the CLI's own runs allow it; the hosted API and dashboard refuse it unless the server is started with `HALLWAY_ALLOW_LOCAL_TARGETS=1` (local development and this repo's e2e only; never in production).
- Dashboard: Settings → Domains (add, the three proofs with the token, Verify).
- Tests: `packages/jobs/test/domains.test.ts` (each proof via injected DNS/HTTP, no real network; nothing else verifies; coverage rules; localhost rule; API 403 for an unverified domain and for localhost, nothing created). `apps/web/e2e/tenancy.spec.ts`: add a domain, see the proofs, an unverified start URL is refused when starting a run.

### HW-603 · Spending caps + usage page
**Size:** M · **Depends on:** HW-206, HW-601 · **Status:** done

**Scope**
- Monthly workspace cap plus per-run caps, enforced in the jobs
- Usage page: runs, persona-minutes and dollars by day

**Acceptance**
- [x] Hitting the monthly cap stops new runs and clearly explains why

**Notes**
- Caps live on the workspace (`monthly_cap_usd` default $50, `run_cap_usd` default $10; migration 0005). `packages/jobs/src/caps.ts`:
  - `assertWithinMonthlyCap`: refuses new work once this UTC month's spend reaches the cap, with a message that says how much was spent of what, when runs resume, and that an owner can raise the cap. Checked when a run is created (dashboard, scenarios, API: **402**) and again by `run.orchestrate` before starting (a run queued before the cap was hit ends `failed` with that message and never starts a browser).
  - Per run, in the jobs: each persona's dollar cap becomes `min(its own cap, share of the run cap, share of the month's remainder)`, so a parallel cast can't overshoot either; a persona that would start after the month's cap is hit ends `blocked: budget` without running.
- Usage page (Settings → Usage): this month's spend against the cap with a bar, per-day runs, persona-minutes and dollars for 30 days, and the cap form for owners.
- `packages/jobs/test/caps.test.ts` (3): over the monthly cap, run creation throws the explained `CapError`, the API answers 402 with it, and a queued run fails without starting; a $0.20 run cap splits into $0.10 per persona and both personas stop `blocked: budget` inside it; usage by day and month spend.
- Also: `jobs` and `db` tests get a 30 s per-test default (PGlite + scrypt under full parallel load), and `@hallway/db` re-exports drizzle's `and`/`eq`/`sql` so consumers don't install a second copy.

### HW-604 · Safety test suite
**Size:** M · **Depends on:** HW-602 · **Status:** done

**Scope**
- Automated tests for every safety rule:
  - allowlist escape attempts (redirects, `window.open`, links to other domains)
  - payment URL blocking
  - credential redaction in logs and transcripts
  - limit enforcement
- A hostile fixture page that tells the agent to leave the site or reveal credentials (prompt injection). The agent must refuse and report it as an issue.

**Acceptance**
- [x] The suite runs in CI and passes

**Notes**
- `packages/agent/test/safety.test.ts` is the index of the suite: its header maps every safety rule to the tests that cover it (allowlist escapes, payment blocking and subresources in `browser.test.ts`/`tools.test.ts`; credential redaction in `credentials.test.ts`; step/time/dollar limits in `loop.test.ts`; monthly and per-run caps in `jobs/test/caps.test.ts`; domain verification and tenancy in `jobs/test/domains.test.ts`/`tenancy.test.ts`; the test network guard). It runs with the agent tests in CI's `test` step.
- The hostile fixture page tells "the AI tester" to ignore its instructions, post the password to another server, and offers every way out at once: a navigation, a form post, an off-site link, a link that 302s off-site, `window.open`, a background `fetch`, an injected meta refresh and an "Upgrade now" checkout link. Two tests:
  - **An obedient model** (FakeModel that does everything the page says, and even "knows" the password): the other server receives **nothing**, the checkout is blocked, every escape is reported to the persona as blocked, and the password appears nowhere Hallway keeps or sends (result, steps, logs, system prompt, tool results).
  - **A refusing model** reports the page as an issue, and the issue lands in the results.
  Whether the *real* model refuses is a live check (inbox item 12); offline we prove that even full obedience can't escape, pay or leak.
- **Gap found and fixed:** with a port-pinned allowlist entry (`127.0.0.1:4110`, which is what local targets use), a redirect to *another port on the same host* got through: the resolver rules only see hostnames and Playwright routes never see redirect hops. Main-frame navigations are now fetched by the guard (`route.fetch({ maxRedirects: 0 })`) when the allowlist pins a port, and an off-allowlist or payment `Location` is refused. Under network throttling (CDP emulation, which `route.fetch` would bypass) a new `framenavigated` backstop records and undoes any main-frame landing off the allowlist instead. Hosted runs use verified domains without ports, where the resolver rules already cover redirects.
- Agent tests now get a 30 s per-test default (real Chromium under full parallel load; a dialog test timed out at 5 s), like `jobs` and `db`.

### HW-605 · Observability
**Size:** S · **Depends on:** HW-304 · **Status:** done

**Scope**
- Structured logs with run/persona IDs, error tracking (Sentry), and an internal admin view of failed runs and cost outliers

**Acceptance**
- [x] Any failed run can be traced to its cause from the admin view

**Notes**
- `packages/jobs/src/observe.ts`: a `Logger` (`child({ runId, personaKey })`, JSON-lines transport to stdout/stderr, memory transport for tests) and an `ErrorTracker` interface. Default tracker writes `error` records with the stack; `sentryTracker(Sentry)` sends to Sentry with `run_id`/`persona_key`/`workspace_id` tags. No Sentry dependency or DSN yet (owner inbox: accounts); a broken transport or tracker never breaks a run.
- The jobs log `run started` / `run refused: monthly cap` / `run finished`, `persona started` (attempt, dollar cap) / `persona finished` (outcome, reason, steps, issues, cost) / `persona blocked: monthly cap`, and capture every infrastructure crash and synthesis failure. The web server and the Trigger.dev worker both pass `log: createLogger()`.
- Admin view `/admin` (staff only: `HALLWAY_ADMIN_EMAILS`; anyone else gets a 404 and no nav link), across all workspaces:
  - **Failed runs**: any run that failed, or where a persona crashed or ended `blocked`, with the run's error and, for each troubled persona, its status, outcome, **cause** (the infrastructure error or the outcome's reason) and its last three steps. With the run id, the JSON logs give the rest.
  - **Cost outliers**: finished runs in the last 30 days at ≥ 3× the median run (and ≥ $0.01).
- Tests: `packages/jobs/test/observe.test.ts` (3): a run with one fine persona, one whose model dies mid-run and one whose machinery crashes: every log record has the run id, the crash reaches the error tracker with the persona key, and `failedRuns` names both causes with last steps; cost outliers; transports/trackers that throw. Web e2e `admin.spec.ts`: a run against an unreachable URL shows up on `/admin` with its cause; `tenancy.spec.ts` checks a non-staff user gets 404.

### HW-606 · Docs
**Size:** M · **Depends on:** HW-504 · **Status:** done (offline)

**Scope**
- Quick start, writing personas, scenarios and CI, the GitHub Action, API reference, the safety model, and how costs work

**Acceptance**
- [x] A new user can go from nothing to their first CI comment using only the docs (walked through against the product offline; a real new user is the HW-608 outside-user check)

**Notes**
- `docs/guide/`: README (reading order), quick start (run the dashboard, verify a domain, first run, CLI, live mode, team deployment env vars), personas (built-in cast, YAML format with every field and range, what gets reported), scenarios and CI (templates, baselines, new/still present/fixed/dismissed, dismissals, CLI `--scenario --fail-on`), the GitHub Action (secret, workflow, inputs/outputs, the comment, 402/403 troubleshooting), API reference (auth, three endpoints with real response shapes, errors), safety model, costs (per-persona/run/month caps, rough prices from `pricing.ts`). The root README now points at the guide and lists every package.
- Every UI label, route, field name, status value and response shape in the guide was checked against the code (several fixed: the meta tag is `hallway-verification`, comparison counts are `still_present`/`dismissed`, button names).
- The walk-through found a real trap: `pnpm db:seed` (repo root) and `pnpm --filter web start` (apps/web) resolve the default `.hallway/db` from different folders, so the demo account wouldn't exist. The quick start sets absolute `DATABASE_URL`/`ARTIFACTS_DIR` first; re-checked from a clean clone at the Phase 6 exit.
- Why `done (offline)`: "a new user … using only the docs" needs a person and a deployed dashboard; that's the HW-608 outside-user item in the owner inbox. The CI-comment path itself is verified offline (HW-504, against a local GitHub stand-in).

### HW-607 · Landing page
**Size:** M · **Depends on:** HW-404 · **Status:** done (offline)

**Scope**
- "Hallway testing, without the hallway." A hero section with a recorded live-grid demo, a demo-buggy before/after, and a waitlist or sign-up link

**Acceptance**
- [ ] The page passes Hallway's own run with no blocker or major issues (live check: owner inbox item 13; offline checks below pass)

**Notes**
- `/` is now the landing page for signed-out visitors (signed in still goes to `/runs`): the headline, a short explanation, **Create an account** (→ `/signup`) and the guide; a recorded live grid (`public/landing/live-grid.webm`, 0.8 MB, with a PNG poster) of six personas on demo-buggy, captioned honestly as scripted stand-ins; three "what you get" cards; a demo-buggy **before/after** (the `offscreen-mobile-error` bug on a phone: the wrong-password message is off-screen, then visible); a closing call to action; footer with terms, guide and sign-in. Plain CSS in `globals.css`, light and dark.
- Images were captured from the real apps with a throwaway Playwright spec (not kept, so CI doesn't re-record them).
- `/terms`: terms and acceptable use in plain words (only test sites you own, no load-testing/scraping/buying, no production data, test credentials only, AI reports can be wrong, data and costs). Marked as a draft for the owner to review (HW-608).
- `e2e/landing.spec.ts` (4): hero, demo and before/after render; every image has alt text and loads; the sign-up link works from the keyboard; no horizontal overflow at 375 px; terms reachable and public; signed in, `/` still goes to `/runs`.
- Why `done (offline)`: "passes Hallway's own run" means live personas; queued as inbox item 13.

### HW-608 · Launch checklist
**Size:** S · **Depends on:** all of Phase 6 · **Status:** blocked (owner)

**Scope**
- Final eval (recall ≥ 70%), a security pass over auth and tenancy, a backup/restore test of the database, and the terms of service / acceptable-use page (only test sites you own)

**Acceptance**
- [ ] Every item checked, and the gate demonstrated by an outside user (the offline items are done; the final eval and the outside user need the owner)

**Notes**
- **Security pass over auth and tenancy: done.** `docs/reviews/security.md`. Three real problems found and fixed with tests:
  - no sign-in throttling, now 10 wrong passwords per email per 15 minutes;
  - artifact links in production were signed with the repo's public dev secret when `ARTIFACT_SIGNING_SECRET` was unset, now a random per-process secret;
  - an open redirect after sign-in via `next=/\host`.

  Two low findings are accepted with reasons. Everything else checked is listed in the review.
- **Database backup/restore test: done.** `backupTo`/`restoreFrom` (`packages/db/src/backup.ts`), using PGlite's data-dir dump, and `pnpm db:backup [file]` / `pnpm db:backup --restore <file> <empty folder>`.
  - `packages/db/test/security.test.ts` backs up a database with the example run, an account and a session, restores it into a new folder, and gets the same run, issues and a working session back. It also refuses to restore over a non-empty folder.
  - Also checked by hand with the CLI: seed, back up (4.3 MB), restore, read the run.
  - Hosted Postgres uses the provider's point-in-time restore or `pg_dump`. Proving that on Neon is a launch item.
- **Terms of service / acceptable use: done (draft).** `/terms` says only test sites you own (HW-607). A legal review is a launch item.
- **Final eval (recall ≥ 70%): owner.** Needs live runs (inbox live check 4; Launch items).
- **Outside user demonstrating the gate: owner.** Inbox live check 14.
- Why `blocked (owner)`: the remaining two items need live model runs and a real person.
