# Phase 0: Foundations

**Gate:** `pnpm build lint test` passes in CI, demo-buggy runs locally, and its bug answer key is committed.

---

### HW-001 · Monorepo scaffold
**Size:** M · **Depends on:** — · **Status:** done

Everything else lands in this structure.

**Scope**
- pnpm workspaces + Turborepo with `build`, `dev`, `lint`, `test`, `typecheck` pipelines
- Empty packages from the target layout in PLAN.md, each with a `package.json` and `src/index.ts`
- `packages/config`: shared `tsconfig` (strict, `noUncheckedIndexedAccess`), ESLint flat config, Prettier
- Node version pinned via `.nvmrc` and `engines`

**Acceptance**
- [x] `pnpm install && pnpm build lint typecheck test` passes from a clean clone
- [x] Packages import each other by workspace name (`@hallway/shared`)

**Notes**
- pnpm 9.12.3 workspaces + Turborepo 2.11 with `build`, `dev`, `lint`, `typecheck`, `test`. Node pinned to 22 (`.nvmrc`, `engines >=22`).
- `packages/config`: strict `tsconfig.base.json` (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`), ESLint 9 flat config (typescript-eslint), Prettier, and a shared Vitest helper.
- Packages export a `source` condition pointing at `src/index.ts` (used by tsc and Vitest) and `dist/index.js` (built by tsup) for runtime, so tests never read a stale build.
- Checked: committed tree cloned to a scratch folder, `pnpm install --frozen-lockfile && pnpm build lint typecheck test` → `Tasks: 29 successful, 29 total`. `@hallway/agent` has a test that imports `@hallway/shared` by name.

### HW-002 · CI
**Size:** S · **Depends on:** HW-001 · **Status:** done (offline)

**Scope**
- GitHub Actions workflow: install with cache, then `build lint typecheck test` on every push and pull request
- Turborepo caching in CI

**Acceptance**
- [x] A pull request with a type error fails CI (verified offline; PR check queued in the owner inbox)
- [x] A clean pull request passes in under 3 minutes (verified offline; PR check queued in the owner inbox)

**Notes**
- `.github/workflows/ci.yml`: one job on push to `main` and on pull requests, pnpm store cache via `setup-node`, Turborepo local cache in `.turbo/cache` restored with `actions/cache`, then `turbo run build lint typecheck test`. No schedules, no matrix, no secrets, `HALLWAY_LIVE=0`.
- The PR behaviour was checked by running CI's exact command locally: with `export const broken: number = 'not a number'` added to `packages/shared`, it fails with `TS2322` and `Failed: @hallway/shared#typecheck`; clean, with `--force` (no cache), it passes in 6.0 s wall time. The push of `main` at the phase exit shows the real workflow run.

### HW-003 · Shared schemas
**Size:** M · **Depends on:** HW-001 · **Status:** done

One source of truth for the core shapes. The agent, database and UI all build on these.

**Scope**
- `packages/shared`: Zod schemas plus inferred types for `Persona`, `PersonaConstraints` (viewport, network, locale, inputMode), `RunConfig` (url, goal, allowlist, limits), `Step`, `Issue` (severity `blocker|major|minor|nit`, category `functional|usability|accessibility|visual|copy|performance`), `PersonaOutcome`, `Report`
- Unit tests for parsing valid and invalid examples

**Acceptance**
- [x] Every schema has a valid and an invalid fixture under test
- [x] Types are exported and used by at least one other package (stubs are fine)

**Notes**
- `packages/shared/src/schemas.ts` (Zod 4): `Persona`, `PersonaConstraints`, `FrustrationRule`, `RunConfig`, `RunLimits`, `Credential`, `Step`, `ToolName`, `Issue`, `Severity`, `IssueCategory`, `PersonaOutcome` (with `blockedBy` required exactly when `blocked`), `Usage`, `Evidence`, `MergedIssue`, `PersonaOutcomeRow`, `Report`, plus `Bug` / `AnswerKey` for HW-005. Objects are strict, so a typo in a persona file fails loudly.
- `test/schemas.test.ts`: one valid and one invalid fixture for each of the 16 schemas, plus default-filling and unknown-key checks. `vitest run` → 35 passed.
- `@hallway/agent` uses `Persona` and `RunConfig` in `PersonaRunRequest` and its test.

### HW-004 · demo-buggy app
**Size:** L · **Depends on:** HW-001 · **Status:** done

Our test bench. Without it, we can't tell whether a change made Hallway better.

**Scope**
- `apps/demo-buggy`: a tiny Next.js app called "Tasklet", with landing → sign up → onboarding → dashboard → create a task → settings
- In-memory or SQLite storage, a seed user, and no external services
- Bugs can be turned off: a `?clean=1` flag or `BUGS=off` env var serves a bug-free version. It's used to measure false positives.

**Acceptance**
- [x] `pnpm --filter demo-buggy dev` serves the full flow on `localhost:4100`
- [x] The clean mode really is clean when walked by hand

**Notes**
- `apps/demo-buggy`: Next.js 15 App Router app "Tasklet": landing → sign up → onboarding → dashboard (task list, create-task modal, delete) → settings, plus log in / log out. In-memory store (on `globalThis`, per process), seed user `demo@tasklet.test` / `tasklet-demo-1`, no external services. Next.js telemetry is disabled in every script.
- Bug switches (`src/lib/bugs.ts`): `?clean=1` or `?bugs=<spec>` on any URL sets a cookie and reloads without the param; `BUGS=<spec>` env sets the default. Spec: `on` | `off` | `-a,-b` | `only:a,b`. The ten planted bugs are built into the components behind `useBug(id)` (answer key and repro tests in HW-005).
- "Walked by hand" is automated so it stays true: `e2e/clean.spec.ts` (Playwright 1.49, run by `pnpm e2e`, in CI) walks the whole flow with `?clean=1` on desktop and at 375px, keyboard-only sign-up, Esc on the modal, the onboarding Settings link, date-format help, the login error being on screen on mobile, the dashboard loading under slow-3G throttling, and the seed user's log-in. 9 passed.
- `pnpm --filter demo-buggy dev`: `/`, `/signup`, `/login` → 200; `/onboarding`, `/dashboard`, `/settings` → 307 to `/login` when signed out; `/setting` → 404.
- Found while walking it: after sign-up the server-rendered header still showed "Log in" (client navigation kept the old layout). Not a planted bug, so it's fixed: sign-up and log-in now do a full navigation.
- `test/bugs.test.ts`: spec parsing and both date parsers (7 tests).

### HW-005 · Plant the bugs + answer key
**Size:** M · **Depends on:** HW-004 · **Status:** done

**Scope**
Plant at least 10 bugs across categories, each behind its own flag. Starting list:
1. Sign-up button only responds to a double-click (functional)
2. Password rules are shown only *after* a failed submit (usability)
3. Form error is rendered off-screen on mobile (visual, mobile only)
4. Modal can't be closed with Esc and traps keyboard focus (accessibility)
5. Icon-only "delete" button has no accessible name (accessibility)
6. "Save" label actually discards changes (copy, misleading)
7. Create-task CTA sits below the fold at 375px with no hint to scroll (visual, mobile)
8. Date field rejects the non-US format with no explanation (usability, locale)
9. Dashboard spinner never resolves on slow 3G (performance)
10. Settings link 404s from the onboarding screen (functional)
- `apps/demo-buggy/BUGS.md` + `bugs.json`: id, title, category, severity, which personas *should* hit it, and how to reproduce it

**Acceptance**
- [x] Every bug reproduces by hand following its steps
- [x] `bugs.json` validates against a schema in `packages/shared`

**Notes**
- The ten bugs from the list, each behind its own flag (flag = id): `double-click-signup`, `late-password-rules`, `offscreen-mobile-error`, `modal-focus-trap`, `unnamed-delete-button`, `save-discards`, `cta-below-fold`, `date-format-locale`, `slow-spinner`, `onboarding-settings-404`. Six categories covered.
- `apps/demo-buggy/bugs.json`: id, flag, title, category, severity, route, personas that should hit it (using the Phase 2 cast of six, so HW-203's coverage check has something to check), mobileOnly, repro steps, expected, actual. `BUGS.md` is generated from it by `scripts/bugs-md.mjs`.
- "By hand" is automated: `e2e/bugs.spec.ts` follows each bug's repro steps with only that bug switched on (`?bugs=only:<id>`) and asserts the broken behaviour; a final test fails if any bug in `bugs.json` has no reproduction. `e2e/clean.spec.ts` asserts the expected behaviour with everything off. `pnpm e2e` → 20 passed.
- `test/answer-key.test.ts`: `bugs.json` parses with `AnswerKey` from `@hallway/shared`, its ids equal the ids planted in code, and every id appears in `BUGS.md`.
- While reproducing: the first version of the off-screen error used `position: absolute`, which a mobile browser simply zooms out to show. It's now `position: fixed` past the right edge, so it is really off-screen.

### HW-007 · Offline model client + no-spend guards
**Size:** M · **Depends on:** HW-003 · **Status:** done

Enforces the owner's Rule 1 in code (see `CONTRIBUTING.md`). Must land before any code that talks to a model.

**Scope**
- `packages/agent/src/model/`: a `ModelClient` interface (wraps `messages.create` / tool runner)
- `FakeModel` implementation: plays a scripted sequence of responses (text, tool calls, `finish`), and can be driven by a function of the current transcript, for tests
- Hand-written fixture format under `fixtures/model/`, checked against a schema
- `LiveModel`: the only class that imports `@anthropic-ai/sdk`. Its factory **throws** unless `HALLWAY_LIVE=1` and `ANTHROPIC_API_KEY` are both set. The error message points at the owner inbox.
- Vitest global setup that blocks every outbound connection except localhost (e.g. `undici` `MockAgent` with `disableNetConnect` + a guard on `net.connect`), and fails the test that tried
- A lint rule (`no-restricted-imports`) banning `@anthropic-ai/sdk` everywhere except `LiveModel`

**Acceptance**
- [x] A test proves `createModelClient()` returns `FakeModel` by default and throws for live without both env vars
- [x] A test proves an attempted `fetch('https://api.anthropic.com')` fails the test
- [x] Lint fails if any other file imports `@anthropic-ai/sdk`

**Notes**
- `packages/agent/src/model/`: Hallway's own `ModelClient` types (`types.ts`), `FakeModel` (scripted array or a function of the transcript; snapshots each request; simulates usage, counting the previous prompt as a cache read only when the new prompt starts with it byte for byte, so a loop that edits history shows zero cache reads offline too), `ModelFixture` schema + `fixtures/model/*.json` (hand-written), `pricing.ts` ($/MTok per model), `guard.ts` and `live-model.ts`.
- `LiveModel` is the only file importing `@anthropic-ai/sdk`. Its private constructor is reached only through `fromEnv`, which calls `assertLiveAllowed`: it throws `LiveModelRefusedError` (pointing at `docs/owner-inbox.md`) unless `HALLWAY_LIVE` is exactly `1` **and** `ANTHROPIC_API_KEY` is non-empty. It streams via `client.beta.messages.stream` with `output_config.effort`, optional `task_budget` / structured `format`, `fallbacks: "default"`, top-level `cache_control`, `tool_choice: auto`. It is never called in this repo.
- `packages/config/network-guard.js`, loaded by every package's Vitest run: wraps `fetch` and `net.Socket.prototype.connect`, refuses any non-local host, records it, and fails the test in `afterEach` even if the test swallowed the error. It also deletes `HALLWAY_LIVE` / `ANTHROPIC_API_KEY` from the test process env (without reading them).
- Found and fixed while testing: the first socket guard treated an HTTPS request's URL `path` as a unix socket path and let `https.request('https://api.anthropic.com/...')` through. The test for raw sockets caught it; the guard now decides by host/port.
- Lint: `no-restricted-imports` bans `@anthropic-ai/sdk` and `@anthropic-ai/sdk/*` in the shared ESLint config; only `src/model/live-model.ts` in `@hallway/agent` turns it off.
- Tests (`packages/agent`, 28 passing): `test/model.test.ts` (factory: fake by default, key alone ignored, five refusal cases, live constructs only with both; FakeModel; fixtures; hand-checked pricing), `test/network-guard.test.ts` (fetch, https, two `net.connect` forms blocked; localhost allowed; a child Vitest run of a test that swallows the error exits non-zero with "1 failed"), `test/lint-rule.test.ts` (ESLint API on three import forms).

### HW-006 · Dev ergonomics
**Size:** S · **Depends on:** HW-001 · **Status:** done

**Scope**
- `.env.example` with `ANTHROPIC_API_KEY` and placeholders for later phases
- `CONTRIBUTING.md`: how to run things, the ticket workflow, commit style
- husky + lint-staged

**Acceptance**
- [x] A fresh clone can follow CONTRIBUTING.md to a running demo-buggy in under 5 minutes

**Notes**
- `.env.example`: `HALLWAY_LIVE=0`, an empty `ANTHROPIC_API_KEY` (with the Rule 1 explanation), `BUGS`, and commented placeholders for storage, jobs and auth in later phases. `.env*` stays git-ignored.
- `CONTRIBUTING.md`: Rule 1, setup, everyday commands, layout, the ticket workflow and commit style.
- husky 9 + lint-staged 15: `prepare` installs the hook; `.husky/pre-commit` runs Prettier on staged files. Seen working on a commit (lint-staged backed up, formatted 2 files, restored).
- Checked: committed tree cloned to a scratch folder, `pnpm install && pnpm --filter demo-buggy dev`, then polled until `/signup` returned 200 and `/` contained "Small tasks, done.": **11 s** end to end (the pnpm store was warm; a cold download adds roughly a minute).
