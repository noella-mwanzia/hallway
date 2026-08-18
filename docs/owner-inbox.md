# Owner inbox

Everything that needs the owner, collected here so they're only contacted once, at the end. The owner answers inline (or just does the step) whenever convenient.

## Finish checklist

*(Written when all work is done: live checks first, then accounts, then launch.)*

## Live checks to run

Commands the owner runs with their own API key (`HALLWAY_LIVE=1`). Each one says which ticket or gate it closes and roughly what it costs.

1. **HW-104: one live persona run on clean demo-buggy.** Checks the real model completes the flow and that cache reads appear from turn 2. The command arrives with the CLI (HW-108) and is written out in full under HW-108 below. Expect roughly 15–30 turns, about $0.30–$1.00 on the default model.

## Accounts to create

*(none yet)*

## Decided for you

Choices made during the build. Change any you disagree with.

- **Open question 4, sign-in for target apps:** test credentials per run (typed by a tool, never shown to the model, redacted everywhere) plus an optional saved `storageState`. DECISIONS.md 014.

## Other

- **CI on a pull request (HW-002).** This was checked locally and on the `main` push only. When convenient: open a throwaway PR that adds `export const broken: number = 'x';` to `packages/shared/src/index.ts`, confirm the `CI` check fails, then close it. Free (GitHub Actions minutes on a private repo; one run is about 2 minutes).
