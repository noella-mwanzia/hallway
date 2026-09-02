import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Persona, RunConfig } from '@hallway/shared';
import type { ArtifactStore } from '@hallway/storage';
import {
  newRunId,
  runPersona,
  type PersonaRunResult,
  type RunObserver,
  type RunPersonaOptions,
} from './agent';
import { JsonlRunRecorder, type RunRecorder } from './recorder';
import { DirScreenshotSink, StoreScreenshotSink } from './tools';

export const DEFAULT_RUNS_DIR = '.hallway/runs';

export interface RunToDirOptions
  extends Omit<RunPersonaOptions, 'artifactsDir' | 'screenshots' | 'observer'> {
  rootDir?: string;
  runId?: string;
  observer?: RunObserver;
  /**
   * Where screenshots, the trace and the video end up (local folder or R2). Without it they stay
   * in the run folder. Keys: `runs/<runId>/<personaId>/…`.
   */
  store?: ArtifactStore;
  /** Extra recorders that see the run as it happens (e.g. the Postgres recorder, HW-303). */
  recorders?: RunRecorder[];
}

export interface ArtifactKeys {
  trace?: string;
  video?: string;
}

/** Runs one persona and records everything under `<rootDir>/<runId>/<personaId>/`. */
export async function runPersonaToDir(
  opts: RunToDirOptions,
): Promise<{ result: PersonaRunResult; dir: string; runId: string; artifactKeys: ArtifactKeys }> {
  const runId = opts.runId ?? newRunId();
  const persona = opts.persona as Persona;
  const recorder = new JsonlRunRecorder(
    opts.rootDir ?? DEFAULT_RUNS_DIR,
    runId,
    persona,
    opts.config as RunConfig,
  );
  const recorders: RunRecorder[] = [recorder, ...(opts.recorders ?? [])];
  for (const r of recorders) await r.start();
  const prefix = `runs/${runId}/${persona.id}`;
  const observer: RunObserver = {
    onStep: async (s) => {
      for (const r of recorders) await r.onStep?.(s);
      await opts.observer?.onStep?.(s);
    },
    onIssue: async (i) => {
      for (const r of recorders) await r.onIssue?.(i);
      await opts.observer?.onIssue?.(i);
    },
    onTurn: (t) => opts.observer?.onTurn?.(t),
    onLog: (l) => opts.observer?.onLog?.(l),
  };
  const result = await runPersona({
    ...opts,
    artifactsDir: recorder.dir,
    screenshots: opts.store
      ? new StoreScreenshotSink(opts.store, prefix)
      : new DirScreenshotSink(recorder.dir),
    observer,
  });
  const artifactKeys: ArtifactKeys = {};
  if (opts.store) {
    for (const [name, path, type] of [
      ['trace', result.artifacts.tracePath, 'application/zip'],
      ['video', result.artifacts.videoPath, 'video/webm'],
    ] as const) {
      if (!path) continue;
      const key = `${prefix}/${name === 'trace' ? 'trace.zip' : 'video.webm'}`;
      await opts.store.put(key, await readFile(path), type);
      artifactKeys[name] = key;
    }
  }
  for (const r of recorders) await r.finish(result, artifactKeys);
  return { result, dir: recorder.dir, runId, artifactKeys };
}

export const personaRunDir = (rootDir: string, runId: string, personaId: string) =>
  join(rootDir, runId, personaId);
