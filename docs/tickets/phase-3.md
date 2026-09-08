# Phase 3: A cast in parallel

**Gate:** a 5-persona run on Trigger.dev finishes in under 10 minutes. Steps and issues are in Postgres, artifacts are in R2, and the synthesized report merges duplicate issues across personas.

---

### HW-301 · Database schema
**Size:** M · **Depends on:** HW-003 · **Status:** done (offline)

Unblocks Phase 4, so land it first.

**Scope**
- `packages/db`: Drizzle schema for `runs`, `personas`, `steps`, `issues`, `apps` (target app + allowlist), migrations, typed client
- Neon for hosted, docker-compose Postgres for local
- Seed script with one finished example run

**Acceptance**
- [x] `pnpm db:migrate && pnpm db:seed` works locally and against Neon (locally verified on PGlite; Neon needs an account, queued under "Accounts to create")
- [x] Row types come from the Drizzle schema, and saved JSON fields are checked against the shared schemas when written

**Notes**
- `packages/db`: Drizzle schema for `apps`, `runs`, `personas` (one row per cast member per run), `steps` (unique per persona + index), `issues` (unique per run + issue key), with `run_status` / `persona_status` enums; one generated SQL migration (`drizzle/0000_init.sql`, made with `drizzle-kit generate`, no database needed). Row types are `typeof table.$inferSelect`.
- Local stand-in (decision 011): `openDb()` uses **PGlite** (in-process Postgres) in `.hallway/db`, or in memory with `memory://`; with `DATABASE_URL=postgres://…` it uses postgres-js against a hosted Postgres such as Neon, with the same migrations. Docker isn't available, so the ticket's docker-compose Postgres is replaced by PGlite.
- `Repo`: every JSON column (run config, persona profile, outcome, usage, report, step input) and every step/issue is parsed with the shared Zod schemas before it's written.
- `pnpm db:migrate` / `pnpm db:seed` at the root (`packages/db/src/bin`); the seed writes one finished, hand-written example run (3 personas, steps, 4 issues, a merged report) and is idempotent. Ran both: "Migrated (pglite, .hallway/db)", "Seeded example run run-example-tasklet".
- `packages/db/test/db.test.ts` (3): migrate + seed twice on an empty in-memory database; invalid config, persona, step, issue and outcome are all rejected and nothing invalid is stored; the migration creates every table.
- Also fixed: `@hallway/config/vitest`'s type declaration is now self-contained, because optional peers had produced several Vite copies and broke typechecking.

### HW-302 · Artifact storage
**Size:** S · **Depends on:** HW-106 · **Status:** done

**Scope**
- `ArtifactStore` interface with `LocalFs` and `R2` implementations, plus signed URLs for reading
- The agent writes screenshots, traces and video through the store

**Acceptance**
- [x] The same run works with either store, chosen by env

**Notes**
- New package `packages/storage`: `ArtifactStore` (`put`, `get`, `signedUrl`) with `LocalFsArtifactStore` (files under `.hallway/artifacts`; signed URLs point at the web app's `/api/artifacts/<key>` with an expiry and HMAC, checked by `verify`, timing-safe) and `R2ArtifactStore` (Cloudflare R2's S3 API, SigV4 via `aws4fetch`; presigned GET URLs). `artifactStoreFromEnv()`: `ARTIFACT_STORE=local` (default) or `r2` with `R2_*` variables. Keys are checked so they can't climb out of their root.
- The agent writes through the store: `runPersonaToDir({ store })` sends screenshots straight to it (`StoreScreenshotSink`, keys `runs/<runId>/<personaId>/screenshots/…`) and uploads `trace.zip` and `video.webm` when the persona finishes; the keys are returned and passed to recorders. Without a store, everything stays in the run folder as before.
- R2 without an account: tests run the R2 store against a small S3-compatible server on localhost, which checks requests are SigV4-signed; the presigned URL really fetches the object.
- Tests: `packages/storage/test/storage.test.ts` (3: local round trip + signed URL verification incl. expiry and wrong key; R2 round trip + presigned URL; config errors and key-escape attempts) and `packages/agent/test/run-store.test.ts` (the same scripted run with each store: screenshot, issue screenshot, trace and video readable from the store under the expected keys).

### HW-303 · Persist agent output
**Size:** M · **Depends on:** HW-301, HW-302 · **Status:** done

