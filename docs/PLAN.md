# Hallway plan

## What we're building

You give Hallway a URL, a goal, and a cast of personas. It runs each persona in its own browser at the same time. Each one tries to reach the goal the way that kind of person would, and writes down every problem it hits. Hallway then merges the findings into one ranked report. Every issue links to a replay of the moment it happened.

**The core bet:** a few cheap, varied, impatient AI users catch a large share of the issues a human usability session would catch, in minutes instead of weeks, and you can re-run them on every deploy.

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

**Tools** (Zod schemas, `strict: true`):

| Tool | Does |
|---|---|
| `snapshot()` | Returns the page's accessibility tree, with a short ref ID on each interactive element |
| `click(ref)` / `type(ref, text)` / `press(key)` / `select(ref, value)` | Act on an element |
| `navigate(url)` / `back()` / `scroll(direction)` | Move around (URLs must be on the allowlist) |
| `screenshot()` | For visual judgment only (layout, contrast, overlap) |
| `report_issue({severity, category, title, detail, ref?})` | Records a problem with the current step and screenshot attached |
| `finish({outcome, reason})` | `succeeded` / `gave_up` / `blocked` |

**What a persona is:**
- Prose personality: who they are, how they read, how patient they are
- Constraints the browser enforces: viewport, network speed, locale, input mode (`mouse` / `keyboard_only`)
- A frustration rule, e.g. "give up after 3 failed attempts at the same thing". Giving up counts as a finding.

**Claude API details:**
- The default model (`DEFAULT_MODEL` in `packages/agent`) with `effort` set explicitly (the default is `medium`). Try Sonnet 5.5 on persona runs once the test bench exists.
- `tool_choice: auto` only: this model rejects forced tool calls. The prompt tells it to end with `finish`.
- Prompt order for caching: tools, then the system prompt, then the persona, then the add-only history. Never edit earlier turns.
- Server-side refusal fallback on (`fallbacks: "default"`).
- The synthesizer returns a fixed JSON schema (structured outputs, typed with Zod).

### Data model (`packages/db`)

```
Run      id, url, goal, status, created_at, report_json
Persona  id, run_id, name, profile_json, status, outcome, cost_usd
Step     id, persona_id, idx, tool, input_json, result_summary, screenshot_key, at
Issue    id, persona_id, step_id, severity, category, title, detail
```

### Safety

- **Domain allowlist:** agents can't leave the target app.
- **Test accounts only:** credentials are set per run and never shown to the model in plain text where we can avoid it.
- **Payment and checkout URLs blocked** by default.
- **Hard limits per persona:** max steps, max tokens (`task_budget`), and max wall-clock time.

## Milestones

### M0: Foundations ← next
- [ ] pnpm + Turborepo monorepo, TypeScript strict, ESLint/Prettier, Vitest
- [ ] `packages/shared`: Zod schemas for Persona, Step, Issue, Report
- [ ] `apps/demo-buggy`: a tiny app (sign-up → dashboard → create an item) with about 10 **planted, documented bugs**. Examples: a button that only works on double-click, a form error that's hidden off-screen, a modal you can't escape with the keyboard, a mobile layout where the CTA sits under the fold, a misleading label.
- [ ] `demo-buggy/BUGS.md`: the answer key

### M1: One persona from the command line
- [ ] `packages/agent`: Playwright browser + the tools above + Claude tool loop
- [ ] Step log written to JSONL, plus screenshots and a Playwright trace saved locally
- [ ] `pnpm hallway run --url … --goal … --persona impatient-mobile`
- [ ] Output: `issues.json` and a terminal summary
- [ ] **Eval:** run 3 personas against demo-buggy and score recall (planted bugs found / total) and precision. Log cost per persona.

### M2: A cast, in parallel
- [ ] Persona library (about 6 built-in personas) + a custom persona format
- [ ] Orchestrator fan-out (Trigger.dev), concurrency limits, retries
- [ ] Synthesizer: merge duplicate issues across personas, rank them, structured report
- [ ] Postgres + R2 storage

### M3: Dashboard
- [ ] Next.js app: create a run, live grid of personas (Browserbase live view), report page
- [ ] Click an issue → jump to that step's screenshot or replay

### M4: In your workflow
- [ ] Regression mode: re-run the same cast and show only *new* issues
- [ ] Export issues to GitHub
- [ ] CI: run on pull-request preview URLs

## Success metrics

- **Recall on demo-buggy** ≥ 70% by the end of M2
- **Precision** ≥ 80% (agree-with-human on a sample)
- **Cost per persona run:** measure in M1, then set a target
- **Time to report** for a 5-persona run: under 10 minutes

## Open questions

1. What do we test on first after demo-buggy: Tally/Folio, or public sites?
2. Hosted Browserbase from M2, or stay on local/self-hosted Playwright longer?
3. Will personas need memory across runs ("returning user")?
4. Sign-in handling for target apps: test credentials per run vs. a saved signed-in browser state.
