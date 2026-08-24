# Phase 1: One persona from the command line

**Gate:** `pnpm hallway run --persona <p> --url <u> --goal <g>` completes against demo-buggy and writes `issues.json`, a step log, screenshots and a Playwright trace. It also respects the allowlist and all limits.

---

### HW-101 · Browser session wrapper
**Size:** M · **Depends on:** HW-003 · **Status:** done

Isolates Playwright behind an interface, so we can switch to Browserbase later without touching the agent.

**Scope**
- `packages/agent/src/browser/`: `BrowserSession` interface + `LocalPlaywrightSession`
- Applies `PersonaConstraints`: viewport/device, network throttling (via CDP), locale/timezone, `keyboard_only` (mouse tools disabled)
- Playwright tracing + video on by default, written to `.hallway/runs/<id>/`
- Navigation guard: blocks any request outside the allowlist, plus payment URL patterns

**Acceptance**
- [x] A test proves an off-allowlist navigation is blocked and reported
- [x] A test proves the slow-3G constraint visibly slows a page load

**Notes**
- `packages/agent/src/browser/`: `BrowserSession` interface (exposes a Playwright `Page`, which a hosted browser over CDP would also give) and `LocalPlaywrightSession`. Applies viewport/screen, `isMobile`, touch, locale + `Accept-Language`, time zone, CDP network throttling (`4g`, `3g`, `slow-3g` in `network.ts`), and `mouseEnabled = false` for `keyboard_only` (the tools enforce it, HW-103). Trace (screenshots + snapshots) and video go to `artifactsDir`; artifact problems are collected in `warnings` instead of crashing.
- Network-level guard (added in HW-104 after the end-to-end run showed redirects slipping past the route): Chromium starts with `--host-resolver-rules="MAP * ~NOTFOUND, EXCLUDE <each allowlisted host>"`, so nothing else resolves, redirects and workers included. A refused redirect is recorded and the page is put back. Tested with an off-site redirect, an allowed hop followed by an off-site one, and an allowed redirect.
- Guard: one context-level route. Off-allowlist and (by default) payment URLs are aborted and recorded as `{url, reason, navigation}`. Main-frame navigations abort with `ERR_ABORTED` so the persona stays on its page; the first version used `blockedbyclient`, which swapped in Chrome's error page and stranded the agent. Popups are closed and recorded.
- `@hallway/shared/allowlist.ts`: `hostMatches` / `isAllowed` / `isPaymentUrl` / `defaultAllowlist` (13 tests, including `example.com.evil.test` and `evil-example.com` look-alikes). Reused by domain verification later.
- `test/browser.test.ts` (5 tests, 3 consecutive green runs): off-allowlist `goto`, link click and image all blocked and reported, page stays put; `/checkout` blocked on an allowed host and reachable when `blockPaymentUrls: false`; a 150 KB page loads in tens of ms unthrottled vs > 3 s on slow 3G (asserted > 10×); viewport/locale/time zone/touch/keyboard-only seen from inside the page; `trace.zip` and `video.webm` written.

### HW-102 · Page snapshot with element refs
**Size:** L · **Depends on:** HW-101 · **Status:** done

The agent's eyes. Quality here decides both cost and accuracy.

**Scope**
- Turns the accessibility tree into compact text: role, name, state and a stable short ref (`e12`) for each interactive element. Non-interactive text is kept but trimmed.
- A ref map from ref to locator, rebuilt on each snapshot. A stale ref gives a clear error.
- A size cap with smart truncation (keep the area around focus, the main landmarks, and dialogs)
- Snapshot tests on demo-buggy pages

**Acceptance**
- [x] The demo-buggy dashboard snapshot is under 3k tokens
- [x] The icon-only delete button (bug 5) shows up as an unnamed button. The snapshot has to expose the bug, not hide it.

