import {
  createModelClient,
  explorerScript,
  FakeModel,
  startScreencast,
  type ModelClient,
} from '@hallway/agent';
import { Accounts, openDb, Repo, type DbHandle } from '@hallway/db';
import { createLogger, JobRunner, registerTasks } from '@hallway/jobs';
import type { Persona } from '@hallway/shared';
import { artifactStoreFromEnv, type ArtifactStore } from '@hallway/storage';
import { frameKey, frames, runEvents } from './live';

export interface Hallway {
  handle: DbHandle;
  repo: Repo;
  accounts: Accounts;
  store: ArtifactStore;
  runner: JobRunner;
  offline: boolean;
}

/** Rule 1: offline explorer unless HALLWAY_LIVE=1 (and then the live client still needs a key). */
export function modelFor(persona: Persona): ModelClient {
  if (process.env.HALLWAY_LIVE === '1') return createModelClient();
  return new FakeModel(
    explorerScript({ keyboardOnly: persona.constraints.inputMode === 'keyboard_only' }),
  );
}

/**
 * One database handle, artifact store and job runner per server process. Local PGlite is
 * single-process, so the web server owns it and runs jobs in-process (decision 011); with
 * DATABASE_URL pointing at Postgres and JOB_RUNNER=trigger the work moves out.
 */
const g = globalThis as unknown as { __hallway?: Promise<Hallway> };
export function hallway(): Promise<Hallway> {
  g.__hallway ??= (async () => {
    const handle = await openDb();
    await handle.migrate();
    const repo = new Repo(handle.db);
    const store = artifactStoreFromEnv();
    const runner = registerTasks(new JobRunner(), {
      repo,
      store,
      rootDir: process.env.HALLWAY_RUNS_DIR ?? '.hallway/runs',
      modelFor,
      // Structured JSON logs on stdout; errors also go here until Sentry is set up (owner inbox).
      log: createLogger(),
      onRecorded: (runId, key, step) =>
        runEvents.emit(`run:${runId}`, step ? { key, step } : undefined),
      // Live view: keep the latest screencast frame of every persona in memory.
      onPersonaSession: async (runId, personaKey, session) => {
        const key = frameKey(runId, personaKey);
        return startScreencast(session, (f) => frames.set(key, f));
      },
    });
    return {
      handle,
      repo,
      accounts: new Accounts(handle.db),
      store,
      runner,
      offline: process.env.HALLWAY_LIVE !== '1',
    };
  })();
  return g.__hallway;
}
