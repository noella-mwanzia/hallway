# API reference

Base URL: your dashboard, e.g. `https://hallway.example.com/api/v1`. JSON in and out.

## Authentication

Create a key under **API keys** (it's shown once; Hallway stores only a hash). Send it on every request:

```
Authorization: Bearer hw_…
```

Keys belong to a workspace and only see that workspace's scenarios and runs. Revoke a key on the same page.

## Start a scenario run

`POST /scenarios/{name}/runs`

```json
{ "vars": { "preview_url": "https://pr-12.example.com" } }
```

`202 Accepted`

```json
{
  "runId": "run-…", "status": "queued",
  "links": {
    "status": "https://…/api/v1/runs/run-…",
    "comparison": "https://…/api/v1/runs/run-…/comparison",
    "report": "https://…/runs/run-…/report",
    "run": "https://…/runs/run-…"
  }
}
```

## Get a run

`GET /runs/{runId}`

```json
{
  "id": "run-…", "status": "running", "scenario": "signup-flow",
  "url": "https://pr-12.example.com/signup", "goal": "Sign up", "costUsd": 0.42,
  "personas": [
    { "id": "keyboard-only", "name": "Keyboard-only user", "status": "done",
      "outcome": { "status": "succeeded", "reason": "…" }, "steps": 23, "issues": 2 }
  ],
  "report": { "summary": "…", "issues": 4 },
  "links": { … }
}
```

`status` is `queued`, `running`, `synthesizing`, `succeeded`, `failed` or `cancelled`. Poll every few seconds; `report` is `null` until the run has one.

## Compare a run with its baseline

`GET /runs/{runId}/comparison`

```json
{
  "runId": "run-…", "scenario": "signup-flow", "baselineRunId": "run-…",
  "counts": { "new": 1, "still_present": 3, "fixed": 2, "dismissed": 0 },
  "entries": [
    { "status": "new", "title": "Submit button can't be reached with Tab", "detail": "…",
      "severity": "major", "category": "accessibility", "route": "/signup",
      "replayUrl": "https://…/runs/run-…/replay/keyboard-only?step=7",
      "screenshotUrl": "https://… (signed, 7 days)" }
  ]
}
```

Entry `status` is `new`, `still_present`, `fixed` or `dismissed` (with the `dismissal` reason). `409` until the run has a report.

## Errors

| Status | Meaning |
|---|---|
| 400 | Bad scenario input (e.g. a template variable is missing). |
| 401 | Missing or invalid API key. |
| 402 | Monthly spending cap reached; the message says when runs resume. |
| 403 | The start URL isn't inside a verified domain. |
| 404 | No such scenario or run in this workspace. |
| 409 | The comparison isn't ready yet. |

Every error body is `{ "error": "…" }` in plain words.

The CLI's `--scenario` mode and the GitHub Action are both thin clients of these three endpoints (`@hallway/cli/api`).
