import { newRunId, type ModelClient } from '@hallway/agent';
import { RunConfig, type AnswerKey, type Persona } from '@hallway/shared';
import { runCast, type RunCastOptions } from './cast';
import { matchIssues, type Judge } from './matcher';
import { computeMetrics, type EvalMetrics, type EvalMode, type EvalRun } from './metrics';

export interface RunEvalOptions {
  /** Start URL with the planted bugs on. */
  buggyUrl: string;
  /** Same app with bugs off, to count false positives. Null skips clean runs (targets without a clean mode). */
  cleanUrl: string | null;
  goal: string;
  allowlist: string[];
  personas: readonly Persona[];
  repeats: number;
  key: AnswerKey;
  modelFor: (persona: Persona) => ModelClient;
  runOptions?: RunCastOptions['runOptions'];
  judge: Judge;
  rootDir: string;
  maxSteps?: number;
  maxRunCostUsd?: number;
  onRun?: (run: EvalRun) => void;
}

/** For demo-buggy: `?bugs=on` and `?clean=1` on the same start URL. */
export function demoBuggyUrls(url: string): { buggyUrl: string; cleanUrl: string } {
  const b = new URL(url);
  b.searchParams.set('bugs', 'on');
  const c = new URL(url);
  c.searchParams.set('clean', '1');
  return { buggyUrl: b.href, cleanUrl: c.href };
}

export async function runEval(
  opts: RunEvalOptions,
): Promise<{ runs: EvalRun[]; metrics: EvalMetrics; runId: string }> {
  const runId = newRunId();
  const runs: EvalRun[] = [];
  const modes: [EvalMode, string][] = [['buggy', opts.buggyUrl]];
  if (opts.cleanUrl) modes.push(['clean', opts.cleanUrl]);
  for (let repeat = 1; repeat <= opts.repeats; repeat++) {
    for (const [mode, url] of modes) {
      const config = RunConfig.parse({
        url,
        goal: opts.goal,
        allowlist: opts.allowlist,
        ...(opts.maxSteps ? { limits: { maxSteps: opts.maxSteps } } : {}),
      });
      const { members } = await runCast({
        personas: opts.personas,
        config,
        modelFor: opts.modelFor,
        ...(opts.runOptions ? { runOptions: opts.runOptions } : {}),
        rootDir: opts.rootDir,
        runId: `${runId}-r${repeat}-${mode}`,
        ...(opts.maxRunCostUsd !== undefined ? { maxRunCostUsd: opts.maxRunCostUsd } : {}),
      });
      for (const m of members) {
        const issues = m.result?.issues ?? [];
        const steps = m.result?.steps ?? [];
        const matches =
          mode === 'buggy'
            ? await matchIssues(
                issues.map((issue) => ({
                  issue,
                  ...(steps[issue.stepIdx] ? { step: steps[issue.stepIdx]! } : {}),
                })),
                opts.key,
                opts.judge,
              )
            : // In clean mode there are no bugs, so every issue is a false positive by definition.
              issues.map((i) => ({
                bug_id: null,
                confidence: 1,
                rationale: 'Clean mode: no planted bugs.',
                issueId: i.id,
                personaId: i.personaId,
                judge: opts.judge.kind,
                candidates: [],
              }));
        const run: EvalRun = {
          personaId: m.persona.id,
          repeat,
          mode,
          outcome: m.outcome,
          issues,
          matches,
          costUsd: m.costUsd,
          durationMs: m.durationMs,
          ...(m.dir ? { dir: m.dir } : {}),
        };
        runs.push(run);
        opts.onRun?.(run);
      }
    }
  }
  return { runs, metrics: computeMetrics(runs, opts.key, opts.personas), runId };
}
