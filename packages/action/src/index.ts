import { runAction } from './action';

export * from './action';

// Entry point when run by GitHub Actions (node20). Never runs on import in tests.
if (process.env.GITHUB_ACTIONS === 'true' && process.env.HALLWAY_ACTION_ENTRY !== 'off') {
  runAction(process.env)
    .then((r) => {
      if (r.failed) {
        console.log(`::error::Hallway found new issues at or above the fail-on threshold.`);
        process.exitCode = 1;
      }
    })
    .catch((e: unknown) => {
      console.log(`::error::${e instanceof Error ? e.message : String(e)}`);
      process.exitCode = 1;
    });
}
