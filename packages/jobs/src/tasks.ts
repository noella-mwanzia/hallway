import {
  HeuristicSynthesizer,
  runPersonaToDir,
  type BrowserSession,
  type ModelClient,
  type Synthesizer,
} from '@hallway/agent';
import { PostgresRunRecorder, type Repo } from '@hallway/db';
import type { Persona, Step } from '@hallway/shared';
import type { ArtifactStore } from '@hallway/storage';
import { assertWithinMonthlyCap, CapError, personaCap } from './caps';
import { createLogger, logErrorTracker, type ErrorTracker, type Logger } from './observe';
import { InfraError, type JobRunner } from './runner';

export interface JobDeps {
  repo: Repo;
  store?: ArtifactStore;
  /** Local folder for each persona's working files (trace, video before upload, JSONL log). */
  rootDir: string;
  modelFor: (persona: Persona) => ModelClient;
  synthesizer?: Synthesizer;
  /** Live view: called when a persona's browser is up; return a stop function. */
  onPersonaSession?: (
    runId: string,
    personaKey: string,
    session: BrowserSession,
  ) => Promise<(() => Promise<void>) | void>;
  /**
   * Live view hook (it pushes instead of polling): called with the step just before each step is
   * written, and without one right after each step or issue is written.
   */
  onRecorded?: (runId: string, personaKey: string, step?: Step) => void;
  /** Structured logs (HW-605); records carry runId/personaKey. Default: none. */
  log?: Logger;
  /** Error tracking (Sentry once configured). Default: `error` records in `log`. */
  errors?: ErrorTracker;
}

const silent = createLogger(() => undefined);
function observe(deps: JobDeps, fields: { runId: string; personaKey?: string }) {
  const log = (deps.log ?? silent).child(fields);
  return { log, errors: deps.errors ?? logErrorTracker(log) };
}

export interface OrchestratePayload {
  runId: string;
}
export interface PersonaRunPayload {
  runId: string;
  personaKey: string;
}

/** Fans out persona.run for every cast member, then run.synthesize. One persona failing doesn't fail the run. */
export async function orchestrateRun(
  deps: JobDeps,
  runner: JobRunner,
  { runId }: OrchestratePayload,
): Promise<{ status: 'succeeded' | 'failed'; failedPersonas: string[] }> {
  const found = await deps.repo.getRun(runId);
  if (!found) throw new Error(`Run ${runId} not found.`);
  const { log, errors } = observe(deps, { runId });
  log.info('run started', {
    workspaceId: found.run.workspaceId,
    personas: found.personas.map((p) => p.personaKey),
  });
  try {
    await assertWithinMonthlyCap(deps.repo, found.run.workspaceId);
  } catch (e) {
    if (!(e instanceof CapError)) throw e;
    log.warn('run refused: monthly cap', { error: e.message });
    await deps.repo.setRunStatus(runId, 'failed', { error: e.message });
    return { status: 'failed', failedPersonas: found.personas.map((p) => p.personaKey) };
  }
  await deps.repo.setRunStatus(runId, 'running');
  const settled = await Promise.allSettled(
    found.personas.map((p) =>
      runner.trigger('persona.run', {
        runId,
        personaKey: p.personaKey,
      } satisfies PersonaRunPayload),
    ),
  );
  const failedPersonas: string[] = [];
  for (const [i, s] of settled.entries()) {
    if (s.status === 'rejected') {
      const p = found.personas[i]!;
      failedPersonas.push(p.personaKey);
      errors.captureException(s.reason, { runId, personaKey: p.personaKey });
      await deps.repo.failPersona(
        p.id,
        s.reason instanceof Error ? s.reason.message : String(s.reason),
      );
    }
  }
  await deps.repo.addRunCost(runId);
  if (failedPersonas.length === found.personas.length) {
    log.error('run failed: every persona failed', { failedPersonas });
    await deps.repo.setRunStatus(runId, 'failed', { error: 'Every persona failed to run.' });
    return { status: 'failed', failedPersonas };
  }
  await deps.repo.setRunStatus(runId, 'synthesizing');
  try {
    await runner.trigger('run.synthesize', { runId } satisfies OrchestratePayload);
  } catch (e) {
    errors.captureException(e, { runId, stage: 'synthesize' });
    await deps.repo.setRunStatus(runId, 'failed', {
      error: `Synthesis failed: ${e instanceof Error ? e.message : String(e)}`,
    });
    return { status: 'failed', failedPersonas };
  }
  await deps.repo.setRunStatus(runId, 'succeeded');
  log.info('run finished', { status: 'succeeded', failedPersonas });
  return { status: 'succeeded', failedPersonas };
}

