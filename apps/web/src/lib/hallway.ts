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

/**
 * The offline explorer "thinks" this long per turn (HALLWAY_OFFLINE_THINK_MS, default 750 ms).
 * A real model turn takes seconds, during which the browser sits idle; with no pause at all the
 * stand-in keeps every browser busy non-stop, a load no live run produces. 750 ms is still several
 * times faster than a real turn, and it makes the offline live view watchable.
 */
const OFFLINE_THINK_MS = Number(process.env.HALLWAY_OFFLINE_THINK_MS ?? 750);

/** Rule 1: offline explorer unless HALLWAY_LIVE=1 (and then the live client still needs a key). */
export function modelFor(persona: Persona): ModelClient {
  if (process.env.HALLWAY_LIVE === '1') return createModelClient();
  const explore = explorerScript({
    keyboardOnly: persona.constraints.inputMode === 'keyboard_only',
  });
  return new FakeModel(async (ctx) => {
    if (OFFLINE_THINK_MS > 0) await new Promise((r) => setTimeout(r, OFFLINE_THINK_MS));
    return explore(ctx);
  });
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
