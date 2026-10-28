import { createModelClient, ModelSynthesizer } from '@hallway/agent';
import { openDb, Repo } from '@hallway/db';
import { artifactStoreFromEnv } from '@hallway/storage';
import { createLogger } from '../observe';
import type { JobDeps } from '../tasks';

/**
 * Dependencies inside a deployed Trigger.dev worker. Never runs in this repo's tests or CI:
 * the task files are written and typechecked but not deployed (decision 011). In a live
 * deployment `createModelClient` still refuses without HALLWAY_LIVE=1 and a key (Rule 1).
 */
let deps: Promise<JobDeps> | undefined;
export function workerDeps(): Promise<JobDeps> {
  deps ??= (async () => {
    const h = await openDb();
    return {
      repo: new Repo(h.db),
      store: artifactStoreFromEnv(),
      rootDir: '/tmp/hallway-runs',
      modelFor: () => createModelClient(),
      synthesizer: new ModelSynthesizer(createModelClient()),
      // JSON logs go to Trigger.dev's log view. Error tracking: add `@sentry/node`, call
      // `Sentry.init({ dsn: process.env.SENTRY_DSN })` and pass `errors: sentryTracker(Sentry)`
      // (owner inbox: accounts).
      log: createLogger(),
    };
  })();
  return deps;
}
