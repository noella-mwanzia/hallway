import { readFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import { evalCommand } from '../src';

let app: DemoBuggy;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());

describe('hallway eval (offline)', () => {
  it('writes an eval, and --persona-model prices the personas on that model (HW-205)', async () => {
    const evals = await mkdtemp(join(tmpdir(), 'hallway-evalcmd-'));
    const out = await mkdtemp(join(tmpdir(), 'hallway-evalruns-'));
    const base = {
      url: `${app.url}/`,
      goal: 'Sign up',
      personas: 'careful-first-timer',
      repeats: 1,
      key: '../../apps/demo-buggy/bugs.json',
      evals,
      out,
      date: '2026-11-26',
    };
    const opus = await evalCommand({ ...base, label: 'opus' }, () => undefined);
    const sonnet = await evalCommand(
      { ...base, label: 'sonnet', personaModel: 'claude-sonnet-5-5' },
      () => undefined,
    );
    const ratio = sonnet.metrics.totalCostUsd / opus.metrics.totalCostUsd;
    // Same scripted walk; Sonnet 5.5 is $2/$10 vs Opus 5.5 $4/$20 (cache reads $0.20 on both).
    expect(ratio).toBeGreaterThan(0.4);
    expect(ratio).toBeLessThan(0.75);
    const file = JSON.parse(readFileSync(sonnet.written.json, 'utf8')) as {
      model: string;
      offline: boolean;
    };
    expect(file.offline).toBe(true);
    expect(sonnet.written.previous).toBe('2026-11-26-opus.json');
  }, 180_000);
});
