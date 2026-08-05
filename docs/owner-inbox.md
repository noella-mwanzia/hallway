# Owner inbox

Everything that needs the owner, collected here so they're only contacted once, at the end. The owner answers inline (or just does the step) whenever convenient.

## Finish checklist

*(Written when all work is done: live checks first, then accounts, then launch.)*

## Live checks to run

Commands the owner runs with their own API key (`HALLWAY_LIVE=1`). Each one says which ticket or gate it closes and roughly what it costs.

*(none yet)*

## Accounts to create

*(none yet)*

## Decided for you

Choices made during the build. Change any you disagree with.

*(none yet)*

## Other

- **CI on a pull request (HW-002).** This was checked locally and on the `main` push only. When convenient: open a throwaway PR that adds `export const broken: number = 'x';` to `packages/shared/src/index.ts`, confirm the `CI` check fails, then close it. Free (GitHub Actions minutes on a private repo; one run is about 2 minutes).
