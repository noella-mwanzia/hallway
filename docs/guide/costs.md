# Costs

Hallway itself is free to run yourself. Live personas use your Anthropic API key, billed by Anthropic per token.

## What a run costs

Each persona turn is one model call; a persona usually takes 15–30 turns. Prompt caching means most of each turn's input is a cheap cache read. Rough guide with the default model ($4 / $20 per million input / output tokens, cache reads $0.20):

| | Typical |
|---|---|
| One persona, one goal | $0.30–$1.00 |
| The default cast (6 personas) | $2–$6 |
| Report synthesis | a few cents |

Personas can run on Claude Sonnet 5.5 for about half the price (`--persona-model claude-sonnet-5-5` in evals); check the quality difference on your app first.

Pass `--verbose` to the CLI to see tokens, cache reads and cost per turn. Every run's cost is on its page and in the API (`costUsd`).

## Caps

Three layers, all enforced by Hallway, not by the model:

1. **Per persona**: `maxCostUsd` (default $2). The persona stops `blocked: budget` when it would go over.
2. **Per run**: the workspace's run cap (default $10), split across the cast so a big parallel run can't overshoot.
3. **Per month**: the workspace's monthly cap (default $50). Once this month's spend reaches it, new runs are refused with a message saying how much was spent and when runs resume (the API answers **402**); queued runs don't start.

Owners change the caps under **Usage**, which also shows runs, persona-minutes and dollars per day for the last 30 days.

## Running it yourself

Infrastructure for a small team fits in free tiers: Postgres (e.g. Neon), object storage (e.g. Cloudflare R2), and a job runner (e.g. Trigger.dev) or just the dashboard's in-process runner. Browser time is the main compute cost: about one CPU per running persona.
