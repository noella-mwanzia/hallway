# First-user test (HW-408)

Phase 4 gate: *someone who has never seen Hallway can start a run from the UI, watch it, and open an issue's replay without touching the CLI.* This needs real people, so it is the owner's. Everything else is ready.

## Setup (10 minutes)

```bash
pnpm install && pnpm build
pnpm db:seed                                  # an example run with a report, so there's an issue to open
pnpm --filter demo-buggy start                # the app the personas will test, on :4100
pnpm --filter web start                       # the dashboard, on :3000
```

Offline (no key) the personas are the explorer stand-in: runs work end to end but report no issues, so for "open an issue's replay" participants use the seeded run, or run with `HALLWAY_LIVE=1 ANTHROPIC_API_KEY=…` exported before `pnpm --filter web start` for real findings (≈ $0.30–$1 per persona).

## Participants

Two people who have never seen Hallway. Ideally one developer and one product/design person. Don't demo it first.

## Script (read aloud, then stay quiet)

> "This is a tool that sends simulated users through a web app and reports problems. Please think aloud. There are no wrong answers; we're testing the tool, not you. I can't help while you work."

Tasks, one at a time:
1. Open http://localhost:3000. Start a test of the app at **http://localhost:4100/** where the users try to **sign up and create a task**. Use any two personas.
2. Watch the run until it finishes. Tell me what each simulated user is doing.
3. Open the report for the example run. Find the most serious problem and show me the moment it happened.

Stop a task after 5 minutes without progress (count it as failed).

## What to record (per participant)

| Task | Done? | Time | Where they got stuck (exact words or screen) | Wrong turns |
|---|---|---|---|---|
| 1 Start a run | | | | |
| 2 Watch it | | | | |
| 3 Issue → replay | | | | |

Also note: anything they said they expected but didn't find; any moment they reached for a terminal.

## Afterwards

- Each blocker found: fix it, or add a ticket (`docs/tickets/`), and note it here.
- The gate is met when both participants complete all three tasks unaided.

## Hallway on Hallway

Run the cast against the dashboard itself (live only; personas need the model):

```bash
HALLWAY_LIVE=1 ANTHROPIC_API_KEY=<key> pnpm hallway run --cast careful-first-timer,keyboard-only,impatient-mobile --remote \
  --url http://localhost:3000/runs/new --goal "Start a test run of http://localhost:4100/ and open its report"
```

(`--remote` uses its own local database; point `DATABASE_URL` at a separate folder so it doesn't collide with the dashboard's PGlite.)
