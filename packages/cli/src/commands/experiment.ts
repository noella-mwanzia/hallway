import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DEFAULT_RUNS_DIR, listBuiltinPersonas, loadPersona } from '@hallway/agent';
import {
  applyVariant,
  demoBuggyUrls,
  experimentMarkdown,
  loadAnswerKey,
  loadVariants,
  runEval,
  toEvalFile,
  writeEval,
  type ExperimentVariant,
  type VariantResult,
} from '@hallway/eval';
import { defaultAllowlist } from '@hallway/shared';
import { evalModelFor } from './eval';
import { chooseJudge } from './judge-check';

export interface ExperimentCommandOptions {
  url: string;
  goal: string;
  variants: string;
  only?: string;
  personas?: string;
  repeats: number;
  label: string;
  key: string;
  evals: string;
  out?: string;
  maxSteps?: number;
  date?: string;
}

/** Evals the baseline and each variant with the same cast, then writes a comparison table. */
export async function experimentCommand(
  opts: ExperimentCommandOptions,
  write: (s: string) => void = (s) => process.stdout.write(`${s}\n`),
) {
  const key = loadAnswerKey(opts.key);
  const personas = opts.personas
    ? opts.personas.split(',').map((id) => loadPersona(id.trim()))
    : listBuiltinPersonas();
  const only = opts.only?.split(',').map((s) => s.trim());
  const variants = loadVariants(opts.variants).filter((v) => !only || only.includes(v.name));
  const { modelFor, offline } = evalModelFor();
  const judge = chooseJudge();
  const urls =
    key.app === 'demo-buggy' ? demoBuggyUrls(opts.url) : { buggyUrl: opts.url, cleanUrl: null };
  const date = opts.date ?? new Date().toLocaleDateString('en-CA');

  const evalOne = async (v: ExperimentVariant | undefined): Promise<VariantResult> => {
    const name = v?.name ?? 'baseline';
    write(`Running ${name}…`);
    const applied = applyVariant(v, personas);
    const { runs, metrics } = await runEval({
      ...urls,
      goal: opts.goal,
      allowlist: defaultAllowlist(opts.url),
      personas: applied.personas,
      repeats: opts.repeats,
      key,
      modelFor,
      judge,
      rootDir: opts.out ?? DEFAULT_RUNS_DIR,
      runOptions: applied.runOptions,
      ...(opts.maxSteps ? { maxSteps: opts.maxSteps } : {}),
    });
    const label = `${opts.label}-${name}`;
    const written = await writeEval(
      opts.evals,
      toEvalFile(
        {
          date,
          label,
          app: key.app,
          goal: opts.goal,
          model: offline ? 'OFFLINE' : 'claude-opus-5-5',
          judge: judge.kind,
          offline,
        },
        metrics,
        runs,
      ),
    );
    return {
      name,
      hypothesis: v?.hypothesis ?? '',
      metrics,
      evalFile: written.json.split('/').pop()!,
    };
  };

  const baseline = await evalOne(undefined);
  const results: VariantResult[] = [];
  for (const v of variants) results.push(await evalOne(v));
  const file = join(opts.evals, `${date}-${opts.label}-experiments.md`);
  await writeFile(
    file,
    experimentMarkdown(
      { date, label: opts.label, repeats: opts.repeats, offline },
      baseline,
      results,
    ),
  );
  write(`Wrote ${file}`);
  return { baseline, results, file };
}
