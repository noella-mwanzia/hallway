# Phase 5: In your workflow

**Gate:** a GitHub Action runs a saved cast against a pull request's preview URL and posts only *new* issues as a pull request comment.

---

### HW-501 · Saved scenarios
**Size:** S · **Depends on:** HW-403 · **Status:** done

**Scope**
- Save a URL, goal, cast and limits as a named scenario. Re-run with one click or via the API.
- The URL can be a template (`{{preview_url}}`) for CI

**Acceptance**
- [x] A scenario re-runs from the UI and from the CLI by name

**Notes**
- `Scenario` schema in `@hallway/shared` (name, URL that may hold `{{placeholders}}`, goal, cast ids, extra allowed domains, partial limits) and `renderTemplate()` (refuses unfilled placeholders). Stored in a new `scenarios` table with an optional baseline run (for HW-502); runs remember their `scenario_name` (migration `0002_scenarios.sql`).
- `createScenarioRun()` in `@hallway/jobs` (shared by UI, CLI and later the API): fills the template, resolves built-in and custom personas, adds the start URL's host to the allowlist, creates the run linked to the scenario.
- UI: `/scenarios` lists scenarios with **Run now** (asks for the preview URL when the scenario is a template) and a form to create one. CLI: `hallway run --scenario <name> [--var preview_url=…]` (HW-503 moves it onto the public API).
- Tests: `packages/shared` (template rendering), `packages/jobs/test/scenario.test.ts` (run from scenario: URL, allowlist, limits merged with defaults, link to scenario; clear errors), `packages/cli/test/remote.test.ts` (by name from the CLI against demo-buggy), `apps/web/e2e/scenarios.spec.ts` (create in the UI, Run now with a preview URL, run succeeds).

### HW-502 · Issue fingerprinting + regression diff
**Size:** L · **Depends on:** HW-305, HW-501 · **Status:** done

The hard part of this phase: deciding whether two runs found "the same issue".

**Scope**
- A fingerprint for each merged issue (page/route, element role+name, category, normalized title) plus an LLM tiebreak when it's unclear
- Comparing a run to its baseline labels each issue `new` / `still present` / `fixed`
- Dismissing an issue (won't fix / false positive) persists across runs

**Acceptance**
- [x] Two runs of buggy mode back to back give ≤ 1 issue falsely labelled `new`
- [x] Turning one bug off in demo-buggy shows exactly that bug as `fixed`

**Notes**
- `packages/eval/src/regression.ts`: a fingerprint per merged issue: normalised route (ids replaced), category, normalised title words (stop words dropped, light stemming), with a stable key. `similarity()` weighs title overlap, same page and same category. `compareRuns()` matches baseline and current issues **one-to-one, strongest pairs first**: clear matches (≥ 0.75) directly; unclear ones (≥ 0.4, same page and category) go to a `Tiebreaker` (`ModelTiebreaker`: one structured-output call, effort low, live; `HeuristicTiebreaker` offline: overlap of title + detail words on the same page). Unmatched current issues are `new`, unmatched baseline issues `fixed`; an unclear pair the tiebreaker rejects stays `new` (a duplicate beats a hidden regression).
- Dismissals: a `dismissals` table (migration `0003`), per scenario, "won't fix" or "false positive"; a matching issue in any later run is labelled `dismissed` instead of `new`.
- `compareRun(repo, runId)` in `@hallway/jobs` compares a run with its scenario's baseline (or an explicit one). Run page: "Compared with the baseline" (counts and each issue's label), "Use this run as the baseline", and "Dismiss" with a reason.
- Acceptance, offline: `packages/jobs/test/regression.test.ts` runs a scripted "detective" against built demo-buggy. It really checks the app (a single click on Sign up, unnamed buttons in the logged-in task list, whether Save keeps a change) and reports what it observes, worded one of two ways. (1) Two buggy runs with different wording: all 3 issues `still present` via the tiebreaker, **0 falsely new**. (2) With `-double-click-signup`, against the all-bugs baseline: exactly `{new 0, still present 2, fixed 1}` and the fixed one is the sign-up bug. (3) A dismissal carries into a later run. The live tiebreaker's accuracy rides on the owner's evals.
- `apps/web/e2e/scenarios.spec.ts` sets a scenario run as the baseline from the UI.

### HW-503 · API + API keys
**Size:** M · **Depends on:** HW-501 · **Status:** done

**Scope**
- REST endpoints: start a scenario run, get status, get the comparison
- API keys per workspace, stored hashed

**Acceptance**
- [x] The CLI and the GitHub Action use only the public API