**Notes**
- `packages/agent/src/snapshot/snapshot.ts`: `PageSnapshotter` reads Chrome's own accessibility tree over CDP (`Accessibility.getFullAXTree`), so names and roles are what a screen reader gets, not a re-implementation. Ignored/generic nodes are flattened, text inside named controls is folded into the name, adjacent text runs are merged, empty unnamed containers dropped. Interactive elements get `[ref=eN]`; states (`disabled`, `checked=…`, `expanded=…`, `required`, `invalid`, `modal`, `focused`, heading `level`) and textbox values are shown.
- Refs: tagged on the DOM via CDP (`data-hallway-ref`), rebuilt each snapshot. `resolve(ref)` returns a locator or throws `StaleRefError` that says why (before the first snapshot / not in the latest / gone from the page) and to take a new snapshot.
- Placement: each kept element is measured in the page; `[below fold]`, `[off-screen]` and `[scrolled past]` mark what a person would not see on screen, which is how a phone persona can notice bugs 3 and 7.
- Size cap (default 2500 tokens) with smart trimming: a modal dialog and its contents first, then ±8 lines around focus, then interactive elements, headings and landmarks, then text; a closing line says how much was left out.
- The demo-buggy dashboard with bugs on is ≈230 tokens. Unnamed button rendered as `- button [ref=e6]` (no quotes, no guessed name); in clean mode it's `- button "Delete \"Water the plants\"" [ref=e6]`.
- Tests: `test/snapshot.test.ts` (5, against the real built demo-buggy started by `test/support/demo-buggy.ts`): dashboard < 3k tokens with exactly three unnamed buttons; named in clean mode; refs fill fields and stale refs throw; CTA `[below fold]` and log-in alert `[off-screen]` at 375px; a typed password never appears. `test/snapshot-truncation.test.ts`: a 400-item page with a cookie dialog is trimmed to ≤ 1500 tokens and keeps the dialog's buttons.

### HW-103 · Agent tools
**Size:** M · **Depends on:** HW-102 · **Status:** done

**Scope**
- Zod-defined tools (`strict: true`): `snapshot`, `click`, `type`, `press`, `select`, `navigate`, `back`, `scroll`, `screenshot`, `report_issue`, `finish`
- Every action returns a short result: what changed, new URL, any dialog or error text. A fresh snapshot comes back only when asked for.
- `report_issue` attaches the current step index + an automatic screenshot

**Acceptance**
- [x] Each tool has a unit test against a fixture page
- [x] Failed actions come back as `is_error` tool results, never crashes

