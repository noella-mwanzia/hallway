# Quick start

You need Node 22+ and pnpm 9. Everything below works **offline** first (scripted personas, no model, no cost), then you switch on live personas.

## 1. Run the dashboard

```bash
git clone https://github.com/noella-mwanzia/hallway.git && cd hallway
pnpm install
pnpm build
# Local database and artifacts, shared by the seed script and the dashboard:
export DATABASE_URL="$PWD/.hallway/db" ARTIFACTS_DIR="$PWD/.hallway/artifacts"
pnpm db:seed            # creates the database, a demo account and an example run
pnpm --filter web start # http://localhost:3000
```

Sign in with the demo account (`demo@hallway.test` / `hallway-demo-password`) or create your own at **/signup**. Each account gets its own workspace; invite teammates under **Team**.

With those settings everything stays on your machine: an embedded Postgres (PGlite) in `.hallway/db`, artifacts in `.hallway/artifacts`, and jobs run in-process. For a shared deployment see [Running it for a team](#running-it-for-a-team).

## 2. Verify your domain

Hosted runs only visit domains your workspace has proven it owns. Under **Domains**, add `app.example.com` and publish one of:

- a DNS TXT record on `_hallway.app.example.com` with the token shown,
- a file at `https://app.example.com/.well-known/hallway-verify.txt` containing the token, or
- a `<meta name="hallway-verification" content="…">` tag on the home page,

then press **Verify**. Subdomains of a verified domain are covered. (Local targets like `localhost` are allowed only from the CLI or when the server runs with `HALLWAY_ALLOW_LOCAL_TARGETS=1` for local development.)

## 3. Start a run

**New run** → start URL, a goal in plain words ("Sign up and create your first task"), and pick the cast. Press **Start run** and watch every persona's screen, current step and thought live. When they're done you get:

- a **report**: issues merged across personas, ranked by severity, each with evidence from every persona who hit it;
- per-issue **replays**: the video at that moment, the step list and a downloadable Playwright trace;
- **export** of selected issues as Markdown, ready to paste or to open as a GitHub issue.

## 4. Or use the CLI

```bash
pnpm hallway run --url https://app.example.com/ --goal "Sign up" --persona keyboard-only
```

Writes `steps.jsonl`, `issues.json`, screenshots, a trace and a video to `.hallway/runs/<run-id>/`. `--cast default --remote` runs the whole cast through the job runner instead. `pnpm hallway --help` lists every option.

## 5. Switch on live personas

Without a key, personas follow a scripted explorer: good for trying the product, useless for finding real problems. For real runs, set both:

```bash
export HALLWAY_LIVE=1
export ANTHROPIC_API_KEY=…   # your own key
```

Hallway refuses to call the model unless both are set. See [Costs](costs.md) before your first big run.

## Running it for a team

| Variable | What it does |
|---|---|
| `DATABASE_URL` | A Postgres URL (e.g. Neon). Run `pnpm db:migrate` once. Default: local PGlite. |
| `ARTIFACT_STORE=r2` + `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | Screenshots, videos and traces in Cloudflare R2. Default: local folder (`ARTIFACTS_DIR`). |
| `ARTIFACT_SIGNING_SECRET` | Signs artifact links; set a long random value in production. |
| `JOB_RUNNER=trigger` | Run personas on Trigger.dev workers (`packages/jobs/src/trigger`). Default: in-process. |
| `HALLWAY_WEB_URL` | The dashboard's public URL (used in links from the API and the Action). |
| `HALLWAY_ADMIN_EMAILS` | Staff who may open `/admin` (failed runs, cost outliers). |
| `HALLWAY_LIVE`, `ANTHROPIC_API_KEY` | Live personas (above). |

Logs are JSON lines on stdout, each carrying `runId` and `personaKey`.

### Backups

- Local database: `pnpm db:backup [file]` writes the whole database to one `.tar.gz`; `pnpm db:backup --restore <file> <empty folder>` brings it back (then point `DATABASE_URL` at that folder).
- Hosted Postgres: use your provider's point-in-time restore (Neon has it built in), or `pg_dump "$DATABASE_URL" -Fc -f hallway.dump` and `pg_restore -d <new database> hallway.dump`.

Next: [Personas](personas.md).