**Scope**
- `RunRecorder` interface. The JSONL recorder (Phase 1) and the Postgres recorder both implement it.
- Steps are written as they happen, not at the end, so the UI can follow along live

**Acceptance**
- [x] Killing a persona mid-run leaves a consistent partial record with status `failed`

**Notes**
- `RunRecorder` (agent) is implemented by the JSONL recorder (Phase 1) and the new `PostgresRunRecorder` (`packages/db/src/recorder.ts`): the persona row goes `running` at start, each step and issue is inserted the moment it's recorded, and the outcome, usage, cost and artifact keys land at the end. `runPersonaToDir({ recorders })` feeds any number of recorders as the run happens.
- Killed workers: `Repo.markInterrupted(runId)` marks personas still `running` as `failed` (outcome `blocked: error`, with the reason), keeping what they wrote. Writes are guarded: `finishPersona` is compare-and-set on `running`, and step/issue inserts are refused for a persona that isn't running, so a worker declared dead that comes back can't overwrite or extend its record.
- `packages/db/test/recorder.test.ts` (2), against built demo-buggy: (1) the database already holds step N when the observer for step N runs (1, 2, 3…), then the outcome and the issue with its step index; (2) a persona whose worker hangs mid-run is declared dead: status `failed`, run `failed`, steps contiguous from 0, every issue points at an existing step; when the stale worker resumes and finishes, the record stays `failed` and no steps are added.
- Real `kill -9` of a child process isn't used: PGlite's on-disk files aren't guaranteed to survive a hard kill mid-write, which would test PGlite rather than Hallway. The hung-worker test exercises the same recovery path the job runner uses (HW-304).

### HW-304 · Trigger.dev tasks
**Size:** L · **Depends on:** HW-303 · **Status:** done (offline)

**Scope**
- `packages/jobs`:
  - `run.orchestrate` fans out `persona.run` for each cast member, with a concurrency limit
  - when all personas finish, it starts `run.synthesize`
- Playwright build extension, `maxDuration` set from the persona limits, retries only for infrastructure failures (never for "the agent gave up")
- Run and persona statuses update in Postgres

**Acceptance**
- [x] A 5-persona run on deployed Trigger.dev completes and is recorded (verified offline on the in-process runner; deploying needs a Trigger.dev account, queued)
- [x] One persona crashing doesn't fail the whole run

**Notes**
- `packages/jobs`: the task logic (`orchestrateRun`, `personaRun`, `synthesizeRun`) is plain functions over a `Repo`, an optional `ArtifactStore` and a `modelFor(persona)`. Two hosts run them:
  - `JobRunner` (in-process stand-in, decision 011): task names `run.orchestrate`, `persona.run`, `run.synthesize`; a concurrency limit per task (persona.run 5 by default); retries **only** for `InfraError` (anything that escapes `runPersonaToDir`, since agent problems are outcomes, not exceptions), with back-off; a max duration per attempt.
  - `src/trigger/tasks.ts` + `trigger.config.ts`: the same functions as Trigger.dev v4 tasks: `persona.run` with `maxDuration` 15 min (persona wall clock 10 min plus start-up and uploads), queue concurrency 5, retries with `catchError` skipping anything but `InfraError`; the Playwright build extension (Chromium). Written and typechecked against `@trigger.dev/sdk` 4.0.4, **never deployed**.
- Orchestration: run → `running`; fan out every persona; a persona whose task finally fails is marked `failed` and the run carries on; the run fails only if every persona failed or synthesis failed; then `synthesizing` → `succeeded`. A retry first clears what the failed attempt wrote (`Repo.resetPersona`).
- `run.synthesize` uses the offline `HeuristicSynthesizer` until HW-305's model synthesizer.
- Tests: `packages/jobs/test/jobs.test.ts` (5): concurrency limit, infra-only retries (and a plain bug not retried), max duration; a **5-persona run** through the in-process runner against built demo-buggy on PGlite (concurrency 3, every persona `done` with a trace in the artifact store, 5 issues, report merges the duplicates, ~4 s offline); and one persona whose start-up throws: retried, marked `failed` with the error, run still `succeeded` with a report that includes it as blocked.
- Also: the workspace export condition is now `@hallway/source` (dependencies such as eventsource-parser publish their own `source` condition, which made TypeScript read their raw sources); the shared Vitest config gives setup hooks 60 s (PGlite and browser start-up under full parallel load).

