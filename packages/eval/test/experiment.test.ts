import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeModel, loadPersona, reply, SYSTEM_PROMPT } from '@hallway/agent';
import { RunConfig, defaultAllowlist } from '@hallway/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import {
  applyVariant,
  experimentMarkdown,
  loadVariants,
  runCast,
  suggestDecision,
  type EvalMetrics,
} from '../src';

const variantsDir = new URL('../../../experiments/', import.meta.url).pathname;

describe('experiment variants', () => {
  it('loads the six planned variants from experiments/', () => {
    expect(loadVariants(variantsDir).map((v) => v.name)).toEqual([
      'reporting-bar',
      'think-aloud',
      'snapshot-lean',
      'screenshot-after-navigation',
      'patient-frustration',
      'effort-high',
    ]);
  });

  it('turns a variant into run options and persona changes, leaving the baseline untouched', () => {
    const [p] = [loadPersona('impatient-mobile')];
    const v = {
      name: 'x',
      description: 'd',
      hypothesis: 'h',
      effort: 'high' as const,
      snapshotMaxTokens: 1200,
      systemPromptAppend: 'Say more.',
      frustration: { maxRetriesPerAction: 3 },
    };
    const applied = applyVariant(v, [p!]);
    expect(applied.runOptions).toEqual({
      effort: 'high',
      snapshotOptions: { maxTokens: 1200 },
      systemPrompt: `${SYSTEM_PROMPT}\n\nSay more.`,
    });
    expect(applied.personas[0]!.frustration).toEqual({
      maxRetriesPerAction: 3,
      giveUpAfterStepsWithoutProgress: 5,
    });
    expect(p!.frustration.maxRetriesPerAction).toBe(1);
    expect(applyVariant(undefined, [p!]).runOptions).toEqual({});
  });

  it('suggests keep / revert / inconclusive', () => {
    const m = (recall: number, precision: number, cost = 1) =>
      ({
        castRecall: recall,
        precision,
        personas: [{ costPerRun: cost }],
      }) as unknown as EvalMetrics;
    expect(suggestDecision(m(0.5, 0.9), m(0.6, 0.85))).toBe('keep');
    expect(suggestDecision(m(0.5, 0.9), m(0.6, 0.7))).toBe('revert');
    expect(suggestDecision(m(0.5, 0.9), m(0.45, 0.9))).toBe('revert');
    expect(suggestDecision(m(0.5, 0.9), m(0.51, 0.9))).toBe('inconclusive');
    expect(suggestDecision(m(0.5, 0.9), m(0.55, 0.9, 2))).toBe('inconclusive');
    const md = experimentMarkdown(
      { date: 'd', label: 'l', repeats: 1, offline: true },
      { name: 'baseline', hypothesis: '', metrics: m(0.5, 0.9), evalFile: 'b.json' },
      [{ name: 'v', hypothesis: 'h', metrics: m(0.6, 0.85), evalFile: 'v.json' }],
    );
    expect(md).toContain('| v | h | 60.0% | +10.0 | 85.0% | -5.0 | $1.0000 | keep | `v.json` |');
  });
});

describe('a variant reaches the model request', () => {
  let app: DemoBuggy;
  beforeAll(async () => {
    app = await startDemoBuggy();
  }, 60_000);
  afterAll(() => app?.stop());

  it('effort and system prompt are applied', async () => {
    const variant = loadVariants(variantsDir).find((v) => v.name === 'think-aloud')!;
    const applied = applyVariant({ ...variant, effort: 'high', snapshotMaxTokens: 400 }, [
      loadPersona('careful-first-timer'),
    ]);
    const model = new FakeModel((ctx) =>
      reply(ctx, 'Done.', [{ name: 'finish', input: { outcome: 'succeeded', reason: 'ok' } }]),
    );
    const config = RunConfig.parse({
      url: `${app.url}/?clean=1`,
      goal: 'Look',
      allowlist: defaultAllowlist(app.url),
    });
    await runCast({
      personas: applied.personas,
      config,
      modelFor: () => model,
      rootDir: await mkdtemp(join(tmpdir(), 'hallway-exp-')),
      runId: 'exp',
      runOptions: applied.runOptions,
    });
    const req = model.calls[0]!;
    expect(req.effort).toBe('high');
    expect(req.system).toContain(
      "say in the persona's voice what you\n  expect".replace('\n  ', '\n'),
    );
    expect(req.system.startsWith(SYSTEM_PROMPT)).toBe(true);
    // snapshotOptions travel in the same runOptions object; trimming itself is tested in HW-102.
  }, 120_000);
});
