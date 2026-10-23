# Hallway

**Hallway testing, without the hallway.**

Hallway sends a cast of AI personas through your web app in real browsers. Each one has a goal ("sign up and send your first invoice"), a personality, and real-world constraints: phone screen, slow network, keyboard only, non-English locale. They report every place they got confused, stuck, or gave up, with a replay of the exact moment.

## Getting started

The [guide](docs/guide/README.md) goes from nothing to a usability comment on every pull request: [quick start](docs/guide/quick-start.md), [personas](docs/guide/personas.md), [scenarios and CI](docs/guide/scenarios-and-ci.md), [the GitHub Action](docs/guide/github-action.md), [API](docs/guide/api.md), [safety](docs/guide/safety.md) and [costs](docs/guide/costs.md).

For how it's built: [docs/PLAN.md](docs/PLAN.md) for the phases, [docs/tickets/](docs/tickets/) for the work, and [docs/DECISIONS.md](docs/DECISIONS.md) for why things are the way they are.

## Layout

```
apps/web          Next.js dashboard: start runs, watch personas live, read reports
apps/demo-buggy   Small app with planted bugs, used to measure how good Hallway is
apps/parcel-tracker  Second app under test, for checking the eval generalises
packages/agent    Persona agent: Claude tool loop driving a Playwright browser
packages/cli      `hallway` command: run personas locally, score against the bench
packages/db       Drizzle schema + client (Postgres)
packages/jobs     Jobs (orchestrate, persona.run, synthesize), scenarios, the public API
packages/eval     Answer-key matching, recall/precision, regression diff
packages/storage  Artifact storage: local folder or Cloudflare R2
packages/action   GitHub Action: comment new issues on pull requests
packages/shared   Zod schemas and types shared across everything
packages/config   Shared tsconfig, eslint, prettier
```
