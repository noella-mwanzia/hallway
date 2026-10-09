import type { ScreencastFrame } from '@hallway/agent';
import { EventEmitter } from 'node:events';
import type { Repo } from '@hallway/db';

/** Latest screencast frame per persona of each run, in this server process (decision 018). */
const g = globalThis as unknown as { __hallwayFrames?: Map<string, ScreencastFrame> };
export const frames: Map<string, ScreencastFrame> = (g.__hallwayFrames ??= new Map());
const ge = globalThis as unknown as { __hallwayRunEvents?: EventEmitter };
/** Emits `run:<id>` whenever a step or issue of that run is recorded. */
export const runEvents: EventEmitter = (ge.__hallwayRunEvents ??=
  new EventEmitter().setMaxListeners(0));

export const frameKey = (runId: string, personaKey: string) => `${runId}/${personaKey}`;

export interface TileStep {
  idx: number;
  tool: string;
  summary: string;
  thought: string | null;
  at: number;
  isError: boolean;
}

export interface TileState {
  key: string;
  name: string;
  status: string;
  outcome: { status: string; reason: string } | null;
  steps: number;
  issues: number;
  last: TileStep | null;
  /** Recent steps, newest last, for the expanded feed. */
  feed: TileStep[];
}

export interface RunState {
  status: string;
  personas: TileState[];
}

export async function runState(
  repo: Repo,
  runId: string,
  feedSize = 40,
): Promise<RunState | undefined> {
  const found = await repo.getRun(runId);
  if (!found) return undefined;
  const issues = await repo.issuesFor(runId);
  const personas = await Promise.all(
    found.personas.map(async (p) => {
      const [rows, count] = await Promise.all([
        repo.recentSteps(p.id, feedSize),
        repo.stepCount(p.id),
      ]);
      const feed = rows.slice(-feedSize).map((s) => ({
        idx: s.idx,
        tool: s.tool,
        summary: s.resultSummary.split('\n')[0] ?? '',
        thought: s.thought,
        // When the step was recorded (its action finished): a tile can't show a step before that.
        at: s.at.getTime() + (s.durationMs ?? 0),
        isError: s.isError,
      }));
      return {
        key: p.personaKey,
        name: p.name,
        status: p.status,
        outcome: p.outcome ? { status: p.outcome.status, reason: p.outcome.reason } : null,
        steps: count,
        issues: issues.filter((i) => i.personaId === p.id).length,
        last: feed.at(-1) ?? null,
        feed,
      };
    }),
  );
  return { status: found.run.status, personas };
}
