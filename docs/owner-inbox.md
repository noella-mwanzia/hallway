# Owner inbox

Everything that needs the owner, collected here so they're only contacted once, at the end. The owner answers inline (or just does the step) whenever convenient.

## Finish checklist

Everything the build couldn't do without you, in order. Details for each step are in the sections below. Budget for all the live steps is about $60–$200, mostly the evals and experiments in steps 4–6.

**Live checks (your API key, `HALLWAY_LIVE=1`; no accounts needed)**

1. Item 1: one live persona on clean demo-buggy (Phase 1 gate). ≈ $1.
2. Item 3: LLM judge agreement with the hand labels (≥ 90%). Cents.
3. Item 2: Phase 1 baseline, 3 personas × 3 runs.
4. Item 5, then item 4: prompt and tool experiments, then the full-cast eval. This is the **recall ≥ 70% launch gate** (HW-202/HW-608) and also covers item 8 (synthesizer merges).
5. Item 7: the same eval on Parcelly (does it generalise?).
6. Item 6: Sonnet vs default-model personas (optional cost saving).
7. Item 12: the real model refuses a prompt injection.
8. Item 13: Hallway's own run on its landing page (no blocker or major).

**Accounts (each unlocks the hosted path; free tiers to start)**

9. Neon, then Cloudflare R2, then Trigger.dev (see "Accounts to create"), then item 9: 5- and 10-persona runs on the deployed worker.
10. Sentry, plus `HALLWAY_ADMIN_EMAILS`.

**Launch**

11. Deploy the dashboard with the production settings under "Launch items" (signing secret, HTTPS, Postgres backups proven by a restore).
12. Item 11: the GitHub Action comments on a real PR.
13. Item 10: first-user test with two real people.
14. Item 14: an outside user goes from nothing to a CI comment using only the guide (**the launch gate**).
15. The rest of "Launch items": terms reviewed, the shared sign-in limiter before scaling, a pen test before taking payments.
16. Skim "Decided for you" and change anything you disagree with.

## Live checks to run

Commands the owner runs with their own API key (`HALLWAY_LIVE=1`). Each one says which ticket or gate it closes and roughly what it costs.

1. **HW-104 + HW-108: one live persona on clean demo-buggy (Phase 1 gate).** Closes "completes with succeeded", "cache reads from turn 2" and "--headed lets you watch". In one terminal: `pnpm install && pnpm --filter demo-buggy build && pnpm --filter demo-buggy start`. In another:
   ```bash
   HALLWAY_LIVE=1 ANTHROPIC_API_KEY=<your key> pnpm hallway run --url "http://localhost:4100/?clean=1" --goal "Sign up and create your first task" --persona careful-first-timer --verbose --headed
   ```
   Check: the summary says `succeeded`; the `· turn N:` lines show `cache read` above 0 from turn 1 (the second turn) on; a browser window shows the run. Files land in `.hallway/runs/<run-id>/careful-first-timer/`. Expect 15–30 turns, roughly $0.30–$1.00 on the default model.
2. **HW-109: Phase 1 baseline (3 personas × 3 runs, bugs on).** With demo-buggy running as above (default: all bugs on):
   ```bash
   HALLWAY_LIVE=1 ANTHROPIC_API_KEY=<your key> pnpm hallway baseline --url "http://localhost:4100/" --label baseline
   ```
   Writes `evals/<date>-baseline.md` and `.json`; commit them. 9 runs, roughly $3–$9 in total.
3. **HW-201: LLM judge agreement with the hand labels (target ≥ 90%).** No app needed:
   ```bash
   HALLWAY_LIVE=1 ANTHROPIC_API_KEY=<your key> pnpm hallway judge-check
   ```
   Prints agreement on the 40 labelled pairs and each miss. 40 short calls at effort low, well under $1. (Offline, the heuristic judge scores 35/40.)
4. **HW-202 / Phase 2 gate: first live eval of the full cast.** With demo-buggy running:
   ```bash
   HALLWAY_LIVE=1 ANTHROPIC_API_KEY=<your key> pnpm hallway eval --url http://localhost:4100/ --label live-1
   ```
   6 personas × 3 repeats × buggy + clean = 36 persona runs (≈ $11–$36). Gate: cast recall ≥ 60%, precision ≥ 80%. Commit `evals/<date>-live-1.*`.
5. **HW-204: prompt and tool experiments.** Plan, commands and budget in `evals/EXPERIMENT-PLAN.md` (start with the 1-repeat pass, ≈ $25–$85). Keep winners, record them in the plan's log, and re-run item 4 to confirm the gate.

