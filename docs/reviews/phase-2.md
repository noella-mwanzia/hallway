# Phase 2 review: Test bench and persona quality

**Date:** 2026-08-31 · **Branch:** `phase-2` (cut from `main` after the Phase 1 merge)

## How it was checked

From a fresh clone of `phase-2`: `pnpm install --frozen-lockfile`, then `pnpm turbo run build lint typecheck test e2e` → **36/36 tasks successful** in 78 s. Tests: `@hallway/shared` 48, `@hallway/agent` 84, `@hallway/eval` 18, `@hallway/cli` 10, `demo-buggy` 11, `parcel-tracker` 7; Playwright 20. The commands were also run by hand offline: `hallway eval` on both targets, `hallway experiment` (baseline + 2 variants), `hallway judge-check`.

## Gate

> `pnpm hallway eval` scores recall, precision and cost per persona against the answer key. The built-in cast reaches **≥ 60% recall and ≥ 80% precision** on demo-buggy, and the results are logged in `evals/`.

| Gate item | Verdict |
|---|---|
| `hallway eval` scores recall, precision and cost per persona against the answer key | **Met.** One command; metrics checked against hand-computed numbers and an end-to-end scripted run with exact expected values (`packages/eval/test/metrics.test.ts`, `run-eval.test.ts`). |
| The built-in cast reaches ≥ 60% recall and ≥ 80% precision on demo-buggy | **Met offline (live check queued).** This needs the real model; under Rule 1 the numbers are the owner's (inbox items 4, 5). Offline evals show 0% recall by construction (the explorer stand-in never reports issues), so they prove the pipeline only. |
| Results are logged in `evals/` | **Met.** `evals/2026-08-27-eval-offline.*`, `…-parcel-offline.*`, `…-baseline-offline.*`, `EXPERIMENT-PLAN.md`; every file says whether it is offline. |

The quality bar itself is unproven until the owner's runs. That's the main risk going forward, and it can't be retired offline.

## Tickets

| Ticket | Status | Review |
|---|---|---|
| HW-201 Issue matcher | done (offline) | Location-first candidates, then a judge. The heuristic judge was **measured, not tuned**: 35/40 on the hand labels, never a wrong bug. Pinned as a floor, not dressed up to 90%. LLM-judge agreement is inbox item 3. |
| HW-202 `hallway eval` | done | Cast recall (the gate number), precision with clean-mode false positives, per-persona recall against what the key expects of each, per-bug hit rates, cost per bug, comparison with the previous eval. |
| HW-203 Persona library v1 | done | Six personas; every planted bug expected by at least one; persona text leak-checked. |
| HW-204 Prompt/tool iteration | done (offline) | Six one-change variants with hypotheses, a command that tabulates them against a baseline, and a written plan with budget and decision rule. The iteration itself (and so "winning settings committed") is the owner's. |
| HW-205 Cheaper model | done (offline) | `--persona-model` with the judge kept on the default model; the decision rule is written down (DECISIONS 015) so the numbers decide. |
| HW-206 Cost guardrails | done | Per-persona and per-run caps end `blocked: budget` cleanly; >20% cost-per-persona drift is flagged in the report and CLI. |
| HW-207 Second target | done (offline) | Parcelly, framework-free, with its own key written before tuning; reports show every target side by side. Running the cast on it found a real crash (popup navigation), now fixed and tested. |

Also in this phase: the run-1 flake was found (`browser.test.ts`, a fire-and-forget page restore racing the next navigation; 1 in 8 full runs) and fixed. Afterwards 10/10 full forced runs were green on a clean clone. A stray committed `tsconfig.tsbuildinfo` was untracked.

## Risks

- **Quality is unmeasured.** Recall/precision on the real model may well miss the gate on the first live eval; the experiment tooling and plan exist for exactly that, but the iteration loop needs the owner's runs and money (inbox 4–7, about $70–$300 in all).
- **Judge trust.** Eval numbers are only as good as the matcher. Run `judge-check` (inbox 3) before trusting a live eval; if the LLM judge is below 90%, fix the judge prompt first.
- **Builder knows the bugs.** The same agent planted the bugs, wrote the personas and wrote the prompts. Mitigations: persona leak check, Parcelly's key written before tuning, and variants that change behaviour generally, not per bug. The owner should still skim any prompt change for bug-specific hints.
- **CI time** was 3 min 14 s at the last push and has grown since (eval and Parcelly tests). Watched on this push.

## Addendum: GitHub CI on the merge

The CI run of the merged `main` (45723334363) failed on the same redirect test: on the slower Linux runner the failed load, the `requestfailed` event and Chrome's error page arrived in an order the first fix didn't cover, so `waitForRestore()` returned before a restore had started and the page was still on `chrome-error://`. Fixed on `phase-2`: the restore starts from whichever event comes last, and `waitForRestore()` itself waits (up to 3 s) while the page is on an error page left by a recorded block, starting the restore if no event did. Checked with 5 sequential runs of the browser and tool tests and 12 runs under 4× parallel load, all green. Also made `@hallway/config/vitest`'s type declaration self-contained (several Vite copies from optional peers broke typechecking). Re-pushed.

## Verdict

**Go.** Every Phase 2 ticket is done or done (offline) with its live check queued in `docs/owner-inbox.md`. The gate is met offline, with its numbers owner-only. Merge `phase-2` into `main` with `--no-ff`, push `main`, then cut `phase-3`.