/** Runs one persona and records it as it happens. Anything thrown here is infrastructure (retryable). */
export async function personaRun(
  deps: JobDeps,
  { runId, personaKey }: PersonaRunPayload,
  attempt = 1,
): Promise<void> {
  const found = await deps.repo.getRun(runId);
  const row = await deps.repo.personaFor(runId, personaKey);
  if (!found || !row) throw new Error(`Persona ${personaKey} of run ${runId} not found.`);
  const { log, errors } = observe(deps, { runId, personaKey });
  if (attempt > 1) await deps.repo.resetPersona(row.id);
  const recorder = new PostgresRunRecorder(deps.repo, runId, row.id);
  // Spending caps (HW-603): this persona's share of the run cap and of the month's remainder.
  let budget;
  try {
    budget = await assertWithinMonthlyCap(deps.repo, found.run.workspaceId);
  } catch (e) {
    if (!(e instanceof CapError)) throw e;
    log.warn('persona blocked: monthly cap', { error: e.message });
    await deps.repo.startPersona(row.id);
    await deps.repo.finishPersona(row.id, {
      outcome: { status: 'blocked', blockedBy: 'budget', reason: e.message },
      usage: {
        model: 'none',
        turns: 0,
        inputTokens: 0,
        outputTokens: 0,
        cacheReadInputTokens: 0,
        cacheCreationInputTokens: 0,
        costUsd: 0,
      },
    });
    return;
  }
  const config = {
    ...found.run.config,
    limits: {
      ...found.run.config.limits,
      maxCostUsd: personaCap(
        found.run.config.limits.maxCostUsd,
        found.personas.length,
        budget.runCap,
        budget.remaining,
      ),
    },
  };
  log.info('persona started', { attempt, maxCostUsd: config.limits.maxCostUsd });
  try {
    const { result } = await runPersonaToDir({
      config,
      persona: row.profile,
      model: deps.modelFor(row.profile),
      runId,
      rootDir: deps.rootDir,
      ...(deps.store ? { store: deps.store } : {}),
      // Live watchers get each step before the database write (the live view shouldn't wait on
      // it); the observer below fires after the write, so database readers see the step.
      recorders: [
        deps.onRecorded
          ? Object.assign(Object.create(recorder) as PostgresRunRecorder, {
              onStep: async (s: Step) => {
                deps.onRecorded!(runId, personaKey, s);
                await recorder.onStep(s);
              },
            })
          : recorder,
      ],
      ...(deps.onRecorded
        ? {
            observer: {
              onStep: () => deps.onRecorded!(runId, personaKey),
              onIssue: () => deps.onRecorded!(runId, personaKey),
            },
          }
        : {}),
      ...(deps.onPersonaSession
        ? {
            onSession: (session: BrowserSession) =>
              deps.onPersonaSession!(runId, personaKey, session),
          }
        : {}),
    });
    log.info('persona finished', {
      outcome: result.outcome.status,
      ...('reason' in result.outcome ? { reason: result.outcome.reason } : {}),
      steps: result.steps.length,
      issues: result.issues.length,
      costUsd: result.usage.costUsd,
    });
  } catch (e) {
    errors.captureException(e, { runId, personaKey, attempt });
    // The agent turns every model/browser problem into an outcome; reaching here means the
    // machinery itself failed (browser launch, database, storage).
    throw new InfraError(
      `persona.run ${personaKey}: ${e instanceof Error ? e.message : String(e)}`,
      e,
    );
  }
}

export async function synthesizeRun(deps: JobDeps, { runId }: OrchestratePayload): Promise<void> {
  const found = await deps.repo.getRun(runId);
  if (!found) throw new Error(`Run ${runId} not found.`);
  const issues = await deps.repo.runIssues(runId);
  const personas = await Promise.all(
    found.personas.map(async (p) => ({
      personaId: p.personaKey,
      name: p.name,
      outcome: p.outcome ?? {
        status: 'blocked' as const,
        blockedBy: 'error' as const,
        reason: p.error ?? 'Did not finish.',
      },
      steps: await deps.repo.stepCount(p.id),
      costUsd: p.costUsd,
    })),
  );
  const report = await (deps.synthesizer ?? new HeuristicSynthesizer()).synthesize({
    goal: found.run.goal,
    personas,
    issues,
  });
  await deps.repo.setReport(runId, report);
}

/** Wires the three tasks into a runner. `personaMaxDurationMs` should exceed the persona wall-clock limit. */
export function registerTasks(
  runner: JobRunner,
  deps: JobDeps,
  opts: { personaMaxDurationMs?: number; personaMaxAttempts?: number } = {},
): JobRunner {
  return runner
    .register<OrchestratePayload, unknown>('run.orchestrate', (p, ctx) =>
      orchestrateRun(deps, ctx.runner, p),
    )
    .register<PersonaRunPayload, void>(
      'persona.run',
      (p, ctx) => personaRun(deps, p, ctx.attempt),
      {
        maxDurationMs: () => opts.personaMaxDurationMs ?? 15 * 60_000,
        maxAttempts: opts.personaMaxAttempts ?? 3,
      },
    )
    .register<OrchestratePayload, void>('run.synthesize', (p) => synthesizeRun(deps, p));
}
