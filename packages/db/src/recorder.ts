import type { Issue, PersonaOutcome, Step, Usage } from '@hallway/shared';
import type { Repo } from './repo';

/** Structural copy of the agent's RunRecorder, so `db` doesn't depend on `agent`. */
export interface PersonaResultLike {
  outcome: PersonaOutcome;
  usage: Usage;
}

/**
 * Writes one persona's run to Postgres as it happens: the persona row goes `running` at start,
 * every step and issue is inserted the moment it's recorded (the dashboard follows along),
 * and the outcome, usage and artifact keys land at the end.
 */
export class PostgresRunRecorder {
  constructor(
    private readonly repo: Repo,
    private readonly runId: string,
    private readonly personaRowId: string,
  ) {}

  async start(): Promise<void> {
    await this.repo.startPersona(this.personaRowId);
  }

  async onStep(step: Step): Promise<void> {
    await this.repo.insertStep(this.personaRowId, step);
  }

  async onIssue(issue: Issue): Promise<void> {
    await this.repo.insertIssue(this.runId, this.personaRowId, issue);
  }

  async finish(
    result: PersonaResultLike,
    keys: { trace?: string; video?: string } = {},
  ): Promise<void> {
    await this.repo.finishPersona(this.personaRowId, {
      outcome: result.outcome,
      usage: result.usage,
      ...(keys.trace ? { traceKey: keys.trace } : {}),
      ...(keys.video ? { videoKey: keys.video } : {}),
    });
    await this.repo.addRunCost(this.runId);
  }

  async fail(error: string): Promise<void> {
    await this.repo.failPersona(this.personaRowId, error);
    await this.repo.addRunCost(this.runId);
  }
}
