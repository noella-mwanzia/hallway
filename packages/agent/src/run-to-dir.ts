import { join } from 'node:path';
import type { Persona, RunConfig } from '@hallway/shared';
import {
  newRunId,
  runPersona,
  type PersonaRunResult,
  type RunObserver,
  type RunPersonaOptions,
} from './agent';
import { JsonlRunRecorder } from './recorder';
import { DirScreenshotSink } from './tools';

export const DEFAULT_RUNS_DIR = '.hallway/runs';

export interface RunToDirOptions
  extends Omit<RunPersonaOptions, 'artifactsDir' | 'screenshots' | 'observer'> {
  rootDir?: string;
  runId?: string;
  observer?: RunObserver;
}

/** Runs one persona and records everything under `<rootDir>/<runId>/<personaId>/`. */
export async function runPersonaToDir(
  opts: RunToDirOptions,
): Promise<{ result: PersonaRunResult; dir: string; runId: string }> {
  const runId = opts.runId ?? newRunId();
  const recorder = new JsonlRunRecorder(
    opts.rootDir ?? DEFAULT_RUNS_DIR,
    runId,
    opts.persona as Persona,
    opts.config as RunConfig,
  );
  await recorder.start();
  const observer: RunObserver = {
    onStep: async (s) => {
      await recorder.onStep(s);
      await opts.observer?.onStep?.(s);
    },
    onIssue: (i) => opts.observer?.onIssue?.(i),
    onTurn: (t) => opts.observer?.onTurn?.(t),
    onLog: (l) => opts.observer?.onLog?.(l),
  };
  const result = await runPersona({
    ...opts,
    artifactsDir: recorder.dir,
    screenshots: new DirScreenshotSink(recorder.dir),
    observer,
  });
  await recorder.finish(result);
  return { result, dir: recorder.dir, runId };
}

export const personaRunDir = (rootDir: string, runId: string, personaId: string) =>
  join(rootDir, runId, personaId);
