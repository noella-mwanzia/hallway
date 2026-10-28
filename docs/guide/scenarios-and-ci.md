# Scenarios and CI

A **scenario** is a saved run you'll repeat: start URL, goal, cast, extra allowed domains and limits, under a name. Scenarios are what CI runs.

## Create one

**Scenarios → New scenario.** Fields:

- **Name**: a slug, e.g. `signup-flow`. CI refers to it by this name.
- **URL**: may contain template variables, e.g. `{{preview_url}}/signup`. Values come from the API call (`vars`) or the Action (`preview-url` fills `preview_url`).
- **Goal**, **personas**, optional **extra allowed domains** (the start URL's host is always allowed) and **max steps per persona**.

A run's start URL must sit inside one of your [verified domains](quick-start.md#2-verify-your-domain) (preview hosts like `*.vercel.app` need the project's own domain, or verify the preview domain).

## Baselines: only what's new

Each scenario can have a **baseline run**: usually a run against your main branch. Open a finished run of the scenario and press **Use this run as the baseline**.

Every later run of the scenario is compared with it. Each issue is matched to the baseline by route, wording and kind (with a tiebreaker for close calls) and listed as:

- **new**: not in the baseline. This is what CI comments.
- **fixed**: in the baseline, gone now.
- **still present**: in both.
- **dismissed**: you dismissed it earlier (see below).

Matching is one-to-one, so one old issue can't hide two new ones. Without a baseline, everything is new.

**Dismiss** an issue you won't fix (with a reason): it stays out of future comments for that scenario.

## Run a scenario

- Dashboard: **Scenarios → Run now**.
- CLI (through the API, needs an [API key](api.md#authentication)):

  ```bash
  export HALLWAY_API_KEY=hw_…
  pnpm hallway run --scenario signup-flow --var preview_url=https://pr-12.example.com \
    --api-url https://hallway.example.com --fail-on major
  ```

  Prints the comparison and exits 1 when a new issue is at least as severe as `--fail-on`.
- On every pull request: [the GitHub Action](github-action.md).

Next: [The GitHub Action](github-action.md).
