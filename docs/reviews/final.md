# Hallway: final review

**2026-10-28 · phases 0–6**

## Where it stands

Every phase, 0 through 6, is **approved** and merged into `main`. There are 51 tickets: **33 done, 16 done (offline), 2 blocked (owner), 0 cut.** Nothing called a model, used a key, created an account or spent money (Rule 1). All model behaviour in tests runs on FakeModel, and every check that needs the real model is built, verified offline and queued for you.

What exists, all tested:

- **Persona agent.** A Claude tool loop drives Playwright, with snapshot refs, constraints the browser actually enforces (viewport, touch, keyboard-only, throttling, locale), frustration rules, and limits on steps, time, tokens and dollars. The safety guards cover a DNS-level allowlist plus a hop-by-hop redirect guard, payment blocking, credential redaction, and a popup and network block.
- **Test bench.** Two apps with answer keys, demo-buggy (10 bugs) and Parcelly (8 issues), plus an eval for recall and precision with a judge check and an experiment harness.
- **Orchestration.** Parallel personas through a job runner, with Trigger.dev task files written but not deployed. Postgres/PGlite storage, local or R2 artifacts, and a synthesizer that merges issues across personas.
- **Dashboard.** Live grid with screencast, ranked report, replays with video and trace, export to GitHub, and a persona editor.
- **Workflow.** Saved scenarios, baselines with a new/fixed/still-present diff and dismissals, a public API with keys, CLI `--scenario --fail-on`, and a GitHub Action that keeps one comment per scenario.
- **Launch hardening.**
  - First-party accounts with workspaces and invites, and tenancy isolation proven at every layer.
  - Domain verification, and spending caps per persona, run and month.
  - A safety suite with a hostile prompt-injection page, plus structured logs and a staff admin view.
  - The guide, a landing page and terms, a security pass, and database backup and restore.

## What matters most next

1. **Find out if it's actually good.** Every quality claim is unproven until the live evals run. The launch gate is **recall ≥ 70%** on demo-buggy (Finish checklist, steps 1–6). If it falls short, the experiment harness and plan (`evals/EXPERIMENT-PLAN.md`) are ready.
2. **Put it in front of people.** The two blocked tickets are both humans: the HW-408 first-user test and the HW-608 outside user. Plan on fixing what they trip on.
3. **Deploy with the hosted pieces.** The Neon, R2, Trigger.dev and Sentry code paths have only run against local stand-ins.

## Things worth knowing

- **Real problems found by the tests, not by luck.** These include:
  - the port-redirect allowlist gap (HW-604);
  - the seed and dashboard using different database folders (HW-606);
  - three auth issues: throttling, the production signing default and an open redirect (HW-608);
  - several CI-only flakes, each hardened rather than retried away.
- **The live-view latency check** failed on GitHub's slow runners for several rounds before logging the spread exposed a real UI bug. The run page's periodic refresh could step a tile back to an older step. Now fixed, CI is green with the slowest update at 262 ms, and the 2 s bound is unchanged. See the Phase 5 review addendum.
- **Choices made for you** are listed under "Decided for you" in the owner inbox: plain CSS, a self-hosted live view, first-party auth, Parcelly as the second target, and the default persona model until Sonnet proves itself. Each one is easy to reverse.

Start with the **Finish checklist** at the top of `docs/owner-inbox.md`.
