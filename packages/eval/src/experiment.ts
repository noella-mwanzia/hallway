import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import { SYSTEM_PROMPT, type Effort } from '@hallway/agent';
import { FrustrationRule, Slug, type Persona } from '@hallway/shared';
import type { RunCastOptions } from './cast';
import type { EvalMetrics } from './metrics';

/** One change to try (HW-204). Everything not set stays as in the baseline. */
export const ExperimentVariant = z.strictObject({
  name: Slug,
  description: z.string().min(1),
  /** What the change is meant to improve, so the result can be judged against it. */
  hypothesis: z.string().min(1),
  effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).optional(),
  snapshotMaxTokens: z.number().int().min(300).max(20_000).optional(),
  /** Appended to the system prompt (identical for every persona, so caching still works). */
  systemPromptAppend: z.string().min(1).optional(),
  frustration: FrustrationRule.partial().optional(),
});
export type ExperimentVariant = z.infer<typeof ExperimentVariant>;

export function loadVariants(dir: string): ExperimentVariant[] {
  return readdirSync(dir)
    .filter((f) => /\.ya?ml$/.test(f))
    .sort()
    .map((f) => {
      const r = ExperimentVariant.safeParse(parse(readFileSync(join(dir, f), 'utf8')));
      if (!r.success)
        throw new Error(
          `${f}: ${r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
        );
      return r.data;
    });
}

/** Run options and personas for a variant. */
export function applyVariant(
  v: ExperimentVariant | undefined,
  personas: readonly Persona[],
): { personas: Persona[]; runOptions: NonNullable<RunCastOptions['runOptions']> } {
  if (!v) return { personas: [...personas], runOptions: {} };
  return {
    personas: personas.map((p) =>
      v.frustration ? { ...p, frustration: { ...p.frustration, ...v.frustration } } : p,
    ),
    runOptions: {
      ...(v.effort ? { effort: v.effort as Effort } : {}),
      ...(v.snapshotMaxTokens ? { snapshotOptions: { maxTokens: v.snapshotMaxTokens } } : {}),
      ...(v.systemPromptAppend
        ? { systemPrompt: `${SYSTEM_PROMPT}\n\n${v.systemPromptAppend.trim()}` }
        : {}),
    },
  };
}

export interface VariantResult {
  name: string;
  hypothesis: string;
  metrics: EvalMetrics;
  evalFile: string;
}

const pts = (a: number | null, b: number | null) =>
  a === null || b === null ? 'n/a' : `${a >= b ? '+' : ''}${((a - b) * 100).toFixed(1)}`;
const pct = (x: number | null) => (x === null ? 'n/a' : `${(x * 100).toFixed(1)}%`);
const costPerRun = (m: EvalMetrics) => {
  const runs = m.personas.length;
  return runs ? m.personas.reduce((s, p) => s + p.costPerRun, 0) / runs : 0;
};

/**
 * Suggested decision only; the experiment log records what was actually kept.
 * Keep if recall improves without precision dropping below the gate or cost rising over 20%.
 */
export function suggestDecision(
  base: EvalMetrics,
  v: EvalMetrics,
): 'keep' | 'revert' | 'inconclusive' {
  const dr = v.castRecall - base.castRecall;
  const precisionOk = v.precision === null || v.precision >= Math.min(0.8, base.precision ?? 0.8);
  const costOk = costPerRun(v) <= costPerRun(base) * 1.2 || dr >= 0.1;
  if (dr > 0.02 && precisionOk && costOk) return 'keep';
  if (dr < -0.02 || !precisionOk) return 'revert';
  return 'inconclusive';
}

export function experimentMarkdown(
  meta: { date: string; label: string; repeats: number; offline: boolean },
  baseline: VariantResult,
  variants: VariantResult[],
): string {
  return [
    `# Experiments: ${meta.label} (${meta.date})`,
    '',
    meta.offline
      ? '> **Offline run.** FakeModel stand-in and heuristic judge: this checks the experiment tooling only.'
      : '> Live run.',
    '',
    `Each variant changes one thing against the baseline. ${meta.repeats} repeat(s) per persona and mode. Decisions are suggestions; record the final call below each row in the experiment log.`,
    '',
    '| Variant | Hypothesis | Cast recall | Δ pts | Precision | Δ pts | Cost/run | Suggested | Eval file |',
    '|---|---|---|---|---|---|---|---|---|',
    `| baseline | — | ${pct(baseline.metrics.castRecall)} | | ${pct(baseline.metrics.precision)} | | $${costPerRun(baseline.metrics).toFixed(4)} | | \`${baseline.evalFile}\` |`,
    ...variants.map(
      (v) =>
        `| ${v.name} | ${v.hypothesis} | ${pct(v.metrics.castRecall)} | ${pts(v.metrics.castRecall, baseline.metrics.castRecall)} | ${pct(v.metrics.precision)} | ${pts(v.metrics.precision, baseline.metrics.precision)} | $${costPerRun(v.metrics).toFixed(4)} | ${suggestDecision(baseline.metrics, v.metrics)} | \`${v.evalFile}\` |`,
    ),
    '',
  ].join('\n');
}
