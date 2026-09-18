# Phase 4: Dashboard

**Gate:** someone who has never seen Hallway can start a run from the UI, watch it, and open an issue's replay without touching the CLI.

---

### HW-401 · Live view: Browserbase decision
**Size:** M · **Depends on:** HW-101 · **Status:** done

Decides open question 2.

**Scope**
- Spike a `BrowserbaseSession` behind the existing `BrowserSession` interface. Compare it with self-hosted streaming (CDP screencast frames over SSE) on cost, latency and effort.
- Check current Browserbase pricing and limits (third-party reports conflict)
- Record the decision in DECISIONS.md

**Acceptance**
- [x] A decision with a cost estimate for 100 runs/month

**Notes**
- Written comparison in `docs/hw-401-browserbase.md`, from Browserbase's public pricing page and docs read on 2026-09-14 (no account; two conflicting figures on their own pages are flagged).
- 100 runs/month ≈ 83 browser-hours: **$20/month on Browserbase Developer** vs ~83 machine-hours on the job host self-hosted; both small next to ~$150–$500 of model spend.
- **Decision 018: stay self-hosted, live view by CDP screencast over SSE.** Deciding factor: on a hosted browser we can't launch Chromium with our DNS-level allowlist, so redirect escapes (found in Phase 1) would be checked by the route guard only.
- Spike: `BrowserbaseSession` behind the existing `BrowserSession` interface (REST session create, `connectOverCDP`, live-view URL, route guard, throttling), typechecked, never connected; it refuses to start without Browserbase credentials (test in `browser.test.ts`).

### HW-402 · Next.js app shell
**Size:** M · **Depends on:** HW-301 · **Status:** done

**Scope**
- `apps/web`: Next.js App Router, Tailwind, shadcn/ui, light/dark mode
- Pages: Runs list, New run, Run detail, Issue detail, Personas
- Server-side data access through `packages/db`

**Acceptance**
- [x] The seeded example run renders on every page

**Notes**
- `apps/web`: Next.js 15 App Router. Pages: Runs list, New run (form in HW-403), Run detail (summary, ranked issues, personas), Issue detail (evidence with screenshots and replay links), Personas. Light/dark/system theme with CSS custom properties, remembered per browser. `/` redirects to `/runs`.
- **Decision 017:** plain CSS with design tokens instead of Tailwind + shadcn/ui (no build plugin or component generator to maintain; the pages are simple), recorded in DECISIONS.md and the inbox.
- Server-side data through `packages/db` (`src/lib/hallway.ts`): one database handle, artifact store and in-process job runner per server process. Local PGlite is single-process, so the web server owns `.hallway/db`; a hosted Postgres (`DATABASE_URL`) lifts that.
- Workspace packages, Playwright and PGlite are webpack externals on the server, loaded at runtime from their built `dist` (`next.config.ts`); turbo builds them first, and `web#typecheck` runs after `web#build` (same race fix as demo-buggy).
- `/api/artifacts/<key>` serves local artifacts only for valid, unexpired signatures from `LocalFsArtifactStore`.
- `apps/web/e2e/pages.spec.ts` (5, Playwright): the server seeds a fresh PGlite database in a temp folder (`pnpm db:seed`) and starts; the seeded run appears on the runs list, run detail (summary, blocker first, all three personas), issue detail (three evidence cards with replay links) and the personas page (six cards); the theme toggle sticks across a reload.

### HW-403 · New run flow
**Size:** M · **Depends on:** HW-402, HW-304 · **Status:** done

