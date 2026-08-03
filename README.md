# Hallway

**Hallway testing, without the hallway.**

Hallway sends a cast of AI personas through your web app in real browsers. Each one has a goal ("sign up and send your first invoice"), a personality, and real-world constraints: phone screen, slow network, keyboard only, non-English locale. They report every place they got confused, stuck, or gave up, with a replay of the exact moment.

## Status

Planning. See [docs/PLAN.md](docs/PLAN.md) for the phases, [docs/tickets/](docs/tickets/) for the work, and [docs/DECISIONS.md](docs/DECISIONS.md) for why things are the way they are.

## Layout (planned)

```
apps/web          Next.js dashboard: start runs, watch personas live, read reports
apps/demo-buggy   Small app with planted bugs, used to measure how good Hallway is
packages/agent    Persona agent: Claude tool loop driving a Playwright browser
packages/cli      `hallway` command: run personas locally, score against the bench
packages/db       Drizzle schema + client (Postgres)
packages/jobs     Trigger.dev tasks: orchestrate, persona.run, synthesize
packages/shared   Zod schemas and types shared across everything
packages/config   Shared tsconfig, eslint, prettier
```
