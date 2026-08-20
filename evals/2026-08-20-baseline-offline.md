# Baseline: baseline-offline (2026-08-20)

> **Offline run (FakeModel explorer).** No model was called and nothing was spent. This checks the baseline tooling end to end; it is **not** a quality baseline. The real numbers come from the owner's live run (see `docs/owner-inbox.md`).

- Target: http://localhost:4100/
- Goal: Sign up and create your first task
- Model: OFFLINE · explorer (FakeModel, no model calls)
- Repeats per persona: 3

## Per persona

| Persona | Runs | Succeeded | Gave up | Blocked | Issues (avg) | Cost (avg) | Duration (avg) |
|---|---|---|---|---|---|---|---|
| impatient-mobile | 3 | 0 | 3 | 0 | 0.0 | $0.0338 | 4.9 s |
| keyboard-only | 3 | 0 | 3 | 0 | 0.0 | $0.0339 | 3.9 s |
| careful-first-timer | 3 | 0 | 3 | 0 | 0.0 | $0.0338 | 3.9 s |

## Every run

| Persona | # | Outcome | Issues (b/M/m/n) | Steps | Cost | Duration |
|---|---|---|---|---|---|---|
| impatient-mobile | 1 | gave_up | 0 (0/0/0/0) | 18 | $0.0338 | 5.0 s |
| impatient-mobile | 2 | gave_up | 0 (0/0/0/0) | 18 | $0.0338 | 4.9 s |
| impatient-mobile | 3 | gave_up | 0 (0/0/0/0) | 18 | $0.0338 | 4.9 s |
| keyboard-only | 1 | gave_up | 0 (0/0/0/0) | 18 | $0.0340 | 4.0 s |
| keyboard-only | 2 | gave_up | 0 (0/0/0/0) | 18 | $0.0338 | 3.9 s |
| keyboard-only | 3 | gave_up | 0 (0/0/0/0) | 18 | $0.0340 | 3.9 s |
| careful-first-timer | 1 | gave_up | 0 (0/0/0/0) | 18 | $0.0338 | 3.9 s |
| careful-first-timer | 2 | gave_up | 0 (0/0/0/0) | 18 | $0.0338 | 3.9 s |
| careful-first-timer | 3 | gave_up | 0 (0/0/0/0) | 18 | $0.0339 | 3.9 s |

## Issues reported

None.
