import {
  runPersonaToDir,
  type ModelClient,
  type PersonaRunResult,
  type RunObserver,
  type RunPersonaOptions,
} from '@hallway/agent';
import { RunConfig, type Persona, type PersonaOutcome } from '@hallway/shared';

export interface CastMemberResult {
  persona: Persona;
  outcome: PersonaOutcome;
  /** Undefined when the persona never started (the run's budget was already spent). */
  result?: PersonaRunResult;
  dir?: string;
  costUsd: number;
  durationMs: number;
}

export interface RunCastOptions {
  personas: readonly Persona[];
  config: RunConfig;
  modelFor: (persona: Persona) => ModelClient;
  /** Extra options for every persona run (experiment variants: effort, system prompt, snapshot size). */
  runOptions?: Pick<RunPersonaOptions, 'effort' | 'systemPrompt' | 'snapshotOptions' | 'modelId'>;
  rootDir: string;
  runId: string;
  /** Dollar cap for the whole cast run. Each persona also keeps its own cap (config.limits.maxCostUsd). */
  maxRunCostUsd?: number;
  observerFor?: (persona: Persona) => RunObserver;
}

/**
 * Runs the personas one after another under a shared dollar cap. A persona never gets more than
 * what's left of the run's budget; once it's spent, the rest end `blocked: budget` without starting.
 */
export async function runCast(
  opts: RunCastOptions,
): Promise<{ members: CastMemberResult[]; spentUsd: number }> {
  const members: CastMemberResult[] = [];
  let spent = 0;
  for (const persona of opts.personas) {
    const remaining = opts.maxRunCostUsd === undefined ? Infinity : opts.maxRunCostUsd - spent;
    if (remaining <= 0) {
      members.push({
        persona,
        outcome: {
          status: 'blocked',
          blockedBy: 'budget',
          reason: `Not started: the run's $${opts.maxRunCostUsd!.toFixed(2)} budget was already spent.`,
        },
        costUsd: 0,
        durationMs: 0,
      });
      continue;
    }
    const config = RunConfig.parse({
      ...opts.config,
      limits: {
        ...opts.config.limits,
        maxCostUsd: Math.min(opts.config.limits.maxCostUsd, remaining),
      },
    });
    const t = Date.now();
    const { result, dir } = await runPersonaToDir({
      config,
      persona,
      model: opts.modelFor(persona),
      ...opts.runOptions,
      rootDir: opts.rootDir,
      runId: opts.runId,
      ...(opts.observerFor ? { observer: opts.observerFor(persona) } : {}),
    });
    spent += result.usage.costUsd;
    members.push({
      persona,
      outcome: result.outcome,
      result,
      dir,
      costUsd: result.usage.costUsd,
      durationMs: Date.now() - t,
    });
  }
  return { members, spentUsd: Math.round(spent * 1e6) / 1e6 };
}