**Scope**
- A form for URL, goal, allowlist (pre-filled from the URL's domain), cast picker with persona cards, limits and an estimated cost
- Submitting starts `run.orchestrate`

**Acceptance**
- [x] Starting a run from the UI shows the same result as starting it from the CLI

**Notes**
- `/runs/new`: start URL, goal, allowed domains (the start URL's host is shown as always allowed, extras comma-separated), cast picker of persona cards (checkboxes, first three preselected), limits per persona (steps, minutes, dollars) and a live cost estimate (`src/lib/estimate.ts`, a planning range; offline mode says nothing will be spent).
- Submitting is a server action: it validates with `RunConfig`, creates the run and cast through `Repo`, and starts `run.orchestrate` on the server's job runner (the same path as `hallway run --remote`), then opens the run page, which refreshes itself until the run finishes. The run page also shows steps per persona.
- `apps/web/e2e/new-run.spec.ts` (2): the form pre-fills the allowlist from the URL and updates the estimate as personas are toggled; a run started from the UI against demo-buggy (started by the Playwright config on port 4110) reaches `succeeded`, then the same cast is run by `pnpm hallway run --remote` against a separate database, and each persona's outcome and step count match.

### HW-404 · Live run view
**Size:** L · **Depends on:** HW-403, HW-401 · **Status:** done

**Scope**
- A grid of persona tiles: live browser (per HW-401), current step, a "thought" line, issues so far, status
- Realtime updates (Trigger.dev realtime or SSE)
- Click a tile to expand it into a full step feed

**Acceptance**
- [x] Watching a 5-persona run, every tile updates within 2 seconds of each step

**Notes**
- Live browser per decision 018: `startScreencast()` (`packages/agent/src/browser/screencast.ts`) streams CDP `Page.screencastFrame` JPEGs (≤ 640 px, acked) from each persona's page. `runPersona` gained an `onSession` hook; the jobs pass it through as `onPersonaSession`, and the web server keeps the newest frame per persona in memory.
- `GET /api/runs/<id>/events` (Server-Sent Events): a `state` event whenever any persona's steps, status or issues change (checked every 400 ms from the database) and `frame` events with each persona's newest frame (≤ ~2/s each); ends when the run finishes.
- Run page: a grid of persona tiles (live screen, current step, the persona's thought, issues and steps so far, status/outcome); clicking a tile expands its step feed. A slower page refresh brings in the report at the end.
- With Trigger.dev workers (separate processes), frames would need a relay (e.g. publish through the database or Trigger.dev realtime); noted for HW-605/deploy.
- `apps/web/e2e/live.spec.ts`: a 5-persona run started from the UI against demo-buggy; a MutationObserver records, for every tile update, the time since that step was written: at least 15 updates and the slowest under 2 s; live screen images appear; the tile expands into its step feed.

### HW-405 · Report page
**Size:** M · **Depends on:** HW-305, HW-402 · **Status:** done

**Scope**
- Summary, issues ranked by severity, filters (persona, category, severity), and the per-persona outcome table
- Each issue shows its evidence: screenshot, the persona's words, which personas hit it

**Acceptance**
- [x] Every issue on the page links to at least one step

**Notes**
- `/runs/<id>/report` (linked from the run page): the synthesized summary, the per-persona outcome table, and the merged issues in rank order (severity × personas), filterable by persona, category and severity (plain GET parameters, so filtered views are shareable links).
- Each issue shows who hit it and its evidence: every persona's own words (raw title and detail), the screenshot taken when they reported it (signed URL from the artifact store), and a "Step N →" link into the replay (HW-406).
- `apps/web/e2e/pages.spec.ts` adds a report test on the seeded run: 2 issues with the blocker first, every issue has at least one step link, persona quotes and outcomes shown, severity and persona filters narrow the list.

### HW-406 · Step replay
**Size:** M · **Depends on:** HW-405 · **Status:** done

**Scope**
- Issue → replay view: a step timeline with screenshots and a video jump to the timestamp, plus a link to download the Playwright trace
- Keyboard ←/→ to step through

**Acceptance**
- [x] From any issue, two clicks reach the exact moment it happened

**Notes**
- `/runs/<id>/replay/<persona>?step=N`: step timeline (issues and errors flagged), the selected step's thought, input, result, any issue reported there, the nearest screenshot at or before it, the session video jumped to that moment, and a download link for the Playwright trace. ← / → (and Previous/Next) step through and keep `?step=` in the URL, so every moment is a link.
- Two clicks: run page → issue (1) → "Replay from step N" (2). From the report page, one click ("Step N →").
- The artifact route now answers HTTP Range requests (206 with `content-range`): browsers need them to seek in a video; without them the video stayed at 0 s. Seeking waits for the video's metadata.
- Tests: `pages.spec.ts`: issue → replay lands on keyboard-only's step 2 with the issue shown, ← and → move and update the URL. `live.spec.ts`: on a run started from the UI, the replay's video jumps past 0 s for step 5, the trace link downloads a zip, and a tampered signature gets 403.

### HW-407 · Persona editor
**Size:** S · **Depends on:** HW-203, HW-402 · **Status:** done

**Scope**
- View the built-in personas, and create or edit custom ones with live checks against the shared schema

**Acceptance**
- [x] A custom persona created in the UI can be used in a run

**Notes**
- Custom personas live in a new `custom_personas` table (migration `0001_custom_personas.sql`); `Repo.saveCustomPersona` (upsert, validated with the shared `Persona` schema), `listCustomPersonas`, `getCustomPersona`, `deleteCustomPersona`.
- `/personas`: built-in cards with "Copy and edit", custom cards with "Edit", "New persona". The editor (`persona-editor.tsx`) covers id, name, summary, personality (with a reminder not to name bugs), every constraint and the frustration rule; it runs `Persona.safeParse` on every change and lists each problem by field, and Save stays disabled until valid. The server action checks again and refuses ids taken by built-ins.
- Custom personas appear in the new-run cast picker and run like built-ins.
- Tests: `packages/db/test/db.test.ts` (save/update/list/reject/delete); `apps/web/e2e/persona-editor.spec.ts`: copy a built-in, see live errors for a bad id and a too-small viewport, fix them, save, then run the new persona from the UI against demo-buggy to `succeeded`.

### HW-408 · First-user test
**Size:** S · **Depends on:** HW-406 · **Status:** blocked (owner)

**Scope**
- Two people who have never seen Hallway try the gate task while we watch, without help. Log where they got stuck. (Yes, hallway-test Hallway, and run Hallway on itself too.)

**Acceptance**
- [ ] The gate is met, and any blockers found are fixed or ticketed (**needs two real people: owner**)

**Notes**
- Real people are owner-only. Prepared: `docs/first-user-test.md` (setup commands, recruiting, a read-aloud script, three gate tasks, an observation sheet, what to do with blockers, and the "Hallway on Hallway" command).
- The exact gate path is automated so it can't silently break: `apps/web/e2e/` starts a run from the UI (`new-run.spec.ts`), watches it live (`live.spec.ts`), and goes from an issue to its replay in two clicks (`pages.spec.ts`). That proves the path works; it can't prove a newcomer finds it, which is what this ticket measures.
