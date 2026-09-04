import {
  createModelClient,
  HeuristicSynthesizer,
  ModelSynthesizer,
  DEFAULT_RUNS_DIR,
  explorerScript,
  FakeModel,
  listBuiltinPersonas,
  loadPersona,
  type ModelClient,
} from '@hallway/agent';
import { demoBuggyUrls, loadAnswerKey, runEval, toEvalFile, writeEval } from '@hallway/eval';
import { defaultAllowlist, type Persona } from '@hallway/shared';
import { c } from '../output';
import { chooseJudge } from './judge-check';

export interface EvalCommandOptions {
  url: string;
  goal: string;
  personas?: string;
  repeats: number;
  label: string;
  key: string;
  evals: string;
  out?: string;
  maxSteps?: number;
  maxRunCost?: number;
  /** Model for the personas (HW-205: try claude-sonnet-5-5). The judge stays Opus. */
  personaModel?: string;
  /** URL of the bug-free version; defaults to `?clean=1` for demo-buggy, none otherwise. */
  cleanUrl?: string;
  allow?: string[];
  date?: string;
}

export function evalModelFor(env: NodeJS.ProcessEnv = process.env): {
  modelFor: (p: Persona) => ModelClient;
  offline: boolean;
  label: string;
} {
  if (env.HALLWAY_LIVE === '1') {
    createModelClient({ env }); // fail fast without a key
    return {
      modelFor: () => createModelClient({ env }),
      offline: false,
      label: 'LIVE · claude-opus-5-5',
    };
  }
  return {
    modelFor: (p) =>
      new FakeModel(explorerScript({ keyboardOnly: p.constraints.inputMode === 'keyboard_only' })),
    offline: true,
    label: 'OFFLINE · explorer (FakeModel)',
  };
}

export async function evalCommand(
  opts: EvalCommandOptions,
  write: (s: string) => void = (s) => process.stdout.write(`${s}\n`),
) {
  const key = loadAnswerKey(opts.key);
  const personas = opts.personas
    ? opts.personas.split(',').map((id) => loadPersona(id.trim()))
    : listBuiltinPersonas();
  const { modelFor, offline, label } = evalModelFor();
  const judge = chooseJudge();
  const demo = key.app === 'demo-buggy' ? demoBuggyUrls(opts.url) : undefined;
  const buggyUrl = demo?.buggyUrl ?? opts.url;
  const cleanUrl = opts.cleanUrl ?? demo?.cleanUrl ?? null;
  write(
    `${c.bold('Hallway eval')} · ${key.app} · ${personas.length} personas × ${opts.repeats} repeats${cleanUrl ? ' × buggy + clean' : ' (no clean mode)'} · ${label} · judge: ${judge.kind}`,
  );
  if (offline)
    write(
      c.magenta(
        '  Offline mode: numbers check the pipeline only. Set HALLWAY_LIVE=1 and ANTHROPIC_API_KEY for a real eval.',
      ),
    );

  const { runs, metrics } = await runEval({
    buggyUrl,
    cleanUrl,
    goal: opts.goal,
    allowlist: [...new Set([...defaultAllowlist(opts.url), ...(opts.allow ?? [])])],
    personas,
    repeats: opts.repeats,
    key,
    modelFor,
    synthesizer: offline ? new HeuristicSynthesizer() : new ModelSynthesizer(createModelClient()),
    ...(opts.personaModel ? { runOptions: { modelId: opts.personaModel } } : {}),
    judge,
    rootDir: opts.out ?? DEFAULT_RUNS_DIR,
    ...(opts.maxSteps ? { maxSteps: opts.maxSteps } : {}),
    ...(opts.maxRunCost ? { maxRunCostUsd: opts.maxRunCost } : {}),
    onRun: (r) => {
      const found = [...new Set(r.matches.map((m) => m.bug_id).filter(Boolean))];
      write(
        `  #${r.repeat} ${r.mode.padEnd(5)} ${r.personaId.padEnd(20)} ${r.outcome.status.padEnd(9)} ${r.issues.length} issues${found.length ? ` → ${found.join(', ')}` : ''} · $${r.costUsd.toFixed(4)}`,
      );
    },
  });
  const file = toEvalFile(
    {
      date: opts.date ?? new Date().toLocaleDateString('en-CA'),
      label: opts.label,
      app: key.app,
      goal: opts.goal,
      model: opts.personaModel ? `${label.replace('claude-opus-5-5', opts.personaModel)}` : label,
      judge: judge.kind,
      offline,
    },
    metrics,
    runs,
  );
  const written = await writeEval(opts.evals, file);
  const pct = (x: number | null) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);
  write('');
  write(
    `  Cast recall ${pct(metrics.castRecall)} (target ≥ 60%) · precision ${pct(metrics.precision)} (target ≥ 80%) · cost $${metrics.totalCostUsd.toFixed(4)}`,
  );
  for (const w of written.warnings)
    write(
      c.yellow(
        `  ⚠ ${w.personaId}: cost per run up ${((w.ratio - 1) * 100).toFixed(0)}% vs ${written.previous}`,
      ),
    );
  write(
    `  Wrote ${written.md} and ${written.json}${written.previous ? ` (compared with ${written.previous})` : ''}`,
  );
  return { metrics, written };
}
