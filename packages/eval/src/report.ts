import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { EvalMetrics, EvalRun } from './metrics';

export const GATE = { recall: 0.6, precision: 0.8 } as const;
export const COST_WARNING_RATIO = 1.2;

export interface EvalFile {
  kind: 'eval';
  date: string;
  label: string;
  app: string;
  goal: string;
  model: string;
  judge: 'heuristic' | 'model';
  offline: boolean;
  metrics: EvalMetrics;
  runs: Omit<EvalRun, 'issues' | 'matches'>[] & { issues?: never }[];
  issues: {
    personaId: string;
    repeat: number;
    mode: string;
    title: string;
    severity: string;
    bugId: string | null;
  }[];
}

export function toEvalFile(
  meta: Omit<EvalFile, 'kind' | 'metrics' | 'runs' | 'issues'>,
  metrics: EvalMetrics,
  runs: EvalRun[],
): EvalFile {
  return {
    kind: 'eval',
    ...meta,
    metrics,
    runs: runs.map(({ issues: _i, matches: _m, ...rest }) => rest),
    issues: runs.flatMap((r) =>
      r.issues.map((i, n) => ({
        personaId: r.personaId,
        repeat: r.repeat,
        mode: r.mode,
        title: i.title,
        severity: i.severity,
        bugId: r.matches[n]?.bug_id ?? null,
      })),
    ),
  } as EvalFile;
}

/** The most recent earlier eval of the same app in `dir` (files are date-prefixed). */
export function findPreviousEval(
  dir: string,
  app: string,
  excludeFile?: string,
): { file: string; data: EvalFile } | undefined {
  if (!existsSync(dir)) return undefined;
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.json') && join(dir, f) !== excludeFile)
    .sort()
    .reverse();
  for (const f of files) {
    try {
      const data = JSON.parse(readFileSync(join(dir, f), 'utf8')) as EvalFile;
      if (data.kind === 'eval' && data.app === app) return { file: f, data };
    } catch {
      // not an eval file
    }
  }
  return undefined;
}

export interface CostWarning {
  personaId: string;
  before: number;
  after: number;
  ratio: number;
}

/** HW-206: cost per persona up by more than 20% against the previous eval. */
export function costWarnings(
  current: EvalMetrics,
  previous: EvalMetrics | undefined,
): CostWarning[] {
  if (!previous) return [];
  const out: CostWarning[] = [];
  for (const p of current.personas) {
    const before = previous.personas.find((x) => x.personaId === p.personaId)?.costPerRun;
    if (before && before > 0 && p.costPerRun > before * COST_WARNING_RATIO) {
      out.push({
        personaId: p.personaId,
        before,
        after: p.costPerRun,
        ratio: p.costPerRun / before,
      });
    }
  }
  return out;
}

const pct = (x: number | null) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);
const usd = (x: number | null) => (x === null ? 'n/a' : `$${x.toFixed(4)}`);
const delta = (a: number | null, b: number | null) =>
  a === null || b === null ? '' : ` (${a >= b ? '+' : ''}${((a - b) * 100).toFixed(1)} pts)`;

/** The latest eval of every app in `dir`, newest file first per app. */
export function latestEvalsByApp(dir: string): Map<string, { file: string; data: EvalFile }> {
  const out = new Map<string, { file: string; data: EvalFile }>();
  if (!existsSync(dir)) return out;
  for (const f of readdirSync(dir)
    .filter((x) => x.endsWith('.json'))
    .sort()
    .reverse()) {
    try {
      const data = JSON.parse(readFileSync(join(dir, f), 'utf8')) as EvalFile;
      if (data.kind === 'eval' && !out.has(data.app)) out.set(data.app, { file: f, data });
    } catch {
      // not an eval file
    }
  }
  return out;
}