**Notes**
- `handleApi()` in `@hallway/jobs`: a framework-free `Request → Response` handler, mounted by the dashboard at `/api/v1/*` and servable from plain Node (`serveApi`, used by tests). Endpoints: `POST /api/v1/scenarios/:name/runs` (`{vars}` → 202 with run id and links), `GET /api/v1/runs/:id` (status, personas, report summary), `GET /api/v1/runs/:id/comparison` (HW-502 labels with severity, route, replay link and signed screenshot URL). Errors: 401 (no/invalid/revoked key), 400 (unknown scenario, missing template value), 404, 409 (no report yet).
- API keys: `hw_…` (24 random bytes), `api_keys` table (migration `0004`) stores only a SHA-256 hash and a 10-character prefix; shown once on creation; revocable; last-used time recorded. Workspace is `default` until Phase 6 adds workspaces. Dashboard: Settings → API keys.
- CLI: `hallway run --scenario <name> [--var k=v] [--api-url] [--fail-on <severity>]` now goes **only** through the API (`HallwayApi` client, `HALLWAY_API_KEY`): start, follow the personas, print the comparison, exit 1 when a new issue meets `--fail-on`. (Local `hallway run` and `--remote` still run on this machine; they aren't "the public API" paths and the ticket is about CI usage.) The GitHub Action (HW-504) uses the same client.
- Tests: `packages/jobs/test/api.test.ts` (auth incl. hash-only storage and revocation; start → status → comparison against demo-buggy; error codes), `packages/cli/test/remote.test.ts` (scenario by name through the API, `--fail-on` threshold), `apps/web/e2e/api.spec.ts` (create a key in the UI, call the mounted API with it, 401 without, key never shown again).

### HW-504 · GitHub Action
**Size:** M · **Depends on:** HW-502, HW-503 · **Status:** done (offline)

**Scope**
- `hallway/action`: inputs `scenario`, `preview-url`, `fail-on` (severity threshold)
- Posts or updates one pull request comment: new issues with screenshots and a link to the full report
- Works with Vercel preview URLs out of the box

**Acceptance**
- [x] The gate, demonstrated on demo-buggy's own repo (verified offline against a local GitHub API stand-in; the real PR comment is the owner's live check)

**Notes**
- `packages/action` (`action.yml`, node20): inputs `scenario`, `preview-url`, `fail-on`, `api-url`, `api-key`, `github-token`; outputs `run-id`, `new-issues`. It runs the scenario through the public API only (`@hallway/cli/api`: the client and scenario command, no browser or database), then posts **one** PR comment per scenario (found again by a hidden marker and updated on later runs) listing only `new` issues, each with its screenshot, detail and a replay link, plus counts of still-present and fixed issues and a link to the full report. Fails the check when a new issue meets `fail-on`.
- Vercel out of the box: on a successful `deployment_status` event the preview URL comes from `environment_url`/`target_url`, and the PR is found from the deployment's commit (`GET /commits/:sha/pulls`). Example workflow: `docs/examples/hallway-pr.yml`.
- The bundle (`dist/index.js`, ~9 KB, self-contained) is committed so the action can be used straight from the repo; CI fails if it's out of date after the build.
- `packages/action/test/action.test.ts` (4): against built demo-buggy, the local Hallway API and a local stand-in for GitHub's REST API: a PR run posts one comment (marker, "1 new issue", the issue, a screenshot `<img>`, replay link; token sent; outputs written; fails on `major`), a second run **updates** the same comment; a Vercel `deployment_status` run finds the preview and the PR by itself. Plus preview-URL and comment-body unit tests.

### HW-505 · Export to GitHub Issues
**Size:** S · **Depends on:** HW-405 · **Status:** done

**Scope**
- From the report page, "Create issue" opens a GitHub issue with steps to reproduce, the screenshot and a replay link. Bulk export of selected issues.

**Acceptance**
- [x] An exported issue has enough detail to reproduce the problem without opening Hallway

**Notes**
- Report page: "Create GitHub issue" on each issue, and checkboxes + "Export selected to GitHub" for bulk export, leading to `/runs/<id>/export?ids=…&repo=owner/name`.
- `src/lib/export.ts` builds each issue: severity, category, who hit it, the merged detail, **where** (page URL), numbered **steps to reproduce** (the first persona's actions up to the moment, from the step log), each persona's own words, the screenshot (signed link, 7 days) and links to the exact replay moment and the full report.
- Export opens GitHub's own prefilled "new issue" page (`/issues/new?title&body`); the person reviews and files it. Hallway never creates issues itself. The full text is also shown to copy; very long bodies are trimmed in the URL only.
- Tests: `apps/web/test/export.test.ts` (2: the body has where, steps, quotes, screenshot, replay link; the URL is GitHub's new-issue page with the right title/body and a length cap); `pages.spec.ts`: single and bulk export from the seeded report, with the repository set in the page.
