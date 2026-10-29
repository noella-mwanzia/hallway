# Hallway

**Hallway testing, without the hallway.**

Hallway sends a cast of AI personas through your web app in real browsers: on a phone, on slow 3G, keyboard only, in another language. Each one tries to reach a goal ("sign up and create your first task") the way that person would, and reports every place they got stuck, with a replay of the moment.

![Six personas working through a demo app at once, each in its own live tile](apps/web/public/landing/live-grid.png)

## What you get

- **Constraints that are enforced, not just described.** A mobile persona gets a phone screen and touch, a keyboard-only persona can't click, and a slow-connection persona waits like your users do.
- **One ranked report.** Issues are merged across personas and ranked by severity. Each comes with every persona's evidence, the steps that led there, a video and a Playwright trace.
- **Only what's new, on every pull request.** Save a scenario and set a baseline, and the GitHub Action comments only the issues a PR introduced.
- **Safe by construction.** Personas can't leave your verified domain, open payment pages or see your test passwords, and spending caps apply per persona, per run and per month. These rules are enforced outside the model and covered by tests.

![The report for a three-persona run: outcomes per persona, then issues ranked by severity with each persona's evidence](docs/images/report.png)

| Before: on a phone, the log-in error is off-screen | After: the error is where you can see it |
|---|---|
| <img src="apps/web/public/landing/login-before.png" width="260" alt="Phone log-in form after a wrong password, with no error visible"> | <img src="apps/web/public/landing/login-after.png" width="260" alt="The same form showing the wrong-password message"> |

## Try it

```bash
pnpm install && pnpm build
export DATABASE_URL="$PWD/.hallway/db" ARTIFACTS_DIR="$PWD/.hallway/artifacts"
pnpm db:seed && pnpm --filter web start   # http://localhost:3000 · demo@hallway.test / hallway-demo-password
```

Everything runs offline with scripted personas until you set `HALLWAY_LIVE=1` and `ANTHROPIC_API_KEY`. From the CLI:

```bash
pnpm hallway run --url https://staging.example.com/ --goal "Sign up" --persona keyboard-only
```

**[Read the guide →](docs/guide/README.md)** It covers quick start, personas, scenarios and CI, the GitHub Action, the API, the safety model and costs.

## Layout

```
apps/web             Next.js dashboard: start runs, watch live, read reports
apps/demo-buggy      Test app with 10 planted bugs and an answer key (the bench)
apps/parcel-tracker  Second test app, to check the eval generalises
packages/agent       Persona agent: Claude tool loop driving Playwright
packages/jobs        Orchestration, scenarios, regression diff, public API
packages/eval        Recall and precision against answer keys
packages/cli         `hallway` command        packages/action   GitHub Action
packages/db          Drizzle + Postgres/PGlite  packages/storage  Local or R2 artifacts
packages/shared      Zod schemas               packages/config   tsconfig, eslint, prettier
```

How it was built: [plan](docs/PLAN.md), [tickets](docs/tickets/), [decisions](docs/DECISIONS.md), [final review](docs/reviews/final.md).
