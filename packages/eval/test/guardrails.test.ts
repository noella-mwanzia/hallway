import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeModel, loadPersona, reply, type ScriptFn } from '@hallway/agent';
import { RunConfig, defaultAllowlist } from '@hallway/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import { costWarnings, evalMarkdown, runCast, toEvalFile, type EvalMetrics } from '../src';

let app: DemoBuggy;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());

describe('cost guardrails (HW-206)', () => {
  it('a tiny per-run cap stops the run cleanly with blocked: budget', async () => {
    const pricey: ScriptFn = (ctx) => ({
      ...reply(ctx, 'Thinking hard.', [{ name: 'snapshot', input: {} }]),
      usage: { output_tokens: 5_000 },
    }); // $0.10 a turn
    const personas = [loadPersona('impatient-mobile'), loadPersona('careful-first-timer')];
    const root = await mkdtemp(join(tmpdir(), 'hallway-cap-'));
    const config = RunConfig.parse({
      url: `${app.url}/?clean=1`,
      goal: 'Look around',
      allowlist: defaultAllowlist(app.url),
    });
    const { members, spentUsd } = await runCast({
      personas,
      config,
      modelFor: () => new FakeModel(pricey),
      rootDir: root,
      runId: 'cap',
      maxRunCostUsd: 0.25,
    });
    expect(members[0]!.outcome).toMatchObject({ status: 'blocked', blockedBy: 'budget' });
    expect(members[0]!.costUsd).toBeGreaterThanOrEqual(0.25);
    expect(members[0]!.costUsd).toBeLessThan(0.45); // stopped right after crossing the cap
    expect(members[1]!.outcome).toMatchObject({ status: 'blocked', blockedBy: 'budget' });
    expect(members[1]!.result).toBeUndefined(); // never started
    expect(spentUsd).toBe(members[0]!.costUsd);
  }, 120_000);

  it('warns when cost per persona rises more than 20%', () => {
    const base = {
      personas: [
        { personaId: 'a', costPerRun: 1 },
        { personaId: 'b', costPerRun: 1 },
      ],
    };
    const now = {
      personas: [
        { personaId: 'a', costPerRun: 1.21 },
        { personaId: 'b', costPerRun: 1.2 },
      ],
    };
    expect(costWarnings(now as never, base as never).map((w) => w.personaId)).toEqual(['a']);
    expect(costWarnings(now as never, undefined)).toEqual([]);
  });

  it('puts the warning in the eval report', () => {
    const metrics = (cost: number): EvalMetrics => ({
      repeats: 1,
      castRecall: 0.5,
      precision: 0.9,
      falsePositivesClean: 0,
      unmatchedBuggy: 0,
      totalIssues: 0,
      goalSuccessBuggy: 1,
      goalSuccessClean: 1,
      totalCostUsd: cost,
      costPerBugFound: null,
      bugs: [],
      personas: [
        {
          personaId: 'a',
          expected: [],
          recall: null,
          precision: null,
          successBuggy: 1,
          successClean: 1,
          costPerRun: cost,
          secondsPerRun: 1,
          issuesPerRun: 0,
        },
      ],
    });
    const meta = {
      date: 'd',
      app: 'x',
      goal: 'g',
      model: 'm',
      judge: 'heuristic' as const,
      offline: false,
    };
    const md = evalMarkdown(toEvalFile({ ...meta, label: 'now' }, metrics(1.5), []), {
      file: 'prev.json',
      data: toEvalFile({ ...meta, label: 'prev' }, metrics(1), []),
    });
    expect(md).toContain('**a**: cost per run up 50% ($1.0000 → $1.5000)');
  });
});

describe('second target next to demo-buggy (HW-207)', () => {
  it('lists the latest eval of other apps in the report', async () => {
    const { mkdtemp: mk } = await import('node:fs/promises');
    const { writeEval, toEvalFile: tf } = await import('../src');
    const dir = await mk(join(tmpdir(), 'hallway-others-'));
    const metrics = (recall: number): EvalMetrics => ({
      repeats: 1,
      castRecall: recall,
      precision: 0.9,
      falsePositivesClean: 0,
      unmatchedBuggy: 0,
      totalIssues: 0,
      goalSuccessBuggy: 1,
      goalSuccessClean: 1,
      totalCostUsd: 0,
      costPerBugFound: null,
      bugs: [],
      personas: [],
    });
    const meta = {
      date: '2026-11-26',
      goal: 'g',
      model: 'm',
      judge: 'heuristic' as const,
      offline: false,
    };
    await writeEval(dir, tf({ ...meta, label: 'demo', app: 'demo-buggy' }, metrics(0.7), []));
    const second = await writeEval(
      dir,
      tf({ ...meta, label: 'parcel', app: 'parcel-tracker' }, metrics(0.5), []),
    );
    const md = (await import('node:fs')).readFileSync(second.md, 'utf8');
    expect(md).toContain('| **parcel-tracker** (this eval) | 50.0% | 90.0% | live | |');
    expect(md).toContain('| demo-buggy | 70.0% | 90.0% | live | `2026-11-26-demo.json` |');
  });
});
