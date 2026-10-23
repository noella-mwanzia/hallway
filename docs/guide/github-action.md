# The GitHub Action

Runs a scenario against each pull request's preview deployment and posts **one** comment with only the new issues (with screenshots and replay links). Pushing again updates the same comment.

## Set up (once per repository)

1. In Hallway: verify your app's domain, create a scenario whose start URL uses `{{preview_url}}`, run it once against production and press **Use this run as the baseline** on that run.
2. **API keys → Create key**. Copy the `hw_…` key (shown once).
3. In GitHub: **Settings → Secrets and variables → Actions → New repository secret**: `HALLWAY_API_KEY`.
4. Add `.github/workflows/hallway.yml`:

```yaml
name: Hallway
on:
  deployment_status:          # Vercel and most preview hosts send this
permissions:
  pull-requests: write
  issues: write
  contents: read
jobs:
  hallway:
    if: github.event.deployment_status.state == 'success'
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: noella-mwanzia/hallway/packages/action@main
        with:
          scenario: signup-flow
          api-url: https://hallway.example.com
          api-key: ${{ secrets.HALLWAY_API_KEY }}
          fail-on: major
```

Open a pull request. When the preview is ready, the check runs and the comment appears.

## Inputs and outputs

| Input | Required | |
|---|---|---|
| `scenario` | yes | Saved scenario name. |
| `api-url` | yes | Your Hallway dashboard URL. |
| `api-key` | yes | `${{ secrets.HALLWAY_API_KEY }}`. |
| `preview-url` | no | Read from the Vercel `deployment_status` event; set it for other hosts (e.g. on `pull_request` with your host's preview URL). |
| `fail-on` | no | `none` (default), `nit`, `minor`, `major`, `blocker`: fail the check on a new issue at least this severe. |
| `github-token` | no | Defaults to the workflow token. |

Outputs: `run-id`, `new-issues`.

## The comment

A headline with the number of new issues and how many are still present or fixed, then each new issue as a collapsible entry: severity, title and page, what happened, the screenshot and a link to the replay at that exact step. It ends with a link to the full report and each persona's outcome. A hidden marker (`<!-- hallway:scenario=signup-flow -->`) lets later pushes edit the comment instead of adding new ones; two scenarios on one PR get one comment each.

## Troubleshooting

- **402**: the workspace hit its monthly spending cap ([Costs](costs.md)).
- **403**: the preview URL isn't inside a verified domain.
- **"Not a pull request"**: the deployment wasn't linked to an open PR; the run still happens and the check shows the counts.
