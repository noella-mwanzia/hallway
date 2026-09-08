# Load check (HW-307): offline timing, 2026-09-08

> **Offline.** Personas were the FakeModel explorer (no model calls, nothing spent), so these times show Hallway's own overhead (browsers, database, job runner, uploads), not real persona runs. The gate numbers (5 personas < 10 minutes on deployed Trigger.dev) need the owner's live run: `docs/owner-inbox.md`, live check 9.

## Setup

- `pnpm hallway run --remote --cast <ids> --url http://localhost:4100/` against built demo-buggy (all bugs on), on this machine (macOS, local).
- In-process job runner (the Trigger.dev stand-in), `persona.run` concurrency 5; PGlite on disk; local artifact store.
- 10 personas = the 6 built-ins + copies of 4 of them with different ids (only 6 built-ins exist).

## Results

| Cast | Wall time | Simulated cost | Status |
|---|---|---|---|
| 5 personas | 9 s | $0.17 | succeeded, report written |
| 10 personas | 34 s | $0.34 | succeeded, report written |

## Bottlenecks seen, and what they mean for live runs

1. **The slowest persona sets the run time.** `slow-connection` runs on emulated slow 3G (2 s latency per request); its pages alone take 15–20 s even with no model. Live, every persona's time is dominated by model turns (each turn is a model call, about 15–30 turns per persona), so expect minutes per persona and the run time ≈ the slowest persona.
2. **Concurrency limit 5 → waves.** With 10 personas the second five start only as the first finish, roughly doubling the run time. On Trigger.dev, raise the `personas` queue limit (and the machine size) for 10-persona casts, or accept two waves.
3. **Browser start-up** is about 1 s per persona and runs in parallel: not a bottleneck.
4. **Database and uploads**: step inserts and artifact uploads didn't show up in the timings; with Neon over the network, each step is one round trip. Fine at this scale, worth batching if casts grow large.

## Live template (owner fills in)

| Cast | Wall time | Cost | Slowest persona | Notes |
|---|---|---|---|---|
| 5 personas | | | | |
| 10 personas | | | | |