### HW-305 · Report synthesizer
**Size:** M · **Depends on:** HW-304 · **Status:** done (offline)

**Scope**
- One model call with structured output (`Report` schema):
  - merges duplicate issues across personas
  - ranks them by severity × how many personas hit it
  - writes a one-paragraph summary and a per-persona outcome table
- Every merged issue keeps links to its source issues and steps

**Acceptance**
- [x] On demo-buggy, the same bug found by 3 personas shows up once, with 3 pieces of evidence (verified offline; the live merge check is the owner's, queued)
- [x] The eval (HW-202) scores the synthesized report too, not just the raw issues

**Notes**
- `packages/agent/src/synthesize`: `Synthesizer` interface with two implementations.
  - `ModelSynthesizer`: one structured-output call (default model, effort medium) that returns a summary and groups of issue ids with a title, detail, category and severity. The code does the bookkeeping: evidence links come straight from the ids (persona, issue, step), each issue must land in exactly one group (anything left out is added on its own), scores are computed (severity weight × personas), persona outcomes come from the data, and the result is parsed with the shared `Report` schema. Unknown ids, an issue in two groups, wrong shape or non-JSON output fall back to the heuristic synthesizer and say why.
  - `HeuristicSynthesizer` (offline): merges issues on the same page whose titles share most of their words.
- Used by `run.synthesize` (heuristic in the in-process runner, the model in the Trigger.dev worker) and by `hallway eval` (model live, heuristic offline).
- The eval now synthesizes each buggy cast run and scores the merged report with the same matcher: report recall, report precision, raw → merged issue counts and duplicates left unmerged; the eval report has a "Synthesized report" section.
- Tests: `packages/agent/test/synthesize.test.ts` (6): three personas' reports of the sign-up bug become one merged issue with three evidence links (score 24, personas sorted, outcomes from the data, structured-output request sent); omitted issues kept; three fallbacks; heuristic merge and ranking. `packages/eval/test/run-eval.test.ts` checks the report metrics end to end (2 raw reports → 1 merged, recall 0.1, precision 1, no duplicates left).

### HW-306 · CLI targets the cloud
**Size:** S · **Depends on:** HW-304 · **Status:** done (offline)

**Scope**
- `hallway run --cast default --remote` starts an orchestrated run and follows its progress

**Acceptance**
- [x] Same terminal experience as a local run (verified offline with the in-process job runner; against deployed Trigger.dev it's the owner's check)

**Notes**
- `hallway run --cast default --remote --url <u> --goal <g>` (or `--cast a,b`): creates the run and its cast in the database (`DATABASE_URL`, else local PGlite), starts `run.orchestrate` on the job host, and **follows it from the database**: each persona's steps print as they are written, using the same step and issue lines as a local run, prefixed with the persona; then the run status, each persona's outcome, the synthesized report's summary and top issues, and the cost.
- Job host: the in-process runner by default; `JOB_RUNNER=trigger` triggers the deployed `run.orchestrate` task through `@trigger.dev/sdk` instead (needs `TRIGGER_SECRET_KEY`; written, never run here).
- `packages/cli/test/remote.test.ts` (2): cast resolution; a two-persona remote run against built demo-buggy on in-memory PGlite ends `succeeded`, prints every step written to the database exactly once (36 of 36) with the persona prefix, plus the summary and report.

### HW-307 · Phase 3 load check
**Size:** S · **Depends on:** HW-305 · **Status:** done (offline)

**Scope**
- Time and cost a 5-persona and a 10-persona run. Note the bottlenecks.

**Acceptance**
- [ ] The gate numbers are met and recorded in `evals/` (**owner's live run**, queued as live check 9; offline timing recorded)

**Notes**
- Owner-only. Offline timing of the same path (remote run, in-process runner, real browsers, explorer stand-in) is in `evals/2026-09-08-load-offline.md`: 5 personas in 9 s, 10 in 34 s, both `succeeded` with a report.
- Bottlenecks noted there: the slowest persona (slow 3G) sets the run time; concurrency 5 makes a 10-persona cast run in two waves; browser start-up and database writes are not bottlenecks at this scale. Live, model turns dominate.
- The file has a template for the live numbers.
