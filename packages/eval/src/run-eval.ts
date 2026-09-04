import { newRunId, type ModelClient, type Synthesizer } from '@hallway/agent';
import { RunConfig, type AnswerKey, type Persona } from '@hallway/shared';
import { runCast, type RunCastOptions } from './cast';
import { matchIssues, type Judge } from './matcher';
import {
  computeMetrics,
  type EvalMetrics,
  type EvalMode,
  type EvalRun,
  type ReportMetrics,
} from './metrics';
import type { Issue, MergedIssue } from '@hallway/shared';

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
  /** Also synthesize each buggy cast run and score the merged report (HW-305). */
  synthesizer?: Synthesizer;
}

/** A merged issue as a reportable Issue, so the matcher can score it like a raw one. */
export function mergedAsIssue(m: MergedIssue, raw: readonly Issue[]): Issue {
  const first = raw.find((i) => i.id === m.evidence[0]?.issueId);
  return {
    id: m.id,
    personaId: m.personas[0]!,
    stepIdx: m.evidence[0]?.stepIdx ?? 0,
    severity: m.severity,
    category: m.category,
    title: m.title,
    detail: m.detail,
    ...(first?.url ? { url: first.url } : {}),
  };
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
  const reportScores: {
    raw: number;
    merged: number;
    matched: number;
    bugs: number;
    duplicates: number;
  }[] = [];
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
      if (mode === 'buggy' && opts.synthesizer) {
        const raw = members.flatMap((m) => m.result?.issues ?? []);
        const report = await opts.synthesizer.synthesize({
          goal: opts.goal,
          personas: members.map((m) => ({
            personaId: m.persona.id,
            name: m.persona.name,
            outcome: m.outcome,
            steps: m.result?.steps.length ?? 0,
            costUsd: m.costUsd,
          })),
          issues: raw,
        });
        const matches = await matchIssues(
          report.issues.map((mi) => ({ issue: mergedAsIssue(mi, raw) })),
          opts.key,
          opts.judge,
        );
        const bugIds = matches.map((x) => x.bug_id).filter((b): b is string => b !== null);
        reportScores.push({
          raw: raw.length,
          merged: report.issues.length,
          matched: bugIds.length,
          bugs: new Set(bugIds).size,
          duplicates: bugIds.length - new Set(bugIds).size,
        });
      }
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
  const metrics = computeMetrics(runs, opts.key, opts.personas);
  if (reportScores.length) {
    const mean = (xs: number[]) => xs.reduce((a, c) => a + c, 0) / xs.length;
    const merged = reportScores.reduce((n, r) => n + r.merged, 0);
    const matched = reportScores.reduce((n, r) => n + r.matched, 0);
    const report: ReportMetrics = {
      synthesizer: opts.synthesizer!.kind,
      recall: mean(reportScores.map((r) => r.bugs / opts.key.bugs.length)),
      precision: merged === 0 ? null : matched / merged,
      rawIssuesPerRepeat: mean(reportScores.map((r) => r.raw)),
      mergedIssuesPerRepeat: mean(reportScores.map((r) => r.merged)),
      duplicatesLeft: reportScores.reduce((n, r) => n + r.duplicates, 0),
    };
    metrics.report = report;
  }
  return { runs, metrics, runId };
}
