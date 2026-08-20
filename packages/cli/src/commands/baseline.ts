import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_RUNS_DIR, loadPersona, newRunId, runPersonaToDir } from '@hallway/agent';
import type { PersonaOutcome, Severity } from '@hallway/shared';
import { buildConfig, chooseModel } from './run';

export interface BaselineOptions {
  url: string;
  goal: string;
  personas: string[];
  repeats: number;
  label: string;
  evalsDir: string;
  out?: string;
  maxSteps?: number;
  date?: string;
}

export interface BaselineRow {
  persona: string;
  repeat: number;
  outcome: PersonaOutcome;
  issues: number;
  bySeverity: Record<Severity, number>;
  issueTitles: string[];
  steps: number;
  costUsd: number;
  durationMs: number;
  dir: string;
}

/** Runs each persona `repeats` times, one after another, and writes evals/<date>-<label>.{md,json}. */
export async function baselineCommand(
  opts: BaselineOptions,
  log: (s: string) => void = (s) => process.stdout.write(`${s}\n`),
) {
  const runId = newRunId();
  const rows: BaselineRow[] = [];
  let offline = true;
  let modelLabel = '';
  for (const id of opts.personas) {
    const persona = loadPersona(id);
    for (let r = 1; r <= opts.repeats; r++) {
      const runOpts = {
        url: opts.url,
        goal: opts.goal,
        persona: id,
        ...(opts.maxSteps ? { maxSteps: opts.maxSteps } : {}),
      };
      const chosen = chooseModel(runOpts, persona);
      offline = chosen.offline;
      modelLabel = chosen.label;
      const t = Date.now();
      const { result, dir } = await runPersonaToDir({
        config: buildConfig(runOpts),
        persona,
        model: chosen.model,
        rootDir: opts.out ?? DEFAULT_RUNS_DIR,
        runId: `${runId}-r${r}`,
      });
      const count = (s: Severity) => result.issues.filter((i) => i.severity === s).length;
      rows.push({
        persona: id,
        repeat: r,
        outcome: result.outcome,
        issues: result.issues.length,
        bySeverity: {
          blocker: count('blocker'),
          major: count('major'),
          minor: count('minor'),
          nit: count('nit'),
        },
        issueTitles: result.issues.map((i) => `[${i.severity}] ${i.title}`),
        steps: result.steps.length,
        costUsd: result.usage.costUsd,
        durationMs: Date.now() - t,
        dir,
      });
      log(
        `${id} #${r}: ${result.outcome.status}, ${result.issues.length} issues, $${result.usage.costUsd.toFixed(4)}, ${((Date.now() - t) / 1000).toFixed(1)} s`,
      );
    }
  }
  const date = opts.date ?? new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD
  const base = join(opts.evalsDir, `${date}-${opts.label}`);
  await mkdir(opts.evalsDir, { recursive: true });
  const meta = {
    date,
    label: opts.label,
    url: opts.url,
    goal: opts.goal,
    repeats: opts.repeats,
    model: modelLabel,
    offline,
  };
  await writeFile(`${base}.json`, `${JSON.stringify({ ...meta, rows }, null, 2)}\n`);
  await writeFile(`${base}.md`, baselineMarkdown(meta, rows));
  return { rows, files: [`${base}.md`, `${base}.json`] };
}

export function baselineMarkdown(
  meta: {
    date: string;
    label: string;
    url: string;
    goal: string;
    repeats: number;
    model: string;
    offline: boolean;
  },
  rows: BaselineRow[],
): string {
  const personas = [...new Set(rows.map((r) => r.persona))];
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const lines = [
    `# Baseline: ${meta.label} (${meta.date})`,
    '',
    meta.offline
      ? "> **Offline run (FakeModel explorer).** No model was called and nothing was spent. This checks the baseline tooling end to end; it is **not** a quality baseline. The real numbers come from the owner's live run (see `docs/owner-inbox.md`)."
      : '> Live run.',
    '',
    `- Target: ${meta.url}`,
    `- Goal: ${meta.goal}`,
    `- Model: ${meta.model}`,
    `- Repeats per persona: ${meta.repeats}`,
    '',
    '## Per persona',
    '',
    '| Persona | Runs | Succeeded | Gave up | Blocked | Issues (avg) | Cost (avg) | Duration (avg) |',
    '|---|---|---|---|---|---|---|---|',
    ...personas.map((p) => {
      const rs = rows.filter((r) => r.persona === p);
      const n = (s: string) => rs.filter((r) => r.outcome.status === s).length;
      return `| ${p} | ${rs.length} | ${n('succeeded')} | ${n('gave_up')} | ${n('blocked')} | ${avg(rs.map((r) => r.issues)).toFixed(1)} | $${avg(rs.map((r) => r.costUsd)).toFixed(4)} | ${(avg(rs.map((r) => r.durationMs)) / 1000).toFixed(1)} s |`;
    }),
    '',
    '## Every run',
    '',
    '| Persona | # | Outcome | Issues (b/M/m/n) | Steps | Cost | Duration |',
    '|---|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| ${r.persona} | ${r.repeat} | ${r.outcome.status}${r.outcome.blockedBy ? ` (${r.outcome.blockedBy})` : ''} | ${r.issues} (${r.bySeverity.blocker}/${r.bySeverity.major}/${r.bySeverity.minor}/${r.bySeverity.nit}) | ${r.steps} | $${r.costUsd.toFixed(4)} | ${(r.durationMs / 1000).toFixed(1)} s |`,
    ),
    '',
    '## Issues reported',
    '',
    ...rows.flatMap((r) =>
      r.issueTitles.length ? [`- ${r.persona} #${r.repeat}: ${r.issueTitles.join('; ')}`] : [],
    ),
    ...(rows.every((r) => r.issueTitles.length === 0) ? ['None.'] : []),
    '',
  ];
  return lines.join('\n');
}
