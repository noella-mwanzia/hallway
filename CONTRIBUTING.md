# Contributing to Hallway

## Rule 1

No live model calls and no paid services during development. Everything runs offline against `FakeModel`. The real client refuses to start unless `HALLWAY_LIVE=1` **and** `ANTHROPIC_API_KEY` are both set, and the test setup blocks every outbound connection except localhost. Don't work around either guard. This is Rule 1.

## Set up (about 2 minutes)

You need Node 22+ (`nvm use` reads `.nvmrc`) and pnpm 9 (`corepack enable` gives you the pinned version).

```bash
git clone https://github.com/noella-mwanzia/hallway.git
cd hallway
pnpm install
pnpm --filter demo-buggy dev
```

Open <http://localhost:4100>. That's Tasklet, the test bench app, with every planted bug on. Add `?clean=1` to any URL for the bug-free version. Log in as `demo@tasklet.test` / `tasklet-demo-1`, or sign up (with the bugs on, the sign-up button needs a double-click: that's bug 1). The bugs are listed in [apps/demo-buggy/BUGS.md](apps/demo-buggy/BUGS.md).

To run the end-to-end tests you also need Playwright's Chromium once: `pnpm --filter demo-buggy exec playwright install chromium`.

## Everyday commands

| Command | Does |
|---|---|
| `pnpm build lint typecheck test` | Everything CI checks except the browser tests |
| `pnpm e2e` | Playwright tests (builds and starts demo-buggy on port 4100) |
| `pnpm --filter @hallway/agent test` | One package's tests |
| `pnpm format` | Prettier over the repo |

## Layout

See [README.md](README.md). Shared config (tsconfig, ESLint, Prettier, Vitest + the network guard) lives in `packages/config`. Workspace packages import each other by name (`@hallway/shared`); tests and typechecking read the TypeScript source directly.

## Tickets

Work is planned in [docs/tickets/](docs/tickets/), one file per phase. For each ticket:

1. Pick the first `todo` ticket whose dependencies are done.
2. Set it to `doing`, build it, and prove each acceptance box with real command output.
3. Tick the boxes, set the status (`done`, `done (offline)` when a live check is queued, `blocked (owner)`), and add a **Notes** section: what was done and how it was checked.

## Commits

- One commit per ticket: `HW-123: <ticket title>`.
- A pre-commit hook (husky + lint-staged) runs Prettier on staged files (ESLint runs in `pnpm lint` and CI). Don't skip it (`--no-verify` is off-limits).
- Branches: `phase-N`, cut from `main`, merged back with `--no-ff` when the phase is approved.
