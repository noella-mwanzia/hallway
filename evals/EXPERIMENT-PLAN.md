# Persona quality: experiment plan (HW-204)

Goal: reach the Phase 2 gate on demo-buggy, **cast recall ≥ 60% and precision ≥ 80%**, then commit the winning settings. The runs need the live model, so they are the owner's (Rule 1). Everything below is ready to run.

## How to run

With demo-buggy running (`pnpm --filter demo-buggy build && pnpm --filter demo-buggy start`):

```bash
# 1. Baseline + all six variants, 3 repeats each (≈ 7 evals × 6 personas × 2 modes × 3 = 252 persona runs)
HALLWAY_LIVE=1 ANTHROPIC_API_KEY=<key> pnpm hallway experiment --url http://localhost:4100/ --label exp1

# Cheaper first pass: 1 repeat, to rule out clear losers before spending on 3
HALLWAY_LIVE=1 ANTHROPIC_API_KEY=<key> pnpm hallway experiment --url http://localhost:4100/ --label exp0 --repeats 1
```

Each variant writes its own `evals/<date>-<label>-<variant>.md/.json`; `evals/<date>-<label>-experiments.md` puts them side by side with a suggested keep / revert / inconclusive.

**Budget.** A persona run on demo-buggy is estimated at $0.30–$1.00 on the default model. The 1-repeat pass is 84 runs (≈ $25–$85); the full 3-repeat pass is 252 runs (≈ $75–$250). Use `--personas` to narrow a variant to the personas it targets (for example `screenshot-after-navigation` → `impatient-mobile,careful-first-timer`) and `--only` to rerun one variant.

## The experiments (one change each, `experiments/*.yaml`)

| # | Variant | Change | Hypothesis | Watch |
|---|---|---|---|---|
| 1 | `reporting-bar` | Report anything that slowed the persona, even with a workaround | Recall up on minor bugs (late password rules, CTA below the fold) | Precision: clean-mode false positives |
| 2 | `think-aloud` | Say what you expect before each action, compare after | Silent failures (dead sign-up button, Save that discards) found more often | Cost: more output tokens |
| 3 | `snapshot-lean` | Snapshot cap 2500 → 1200 tokens | Cost per run down ≥ 30%, no recall loss on a small app | Recall on the dashboard bugs |
| 4 | `screenshot-after-navigation` | Screenshot on every page change | Visual bugs (off-screen error, CTA below the fold) found more often | Cost: image tokens |
| 5 | `patient-frustration` | 3 retries, 15 steps without progress | More bugs found past the first blocker; more goal success | "Gave up" findings may drop; cost up |
| 6 | `effort-high` | Effort medium → high | Better judgment: precision and recall up | Cost |

## Decision rule

- **Keep** if cast recall rises by more than 2 points, precision stays ≥ 80% (or doesn't fall below baseline if baseline is under 80%), and cost per run rises no more than 20% (unless recall rises 10+ points).
- **Revert** if recall falls by more than 2 points or precision drops below that bar.
- **Inconclusive** otherwise: rerun with more repeats only if the variant is cheap.
- Combine winners one at a time into the baseline (variants that touch the system prompt stack), and re-run the eval after each merge: effects don't always add up.

## Log

Record every experiment here: date, variant, eval files, recall/precision/cost deltas, decision, and the commit that kept it (or "reverted").

| Date | Variant | Δ recall | Δ precision | Δ cost/run | Decision | Commit |
|---|---|---|---|---|---|---|
| | | | | | | |

## Guardrails

- Personas and prompts must never name planted bugs (`packages/agent/test/personas.test.ts` checks persona text; review prompt changes by hand for the same thing).
- The judge uses the default model at effort low in live evals; check `hallway judge-check` first (HW-201, target ≥ 90% agreement) so eval numbers can be trusted.
- If a run's cost per persona rises more than 20%, the eval report flags it (HW-206).