**Notes**
- `packages/agent/src/tools/`: Zod input schemas for `snapshot`, `click`, `type`, `press`, `select`, `navigate`, `back`, `scroll`, `screenshot`, `fill_credential` (HW-105 uses it), `report_issue`, `finish`. Strict-tool friendly: every property required, "optional" ones nullable; `toolDefinitions()` emits draft-7 JSON Schema with `additionalProperties: false` and `strict: true`, in a fixed order so the prompt prefix caches.
- `Toolbox.run(name, input)` never throws: unknown tools, bad input, stale refs, timeouts and Playwright errors all return `{isError: true, summary}` with the first line of the error (no stack). Action results say what changed: new URL/title, dialog opened/closed, new alert/status text, focus (for keyboard personas), "Nothing visible changed on the page" when the click did nothing, guard blocks, and browser `alert()`s (dismissed like a person would). No snapshot unless asked.
- `report_issue` stores the step index and an automatic screenshot (via a `ScreenshotSink`; `DirScreenshotSink` writes `screenshots/step-NNN-<kind>.png`). `navigate` refuses off-allowlist and payment URLs before requesting them. `click` refuses for keyboard-only personas; `click({text})` reaches clickable things with no role (needed for bug 4's span).
- `test/tools.test.ts` (17 tests) against `test/fixtures/pages/tools.html`: one or more per tool, a failure table (stale ref, bad ref, both/neither of ref/text, missing text, unknown tool, invalid key) all `is_error`, keyboard-only click refused, and the definitions' strictness.

### HW-104 · Persona agent loop
**Size:** L · **Depends on:** HW-103 · **Status:** done (offline)

**Scope**
- `runPersona(config, persona)` using the Anthropic SDK tool runner with the default model, explicit `effort`, `tool_choice: auto`, and `fallbacks: "default"`
- System prompt: the role, the goal, how to think like the persona, when to report an issue vs. retry, the frustration rule, and "call `finish` when you're done"
- Prompt order for caching: tools, system, persona, then add-only history. Cache hits are logged.
- Limits: `maxSteps`, `task_budget`, wall-clock timeout. Running out ends the run with a `blocked` outcome, not a crash.
- Handles `refusal` / `max_tokens` stop reasons

**Acceptance**
- [x] Completes the clean demo-buggy flow with outcome `succeeded` (verified offline; live check queued in the owner inbox)
- [x] `cache_read_input_tokens` > 0 from the second turn on (verified offline; live check queued)
- [x] Hitting each limit gives a clean `blocked` result

**Notes**
- `packages/agent/src/agent/loop.ts`: `runPersona()` runs its own add-only tool loop over `ModelClient` instead of the SDK tool runner, so the identical code runs against `FakeModel` offline and `LiveModel` live (decision 012). Requests: the default model, explicit `effort` (default `medium`), tools in a fixed order with `strict: true`, `tool_choice: auto`, task budget; `LiveModel` adds `fallbacks: "default"` and top-level `cache_control`.
- Prompt order for caching: tools → a system prompt that is identical for every persona and run (`prompt.ts`) → persona brief + goal + first snapshot in the first user turn → add-only history. Per-turn usage, cache reads and cost are reported through `RunObserver.onTurn` and the log.
- Limits: `maxSteps` (agent steps, after the opening navigate), wall clock (also aborts the model call), dollar cap, task budget (output tokens + tool-result tokens). `refusal`, `max_tokens` (one retry with a nudge), a model that stops calling tools (two nudges), and model errors all end as `blocked` with a reason; nothing throws out of `runPersona`, and the browser is always closed.
- Secrets: every step, issue, outcome and the returned transcript pass through a redactor built from the run's secret credentials (tested in HW-105).
- Offline proof: `test/loop.test.ts` runs the real loop, browser and built demo-buggy with a scripted `FakeModel` policy (`test/support/scripted.ts`) that reads each snapshot and walks sign up → onboarding → create task → `finish(succeeded)`. 18 steps, no tool errors; turn 1 has 0 cache reads and every later turn has more than 0 (FakeModel only counts a cache read when the new prompt starts with the previous one byte for byte, so this also proves the history is append-only); every request had the same system prompt, tools, model and effort. Eight limit tests (steps, time, dollars, task budget, refusal, max_tokens, chatty model, model error) plus issue/finish ordering. 9 passed.
- The end-to-end run found three real problems, all fixed here: (1) **redirects escaped the allowlist**: Playwright routes don't see redirect hops, so a redirect could carry the page to another host. The session now launches Chromium with `--host-resolver-rules` that let only allowlisted hosts resolve (Chromium applies them to IP literals too), and puts the page back if a redirect is refused (HW-101 notes and test updated). (2) The action "settle" wait returned before client-side navigations started, so results said "Nothing visible changed" after a link click; it now waits for a quiet DOM and no in-flight requests (cap 4 s), and `navigate` waits for `load`. (3) demo-buggy's `?clean=1` redirect turned `127.0.0.1` into `localhost` (Next.js rewrites redirect hosts); the middleware now sets the cookie without redirecting, and `defaultAllowlist` treats `localhost`/`127.0.0.1` as one host.

### HW-105 · Test credentials per run
**Size:** S · **Depends on:** HW-104 · **Status:** done

Decides open question 4 for now.

**Scope**
- `RunConfig.credentials`: the agent gets a `fill_credential(ref, field)` tool that types the value without it entering the prompt
- Optional `storageState` file to start already signed in

**Acceptance**
- [x] The password never appears in the transcript or the logs (test greps for it)

**Notes**
- Decides open question 4 for now: **test credentials per run, plus an optional `storageState` to start signed in** (decision 014).
- `RunConfig.credentials` (`{field, value, secret}`); the persona brief lists the field names only, and the `fill_credential(ref, field)` tool types the value into the field. Its result says which field was filled, never the value.
- Redaction: every secret value is replaced by `[redacted:<field>]` in steps, issues, outcomes, log lines, tool results sent to the model, the opening snapshot (fixed here: it wasn't redacted before) and the returned transcript.
- `RunConfig.storageState` is passed to the browser context.
- `test/credentials.test.ts` (3): a scripted run logs into demo-buggy's seed account with `fill_credential`, including a careless model that writes the password into its own text; the password string appears nowhere in the result, steps, transcript or logs, nor in any request sent to the model, and `[redacted:password]` does. A `storageState` saved after an API login starts the run on `/dashboard` with the seed tasks visible. The redactor replaces only secrets, longest first.

### HW-106 · Step log + artifacts
**Size:** M · **Depends on:** HW-104 · **Status:** done

**Scope**
- `.hallway/runs/<runId>/<persona>/`: `steps.jsonl`, `issues.json`, `screenshots/`, `trace.zip`, `video.webm`, `usage.json` (tokens, cache hits, $)
- Every file validates against the shared schemas

**Acceptance**
- [x] `npx playwright show-trace` opens the trace
- [x] `usage.json` cost matches a hand calculation from the token counts

**Notes**
- `RunRecorder` interface (`start`, `onStep` as steps happen, `finish`) and `JsonlRunRecorder`, which writes `.hallway/runs/<runId>/<personaId>/`: `steps.jsonl` (appended in order as each step happens), `issues.json`, `usage.json`, `transcript.json` (redacted, images replaced by a placeholder), `result.json` (new `PersonaRunRecord` schema in `@hallway/shared`), plus `screenshots/`, `trace.zip`, `video.webm` from the session. Everything is parsed with the shared schemas before it is written. `runPersonaToDir()` wires the recorder, screenshot sink and artifacts dir together for the CLI.
- `test/run-to-dir.test.ts`: a scripted run on demo-buggy (with one reported issue) writes every file; each parses with its schema; the issue's screenshot file exists; `usage.json` cost equals `(in×4 + out×20 + cache read×0.20 + cache write×5) / 1M` to within $0.00001; `trace.zip` contains `trace.trace` and `trace.network`; the video is over 10 KB.
- show-trace: ran `playwright show-trace -h 127.0.0.1 -p 9323 <run>/trace.zip` and loaded the viewer in a headless browser: filmstrip of the whole run, the action list and 33 network entries. That check also showed the settle wait's polling cluttering the trace with `page.evaluate` calls, so the settle now does one in-page wait per action.

### HW-107 · Starter personas
**Size:** S · **Depends on:** HW-003 · **Status:** done

**Scope**
- Three personas in `packages/agent/personas/*.yaml`: `impatient-mobile` (375px, 4G, skims), `keyboard-only` (accessibility, never uses the mouse), `careful-first-timer` (desktop, reads everything, cautious)
- A loader that validates them with the shared schema

**Acceptance**
- [x] Each persona file loads, and its constraints are visibly applied in the trace

**Notes**
- `packages/agent/personas/`: `impatient-mobile` (375×812, touch, 4G, retries once, gives up after 5 steps without progress), `keyboard-only` (1280×800, `keyboard_only`, en-GB), `careful-first-timer` (1366×768, mouse, reads everything). Prose personalities describe how each person behaves, never what the app gets wrong.
- `src/personas/loader.ts`: `loadPersona(idOrPath)`, `listBuiltinPersonas()`, `loadPersonaFile()`; YAML or JSON, validated with the shared `Persona` schema, with errors that list each bad field. The folder is found from `src/` or `dist/`, and shipped in `files`.
- `test/personas.test.ts` (6): all three load; bad files and unknown ids explain themselves; a **leak check** fails if a personality mentions any planted-bug wording (it caught "expect Escape to close dialogs" in the first keyboard-only draft, which primed bug 4; reworded to "the usual keyboard conventions"); and for each persona a traced session shows its viewport, locale and touch from inside the page, and the trace's `context-options` record has the persona's viewport, locale, time zone and `isMobile`.

### HW-108 · `hallway run` CLI
**Size:** M · **Depends on:** HW-104, HW-106, HW-107 · **Status:** done (offline)

**Scope**
- `packages/cli`: `hallway run --url --goal --persona [--allow <domain>...] [--max-steps] [--headed]`
- Live terminal output: one line per step, issues highlighted, final summary (outcome, issues by severity, cost, time)

**Acceptance**
- [x] Phase 1 gate command works end to end against demo-buggy (verified offline; live run queued in the owner inbox)
- [x] `--headed` lets you watch the browser (verified offline: the flag parses and launches a headed browser; watching it is part of the owner's live check)

**Notes**
- `packages/cli`: `hallway run --url --goal --persona [--allow <domain>...] [--max-steps] [--max-minutes] [--max-cost] [--effort] [--headed] [--verbose] [--out] [--run-id] [--script]`, via commander. `pnpm hallway …` at the root runs it from source (`node --conditions=source --import tsx`); the package also builds a `hallway` bin.
- Model choice follows Rule 1: `HALLWAY_LIVE=1` (plus a key) → the live client; otherwise **offline**, with a banner saying so: a hand-written fixture with `--script`, or by default the `explorerScript` stand-in (`packages/agent/src/offline`), which fills fields and tries links/buttons it hasn't tried, then finishes. It never invents issues. Simulated cost is labelled as such.
- Live terminal output: one line per step (tool, input, first meaningful result line, errors in red), the persona's thought above it, issues highlighted by severity as they're reported, `--verbose` adds per-turn tokens/cache reads/cost, and a final summary (outcome, issues by severity, steps, cost, time, files, the show-trace command).
- Also fixed here: action results reported any new `role=alert` text, even one positioned off-screen, which would have told the persona about bug 3. Only alerts a person could see are reported now (new test in `tools.test.ts`).
- `test/run-command.test.ts` (7): config (start host always allowed, extra domains, limits), offline by default / live refused without a key, argument parsing including `--headed`, and the gate command end to end for each of the three personas against built demo-buggy (every artifact written, `result.json` valid, offline banner, step lines, summary, trace command), plus allowlist and step limit respected.
- Manual run: `pnpm hallway run --url http://localhost:4100/ --goal "Sign up and create your first task" --persona impatient-mobile` → 18 steps in 5.3 s, files in `.hallway/runs/cli-smoke/impatient-mobile`.

### HW-109 · Phase 1 baseline
**Size:** S · **Depends on:** HW-108 · **Status:** done (offline)

**Scope**
- Run all 3 personas against demo-buggy three times each. Record issues found, cost and duration in `evals/2026-xx-baseline.md`.

**Acceptance**
- [x] The baseline is committed. It sets the starting point for Phase 2. (Tooling verified offline and an offline run committed; the live baseline is the owner's run, queued in the inbox.)

**Notes**
- Owner-only (real numbers need the live model). Built so it's one command: `hallway baseline --url <u> [--personas a,b,c] [--repeats 3] [--label baseline]` runs each persona K times and writes `evals/<date>-<label>.md` (per-persona table: outcomes, average issues, cost, duration; every run; every issue title) and `.json` (all rows).
- Offline proof: `pnpm hallway baseline --url http://localhost:4100/ --label baseline-offline` against buggy demo-buggy → 9 runs, ~4 s each, committed as `evals/2026-08-20-baseline-offline.md/.json`. The file says at the top that it is an offline tooling check and **not** a quality baseline (the explorer never reports issues).
- `packages/cli/test/baseline.test.ts`: the report's per-persona row, issue list and offline label.
