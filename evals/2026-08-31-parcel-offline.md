# Eval: parcel-offline (2026-08-31)

> **Offline run.** The model was a FakeModel stand-in and the judge was the heuristic matcher. Nothing was spent. This checks the eval pipeline; the numbers say nothing about persona quality. Live numbers come from the owner's run (`docs/owner-inbox.md`).

- App: parcel-tracker · Goal: Track parcel PX1234567 and move the delivery to another day
- Model: OFFLINE · explorer (FakeModel) · Judge: heuristic · Repeats: 1
- Compared with: (no earlier eval of this app)

## Gate (Phase 2)

| Metric | Value | Target | |
|---|---|---|---|
| Cast recall | 0.0% | ≥ 60.0% | not met |
| Precision | n/a | ≥ 80.0% | not met |

Issues: 0 (0 unmatched in buggy mode, 0 in clean mode). Goal success: 0.0% buggy, 0.0% clean. Total cost $0.3131 (simulated, nothing spent), n/a per bug found.

## Other targets (latest eval of each)

| App | Cast recall | Precision | Live? | File |
|---|---|---|---|---|
| **parcel-tracker** (this eval) | 0.0% | n/a | offline | |
| demo-buggy | 0.0% | n/a | offline | `2026-08-27-eval-offline.json` |

## Per persona

| Persona | Recall (expected bugs) | Precision | Success buggy / clean | Issues per run | Cost per run | Time per run |
|---|---|---|---|---|---|---|
| careful-first-timer | 0.0% of 7 | n/a | 0.0% / 0.0% | 0.0 | $0.0262 | 3 s |
| impatient-mobile | 0.0% of 4 | n/a | 0.0% / 0.0% | 0.0 | $0.0262 | 4 s |
| keyboard-only | 0.0% of 2 | n/a | 0.0% / 0.0% | 0.0 | $0.0262 | 3 s |
| non-native-speaker | 0.0% of 3 | n/a | 0.0% / 0.0% | 0.0 | $0.0261 | 3 s |
| power-user | 0.0% of 3 | n/a | 0.0% / 0.0% | 0.0 | $0.0260 | 3 s |
| slow-connection | 0.0% of 1 | n/a | 0.0% / 0.0% | 0.0 | $0.0259 | 15 s |

## Per bug

| Bug | Hit rate (personas that should find it) | Found in repeats (of 1) | Found by |
|---|---|---|---|
| tracking-format | 0.0% | 0 | — |
| low-contrast-continue | 0.0% | 0 | — |
| unlabelled-time-select | 0.0% | 0 | — |
| tiny-radio-targets | 0.0% | 0 | — |
| error-title-on-success | 0.0% | 0 | — |
| help-leaves-site | 0.0% | 0 | — |
| unexplained-disabled-submit | 0.0% | 0 | — |
| utc-times | 0.0% | 0 | — |

## Issues

None.
