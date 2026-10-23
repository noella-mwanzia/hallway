# Personas

A persona is a person with a goal, a personality and real constraints. The constraints are **enforced by the browser**, not just described: a mobile persona gets a phone viewport and touch, a keyboard-only persona can't click, a slow-connection persona gets throttled network.

## The built-in cast

| id | Who |
|---|---|
| `impatient-mobile` | On a phone, in a hurry; skims and gives up quickly. |
| `keyboard-only` | No mouse; tabs through everything and notices what can't be reached. |
| `careful-first-timer` | Reads every word; confused by jargon and unclear labels. |
| `non-native-speaker` | Different locale and language; trips on idioms and formats. |
| `slow-connection` | Slow 3G; notices missing loading states and timeouts. |
| `power-user` | Fast, uses shortcuts, tries edge cases. |

`--cast default` (CLI) or the default selection (dashboard) runs all of them.

## Writing your own

In the dashboard: **Personas → New persona**, a form that checks the persona as you type. Or as a YAML file:

```yaml
id: busy-accountant            # lower-case slug, unique in your workspace
name: Busy accountant          # shown in reports
summary: Does month-end close on a laptop between meetings.
personality: |                 # 20–4000 characters of prose; this goes into the prompt
  You're an accountant who uses this app once a month under time pressure. You know your
  domain deeply but you're not technical. You read labels literally, and you lose patience
  with anything that makes you re-enter data.
constraints:
  viewport: { width: 1366, height: 768 }   # 320–3840 × 480–2160
  isMobile: false
  network: 4g                  # unthrottled | 4g | 3g | slow-3g
  locale: en-GB                # Accept-Language and navigator.language
  timezone: Europe/London
  inputMode: mouse             # mouse | touch | keyboard_only
frustration:
  maxRetriesPerAction: 2       # retries of a failing action before moving on
  giveUpAfterStepsWithoutProgress: 8
```

```bash
pnpm hallway run --url https://app.example.com/ --goal "Close March" --persona ./busy-accountant.yaml
```

**Describe the person, not your app.** Don't name the bugs you hope they'll find; a persona tuned to known problems stops finding new ones.

## What a persona reports

Each issue has a severity (`blocker`, `major`, `minor`, `nit`), a category (`functional`, `usability`, `accessibility`, `visual`, `copy`, `performance`), what they tried, what they expected and what happened, plus the step and a screenshot. Every persona ends with an outcome: `succeeded`, `failed` (couldn't do it), `gave_up`, or `blocked` (by a limit, the budget, or an error).

Next: [Scenarios and CI](scenarios-and-ci.md).