export function evalMarkdown(
  file: EvalFile,
  previous?: { file: string; data: EvalFile },
  others: { file: string; data: EvalFile }[] = [],
): string {
  const m = file.metrics;
  const p = previous?.data.metrics;
  const warnings = costWarnings(m, p);
  const recallOk = m.castRecall >= GATE.recall;
  const precisionOk = m.precision !== null && m.precision >= GATE.precision;
  const lines = [
    `# Eval: ${file.label} (${file.date})`,
    '',
    file.offline
      ? "> **Offline run.** The model was a FakeModel stand-in and the judge was the heuristic matcher. Nothing was spent. This checks the eval pipeline; the numbers say nothing about persona quality. Live numbers come from the owner's run (`docs/owner-inbox.md`)."
      : '> Live run.',
    '',
    `- App: ${file.app} · Goal: ${file.goal}`,
    `- Model: ${file.model} · Judge: ${file.judge} · Repeats: ${m.repeats}`,
    previous
      ? `- Compared with: \`${previous.file}\``
      : '- Compared with: (no earlier eval of this app)',
    '',
    '## Gate (Phase 2)',
    '',
    `| Metric | Value | Target | |`,
    `|---|---|---|---|`,
    `| Cast recall | ${pct(m.castRecall)}${delta(m.castRecall, p?.castRecall ?? null)} | ≥ ${pct(GATE.recall)} | ${recallOk ? 'met' : 'not met'} |`,
    `| Precision | ${pct(m.precision)}${delta(m.precision, p?.precision ?? null)} | ≥ ${pct(GATE.precision)} | ${precisionOk ? 'met' : 'not met'} |`,
    '',
    `Issues: ${m.totalIssues} (${m.unmatchedBuggy} unmatched in buggy mode, ${m.falsePositivesClean} in clean mode). Goal success: ${pct(m.goalSuccessBuggy)} buggy, ${pct(m.goalSuccessClean)} clean. Total cost ${usd(m.totalCostUsd)}${file.offline ? ' (simulated, nothing spent)' : ''}, ${usd(m.costPerBugFound)} per bug found.`,
    '',
    ...(warnings.length
      ? [
          '## ⚠ Cost warnings',
          '',
          ...warnings.map(
            (w) =>
              `- **${w.personaId}**: cost per run up ${((w.ratio - 1) * 100).toFixed(0)}% (${usd(w.before)} → ${usd(w.after)}).`,
          ),
          '',
        ]
      : []),
    ...(others.length
      ? [
          '## Other targets (latest eval of each)',
          '',
          '| App | Cast recall | Precision | Live? | File |',
          '|---|---|---|---|---|',
          `| **${file.app}** (this eval) | ${pct(m.castRecall)} | ${pct(m.precision)} | ${file.offline ? 'offline' : 'live'} | |`,
          ...others.map(
            (o) =>
              `| ${o.data.app} | ${pct(o.data.metrics.castRecall)} | ${pct(o.data.metrics.precision)} | ${o.data.offline ? 'offline' : 'live'} | \`${o.file}\` |`,
          ),
          '',
        ]
      : []),
    ...(m.report
      ? [
          `## Synthesized report (${m.report.synthesizer})`,
          '',
          `Recall ${pct(m.report.recall)} · precision ${pct(m.report.precision)} · ${m.report.rawIssuesPerRepeat.toFixed(1)} raw issues → ${m.report.mergedIssuesPerRepeat.toFixed(1)} merged per run · ${m.report.duplicatesLeft} duplicate(s) left unmerged.`,
          '',
        ]
      : []),
    '## Per persona',
    '',
    '| Persona | Recall (expected bugs) | Precision | Success buggy / clean | Issues per run | Cost per run | Time per run |',
    '|---|---|---|---|---|---|---|',
    ...m.personas.map((x) => {
      const before = p?.personas.find((y) => y.personaId === x.personaId);
      return `| ${x.personaId} | ${pct(x.recall)} of ${x.expected.length}${delta(x.recall, before?.recall ?? null)} | ${pct(x.precision)} | ${pct(x.successBuggy)} / ${pct(x.successClean)} | ${x.issuesPerRun.toFixed(1)} | ${usd(x.costPerRun)} | ${x.secondsPerRun.toFixed(0)} s |`;
    }),
    '',
    '## Per bug',
    '',
    `| Bug | Hit rate (personas that should find it) | Found in repeats (of ${m.repeats}) | Found by |`,
    '|---|---|---|---|',
    ...m.bugs.map(
      (b) =>
        `| ${b.bugId} | ${pct(b.hitRateExpected)} | ${b.repeatsFound} | ${b.foundBy.join(', ') || '—'} |`,
    ),
    '',
    '## Issues',
    '',
    ...(file.issues.length
      ? file.issues.map(
          (i) =>
            `- ${i.personaId} #${i.repeat} ${i.mode}: [${i.severity}] ${i.title} → ${i.bugId ?? (i.mode === 'clean' ? 'false positive (clean mode)' : 'no match')}`,
        )
      : ['None.']),
    '',
  ];
  return lines.join('\n');
}

export async function writeEval(
  dir: string,
  file: EvalFile,
): Promise<{ md: string; json: string; previous?: string; warnings: CostWarning[] }> {
  await mkdir(dir, { recursive: true });
  const base = join(dir, `${file.date}-${file.label}`);
  const previous = findPreviousEval(dir, file.app, `${base}.json`);
  await writeFile(`${base}.json`, `${JSON.stringify(file, null, 2)}\n`);
  const others = [...latestEvalsByApp(dir).values()].filter((o) => o.data.app !== file.app);
  await writeFile(`${base}.md`, evalMarkdown(file, previous, others));
  return {
    md: `${base}.md`,
    json: `${base}.json`,
    ...(previous ? { previous: previous.file } : {}),
    warnings: costWarnings(file.metrics, previous?.data.metrics),
  };
}