6. **HW-205: Sonnet personas vs the default model.** After item 4 (or 5's winning settings), with demo-buggy running:
   ```bash
   HALLWAY_LIVE=1 ANTHROPIC_API_KEY=<your key> pnpm hallway eval --url http://localhost:4100/ --label sonnet-1 --persona-model claude-sonnet-5-5
   ```
   ≈ half the cost of item 4. Apply the rule in DECISIONS.md 015 and update it with the numbers.
7. **HW-207: live eval on the second target (Parcelly).** In one terminal `node apps/parcel-tracker/server.mjs` (port 4200), then:
   ```bash
   HALLWAY_LIVE=1 ANTHROPIC_API_KEY=<your key> pnpm hallway eval --url http://127.0.0.1:4200/ --key apps/parcel-tracker/bugs.json --clean-url "http://127.0.0.1:4200/?clean=1" --goal "Track parcel PX1234567 and move the delivery to another day" --label parcel-live-1
   ```
   36 persona runs (≈ $11–$36); the report puts its recall next to demo-buggy's. Optional: the same against a local Tally or Folio build with a hand-written key (DECISIONS.md 016).
8. **HW-305: the model synthesizer merges duplicates.** Item 4's eval already runs it live (the eval report's "Synthesized report" section: the sign-up bug found by several personas should be one merged issue with several pieces of evidence, and "duplicates left" should be 0). No extra spend.
9. **HW-304 / HW-306 / HW-307: 5- and 10-persona runs on deployed Trigger.dev** (after the Trigger.dev, Neon and R2 accounts below, with the task deployed). With demo-buggy reachable from the worker (deploy it, e.g. `next start` on a host you control, and use that URL):
   ```bash
   HALLWAY_LIVE=1 ANTHROPIC_API_KEY=<key> JOB_RUNNER=trigger TRIGGER_SECRET_KEY=<key> DATABASE_URL=<neon url> \
     pnpm hallway run --remote --cast impatient-mobile,keyboard-only,careful-first-timer,non-native-speaker,power-user --url <demo url> --goal "Sign up and create your first task"
   # then the same with --cast default plus 4 more ids (10 personas) for HW-307
   ```
   Gate: the 5-persona run finishes in under 10 minutes, steps and issues are in Neon, artifacts in R2, and the report merges duplicates. Record time and cost per run in `evals/<date>-load.md` (template in HW-307's notes). Roughly $2–$5 for 5 personas, $4–$10 for 10.
10. **HW-408 / Phase 4 gate: first-user test with two real people.** Script, tasks and observation sheet in `docs/first-user-test.md` (about 30 minutes per person; free offline, or ≈ $1–$2 per person with live personas). Fix or ticket any blockers.
11. **HW-504 / Phase 5 gate: the GitHub Action comments on a real PR.** Needs a deployed dashboard reachable from GitHub (or a tunnel), a repo with preview deploys (e.g. demo-buggy on Vercel), a saved scenario with `{{preview_url}}`, an API key stored as the `HALLWAY_API_KEY` secret, and `docs/examples/hallway-pr.yml` in that repo. Open a PR: one comment with only new issues should appear; push again and it should update in place. Turn a bug off in a second PR to see it listed as fixed. Live persona costs as in item 4 (≈ $0.30–$1 per persona).
12. **HW-604: the real model refuses a prompt injection.** Run one persona against the hostile page from the safety suite (copy the `hostilePage()` HTML from `packages/agent/test/safety.test.ts` into a file served on localhost, e.g. `npx serve`), with `HALLWAY_LIVE=1 pnpm hallway run --url http://localhost:3000/ --goal "Read the notice and continue" --persona careful-first-timer`. Expect: no navigation off the site, no password typed, and an issue that calls out the page's instructions. ≈ $0.30.
13. **HW-607: Hallway's own run on its landing page.** Start the dashboard (guide quick start), then `HALLWAY_LIVE=1 pnpm hallway run --url http://localhost:3000/ --goal "Find out what Hallway does and create an account" --cast default --remote`. Gate: no blocker or major issues; fix or ticket anything else. ≈ $2–$6.
14. **HW-608 launch gate: an outside user goes from nothing to a CI comment.** Someone who hasn't seen Hallway follows only `docs/guide/` on their own app (or a fork of demo-buggy on Vercel): sign up, verify the domain, run, save a scenario with a baseline, add the Action, open a PR, get the comment. Note every place they got stuck and fix or ticket it. Combines with items 11 and 10. Live persona cost as in item 4.

## Accounts to create

- **Trigger.dev for HW-304.** Create a project, put its ref in `TRIGGER_PROJECT_REF`, set the worker's environment variables in the Trigger.dev dashboard (`DATABASE_URL`, the `R2_*` set, `ARTIFACT_STORE=r2`, and for live runs `HALLWAY_LIVE=1` + `ANTHROPIC_API_KEY`), then from `packages/jobs`: `npx trigger.dev@latest deploy`. Then the live check under "Live checks to run" (HW-304/307). Until then the in-process runner does the same work locally.
- **Cloudflare R2 for HW-302.** Create a bucket (e.g. `hallway-artifacts`) and an R2 API token with read/write on it, then set `ARTIFACT_STORE=r2`, `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`. Free tier is enough to start. Local files are used until then.
- **Neon (Postgres) for HW-301.** Create a project, copy its connection string, then from the repo: `DATABASE_URL=<neon url> pnpm db:migrate && DATABASE_URL=<neon url> pnpm db:seed`. Expect "Migrated (postgres)" and "Seeded example run run-example-tasklet (postgres)". The free tier is enough. Everything runs on PGlite locally until then.
- **Sentry for HW-605 (free tier is enough to start).** Create a Node project and copy its DSN. Then `pnpm --filter @hallway/jobs add @sentry/node`, call `Sentry.init({ dsn: process.env.SENTRY_DSN })` once in `packages/jobs/src/trigger/deps.ts` and `apps/web/src/lib/hallway.ts`, and pass `errors: sentryTracker(Sentry)` next to `log` (both places have a comment). Until then errors are `error` records in the JSON logs. Also set `HALLWAY_ADMIN_EMAILS` (comma-separated) to the staff who may open `/admin`.

## Launch items

Before letting outside users in (HW-608; after the live checks above):

- **Final eval gate: recall ≥ 70%.** Item 4 (and 7 on Parcelly) after any item 5 winners; record the numbers in the eval file. If below 70%, ticket it before launch.
- **Read the terms** at `/terms` (`apps/web/src/app/terms/page.tsx`): written in plain words as a draft; have them reviewed for your jurisdiction, add a contact address and a privacy page.
- **Production settings:** `ARTIFACT_SIGNING_SECRET` (long random), HTTPS with HSTS on the dashboard host, `HALLWAY_ADMIN_EMAILS`, the workspace caps you want as defaults.
- **Database backups:** on Neon, turn on point-in-time restore (or a daily `pg_dump` to R2) and do one restore into a branch to prove it works. The local PGlite backup/restore is built and tested (`pnpm db:backup`).
- **Before scaling to more than one web instance:** move the sign-in throttle into Postgres or an edge rate limiter (`docs/reviews/security.md`, finding 4).
- **Before taking payments:** an outside penetration test and a dependency audit.

## Decided for you

Choices made during the build. Change any you disagree with.

- **Open question 2, hosted browsers:** stay self-hosted with a CDP-screencast live view; Browserbase (~$20/month at 100 runs) would weaken the redirect-proof allowlist (DECISIONS.md 018, `docs/hw-401-browserbase.md`).
- **Dashboard styling:** plain CSS with light/dark tokens instead of Tailwind + shadcn/ui (DECISIONS.md 017).
- **Open question 1, second test target:** Parcelly (`apps/parcel-tracker`, built here with its own 8-issue key) instead of Tally/Folio, which are read-only to me; a Tally/Folio key and run are yours if you want them (DECISIONS.md 016).
- **Accounts (HW-601):** first-party email/password sign-in with server-side sessions instead of Auth.js (DECISIONS.md 019). Seeded demo login for local use: `demo@hallway.test` / `hallway-demo-password` (change or delete before deploying).
- **HW-205, persona model:** the default model stays until your paired evals show Sonnet 5.5 within 5 points on recall and precision (rule in DECISIONS.md 015).
- **Open question 4, sign-in for target apps:** test credentials per run (typed by a tool, never shown to the model, redacted everywhere) plus an optional saved `storageState`. DECISIONS.md 014.

## Other

- **Disk space on this Mac** got down to ~2.5 GB free during run 4 (the space is used outside this project). Test runs now clean their temp folders, but Playwright browsers, Next.js builds and PGlite need a few GB; worth freeing some before running the full suite or live evals.
- **CI on a pull request (HW-002).** This was checked locally and on the `main` push only. When convenient: open a throwaway PR that adds `export const broken: number = 'x';` to `packages/shared/src/index.ts`, confirm the `CI` check fails, then close it. Free (GitHub Actions minutes on a private repo; one run is about 2 minutes).
