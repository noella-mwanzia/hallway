# Hallway plan

## What we're building

You give Hallway a URL, a goal, and a cast of personas. It runs each persona in its own browser at the same time. Each one tries to reach the goal the way that kind of person would, and writes down every problem it hits. Hallway then merges the findings into one ranked report. Every issue links to a replay of the moment it happened.

**The core bet:** a few cheap, varied, impatient AI users catch a large share of the issues a human usability session would catch, in minutes instead of weeks, and you can re-run them on every deploy.

## Target layout

```
hallway/
  apps/
    web/          Next.js dashboard: start runs, watch personas live, read reports
    demo-buggy/   Small app with planted, documented bugs: our test bench
  packages/
    agent/        Persona agent: Claude tool loop driving a Playwright browser
    cli/          `hallway` command: run personas locally, score against the bench
    db/           Drizzle schema + client (Postgres)
    jobs/         Trigger.dev tasks: orchestrate, persona.run, synthesize
    shared/       Zod schemas + types (Persona, Step, Issue, Report)
    config/       Shared tsconfig, eslint, prettier
```

Tooling: pnpm workspaces + Turborepo, TypeScript strict, Zod, Vitest, Playwright, `@anthropic-ai/sdk`.

## How it works

```
Next.js dashboard ──creates Run──▶ Postgres
        ▲                             │
        │ realtime progress           ▼
        │                     Trigger.dev: run.orchestrate
        │                       ├─ persona.run × N (parallel)
        │                       │    Claude tool loop + Playwright browser
        │                       │    writes Steps, Issues, screenshots, trace
        │                       └─ run.synthesize
        │                            merges duplicates, ranks, writes the report
        └──────────── R2: screenshots, traces, videos
```

### The persona agent (`packages/agent`)

The core loop: `observe → think → act`, until it finishes, gives up, or hits its step limit.

| Tool | Does |
|---|---|
| `snapshot()` | Returns the page's accessibility tree, with a short ref ID on each interactive element |
| `click(ref)` / `type(ref, text)` / `press(key)` / `select(ref, value)` | Act on an element |
| `navigate(url)` / `back()` / `scroll(direction)` | Move around (URLs must be on the allowlist) |
| `screenshot()` | For visual judgment only (layout, contrast, overlap) |
| `report_issue({severity, category, title, detail, ref?})` | Records a problem with the current step and screenshot attached |
| `finish({outcome, reason})` | `succeeded` / `gave_up` / `blocked` |

**What a persona is:** a prose personality, plus constraints the browser enforces (viewport, network speed, locale, input mode), plus a frustration rule. Giving up counts as a finding.

**Claude API details:**
- The default model (`DEFAULT_MODEL`) with `effort` set explicitly
- `tool_choice: auto` only, with `strict: true` tools
- Add-only history in cache-friendly order
- Refusal fallback on (`fallbacks: "default"`)
- Structured outputs for the report

### Data model

```
Run      id, url, goal, status, created_at, report_json
Persona  id, run_id, name, profile_json, status, outcome, cost_usd
Step     id, persona_id, idx, tool, input_json, result_summary, screenshot_key, at
Issue    id, persona_id, step_id, severity, category, title, detail
```

### Safety rules (they apply in every phase)

- **Domain allowlist:** agents can't leave the target app.
- **Test accounts only.**
- **Payment and checkout URLs blocked** by default.
- **Hard limits per persona:** max steps, `task_budget`, and max wall-clock time.

---

## Phases

Each phase has a goal and a **Done when** gate. Tickets live in [`docs/tickets/`](tickets/), one file per phase. Ticket IDs are `HW-<phase><nn>`, e.g. `HW-103`.

### Phase 0: Foundations (~3 days)
Set up the monorepo and the planted-bug test bench, so every later change can be measured.
**Done when:** `pnpm build lint test` passes in CI, demo-buggy runs locally, and its bug answer key is committed.
→ [tickets/phase-0.md](tickets/phase-0.md)

### Phase 1: One persona from the command line (~1 week)
A single persona drives a real browser through demo-buggy and writes down issues with evidence.
**Done when:** `pnpm hallway run --persona <p> --url <u> --goal <g>` completes against demo-buggy and writes `issues.json`, a step log, screenshots and a Playwright trace. It also respects the allowlist and all limits.
→ [tickets/phase-1.md](tickets/phase-1.md)

### Phase 2: Test bench and persona quality (~1 week)
Turn "it seems to work" into numbers, then raise the numbers.
**Done when:** `pnpm hallway eval` scores recall, precision and cost per persona against the answer key. The built-in cast reaches **≥ 60% recall and ≥ 80% precision** on demo-buggy, and the results are logged in `evals/`.
→ [tickets/phase-2.md](tickets/phase-2.md)

### Phase 3: A cast in parallel (~1 week)
Move from one local process to N personas running in parallel, with saved results and a merged report.
**Done when:** a 5-persona run on Trigger.dev finishes in under 10 minutes. Steps and issues are in Postgres, artifacts are in R2, and the synthesized report merges duplicate issues across personas.
→ [tickets/phase-3.md](tickets/phase-3.md)

### Phase 4: Dashboard (~1.5 weeks; can start after Phase 3's database ticket)
The Next.js app: start a run, watch the cast live, read the report, and click an issue to jump to the moment it happened.
**Done when:** someone who has never seen Hallway can start a run from the UI, watch it, and open an issue's replay without touching the CLI.
→ [tickets/phase-4.md](tickets/phase-4.md)

### Phase 5: In your workflow (~1 week)
Regression runs, GitHub export, and CI on preview deploys.
**Done when:** a GitHub Action runs a saved cast against a pull request's preview URL and posts only *new* issues as a pull request comment.
→ [tickets/phase-5.md](tickets/phase-5.md)

### Phase 6: Hardening and launch (~1 week)
Make it safe for other people to use: accounts, limits, cost controls, docs, landing page.
**Done when:** an outside user can sign up, add an app with a verified domain, run a cast within a spending cap, and read the docs, with all the safety rules above checked by tests.
→ [tickets/phase-6.md](tickets/phase-6.md)

## Timeline

```
Week   1    2    3    4    5    6    7    8
P0    ██
P1      ████
P2           ████
P3                ████
P4                  ██████          (starts once P3's DB schema is in)
P5                         ████
P6                              ████
```

About 7–8 weeks of focused work, solo.

## Success metrics

| Metric | Target | Gate |
|---|---|---|
| Recall on demo-buggy | ≥ 60% (P2), ≥ 70% (P6) | P2, P6 |
| Precision | ≥ 80% | P2 |
| Time to report, 5 personas | < 10 min | P3 |
| Cost per persona run | measured in P1, target set in P2 | P2 |

## Open questions

1. What do we test on first after demo-buggy: Tally/Folio, or public sites? *(decide by P2)*
2. Hosted Browserbase from P4, or stay self-hosted? *(decide in HW-401)*
3. Will personas need memory across runs ("returning user")? *(after P5)*
4. Sign-in handling for target apps: test credentials per run vs. a saved signed-in browser state. *(decide in HW-105)*
