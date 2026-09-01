# Eval: eval-offline (2026-08-27)

> **Offline run.** The model was a FakeModel stand-in and the judge was the heuristic matcher. Nothing was spent. This checks the eval pipeline; the numbers say nothing about persona quality. Live numbers come from the owner's run (`docs/owner-inbox.md`).

- App: demo-buggy · Goal: Sign up and create your first task
- Model: OFFLINE · explorer (FakeModel) · Judge: heuristic · Repeats: 1
- Compared with: (no earlier eval of this app)

## Gate (Phase 2)

| Metric | Value | Target | |
|---|---|---|---|
| Cast recall | 0.0% | ≥ 60.0% | not met |
| Precision | n/a | ≥ 80.0% | not met |

Issues: 0 (0 unmatched in buggy mode, 0 in clean mode). Goal success: 0.0% buggy, 0.0% clean. Total cost $0.4157, n/a per bug found.

## Per persona

| Persona | Recall (expected bugs) | Precision | Success buggy / clean | Issues per run | Cost per run | Time per run |
|---|---|---|---|---|---|---|
| careful-first-timer | 0.0% of 6 | n/a | 0.0% / 0.0% | 0.0 | $0.0355 | 8 s |
| impatient-mobile | 0.0% of 3 | n/a | 0.0% / 0.0% | 0.0 | $0.0354 | 9 s |
| keyboard-only | 0.0% of 3 | n/a | 0.0% / 0.0% | 0.0 | $0.0354 | 9 s |
| non-native-speaker | 0.0% of 3 | n/a | 0.0% / 0.0% | 0.0 | $0.0353 | 5 s |
| power-user | 0.0% of 4 | n/a | 0.0% / 0.0% | 0.0 | $0.0353 | 4 s |
| slow-connection | 0.0% of 2 | n/a | 0.0% / 0.0% | 0.0 | $0.0311 | 23 s |

## Per bug

| Bug | Hit rate (personas that should find it) | Found in repeats (of 1) | Found by |
|---|---|---|---|
| double-click-signup | 0.0% | 0 | — |
| late-password-rules | 0.0% | 0 | — |
| offscreen-mobile-error | 0.0% | 0 | — |
| modal-focus-trap | 0.0% | 0 | — |
| unnamed-delete-button | 0.0% | 0 | — |
| save-discards | 0.0% | 0 | — |
| cta-below-fold | 0.0% | 0 | — |
| date-format-locale | 0.0% | 0 | — |
| slow-spinner | 0.0% | 0 | — |
| onboarding-settings-404 | 0.0% | 0 | — |

## Issues

None.
