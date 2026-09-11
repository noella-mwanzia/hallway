import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  Issue,
  PersonaRunRecord,
  Step,
  Usage,
  type Persona,
  type RunConfig,
} from '@hallway/shared';
import type { PersonaRunResult, RunObserver } from '../agent';

/**
 * Receives a persona run as it happens. The JSONL recorder (here) writes files; the Postgres
 * recorder (Phase 3) writes rows. Steps are recorded as they happen, not at the end.
 */
export interface RunRecorder extends RunObserver {
  start(): Promise<void>;
  finish(
    result: PersonaRunResult,
    artifactKeys?: { trace?: string; video?: string },
  ): Promise<void>;
}

/** Writes `.hallway/runs/<runId>/<personaId>/`: steps.jsonl, issues.json, usage.json, result.json, transcript.json. */
export class JsonlRunRecorder implements RunRecorder {
  readonly dir: string;
  private writes: Promise<unknown> = Promise.resolve();

  constructor(
    rootDir: string,
    readonly runId: string,
    private readonly persona: Persona,
    private readonly config: RunConfig,
  ) {
    this.dir = join(rootDir, runId, persona.id);
  }

  static personaDir(rootDir: string, runId: string, personaId: string): string {
    return join(rootDir, runId, personaId);
  }

  async start(): Promise<void> {
    await mkdir(join(this.dir, 'screenshots'), { recursive: true });
    await writeFile(join(this.dir, 'steps.jsonl'), '');
  }

  onStep(step: Step): Promise<void> {
    const line = `${JSON.stringify(Step.parse(step))}\n`;
    // Keep lines in order even if steps arrive faster than the disk.
    this.writes = this.writes.then(() => appendFile(join(this.dir, 'steps.jsonl'), line));
    return this.writes.then(() => undefined);
  }

  async finish(result: PersonaRunResult): Promise<void> {
    await this.writes;
    const issues = result.issues.map((i) => Issue.parse(i));
    const usage = Usage.parse(result.usage);
    const record = PersonaRunRecord.parse({
      runId: this.runId,
      personaId: this.persona.id,
      personaName: this.persona.name,
      url: this.config.url,
      goal: this.config.goal,
      outcome: result.outcome,
      startedAt: result.startedAt,
      endedAt: result.endedAt,
      durationMs: Math.max(0, Date.parse(result.endedAt) - Date.parse(result.startedAt)),
      stepCount: result.steps.length,
      issueCount: issues.length,
      costUsd: usage.costUsd,
      files: {
        steps: 'steps.jsonl',
        issues: 'issues.json',
        usage: 'usage.json',
        transcript: 'transcript.json',
        ...(result.artifacts.tracePath ? { trace: 'trace.zip' } : {}),
        ...(result.artifacts.videoPath ? { video: 'video.webm' } : {}),
      },
    });
    const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
    await Promise.all([
      writeFile(join(this.dir, 'issues.json'), json(issues)),
      writeFile(join(this.dir, 'usage.json'), json(usage)),
      writeFile(join(this.dir, 'transcript.json'), json(result.transcript)),
      writeFile(join(this.dir, 'result.json'), json(record)),
    ]);
  }
}
