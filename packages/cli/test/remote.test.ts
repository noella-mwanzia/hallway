import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, Repo } from '@hallway/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import { remoteRunCommand, resolveCast } from '../src';

let app: DemoBuggy;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());

describe('hallway run --cast … --remote (HW-306)', () => {
  it('resolves the default cast', () => {
    expect(resolveCast('default')).toHaveLength(6);
    expect(resolveCast('keyboard-only, power-user').map((p) => p.id)).toEqual([
      'keyboard-only',
      'power-user',
    ]);
  });

  it('starts an orchestrated run and follows it with the same step and issue lines', async () => {
    const h = await openDb({ url: 'memory://' });
    let printed = '';
    const out = await mkdtemp(join(tmpdir(), 'hallway-remote-'));
    const r = await remoteRunCommand(
      {
        url: `${app.url}/`,
        goal: 'Sign up',
        cast: 'impatient-mobile,careful-first-timer',
        runId: 'remote-1',
        out,
        pollMs: 100,
      },
      (s) => void (printed += `${s}\n`),
      h,
    );
    expect(r.status).toBe('succeeded');
    expect(printed).toContain('run remote-1');
    expect(printed).toMatch(/impatient-mobile\s+0 navigate /);
    expect(printed).toMatch(/careful-first-timer\s+0 navigate /);
    expect(printed).toMatch(/Run remote-1: succeeded/);
    expect(printed).toContain('Report');
    // Every step written to the database was printed once.
    const repo = new Repo(h.db);
    const run = await repo.getRun('remote-1');
    let total = 0;
    for (const p of run!.personas) total += (await repo.stepsFor(p.id)).length;
    expect(
      printed.match(/^\S+\s+\d+ (navigate|snapshot|click|type|press|finish|scroll)/gm)?.length,
    ).toBe(total);
    await h.close();
  }, 180_000);
});

describe('hallway run --scenario <name> (HW-501)', () => {
  it('re-runs a saved scenario by name from the CLI, filling {{preview_url}}', async () => {
    const h = await openDb({ url: 'memory://' });
    await h.migrate();
    const repo = new Repo(h.db);
    await repo.saveScenario({
      name: 'demo-signup',
      url: '{{preview_url}}/',
      goal: 'Sign up',
      personas: ['careful-first-timer'],
    });
    let printed = '';
    const r = await remoteRunCommand(
      {
        cast: 'default',
        scenario: 'demo-signup',
        vars: { preview_url: app.url },
        runId: 'scn-1',
        out: await mkdtemp(join(tmpdir(), 'hallway-scn-')),
        pollMs: 100,
      },
      (s) => void (printed += `${s}\n`),
      h,
    );
    expect(r.status).toBe('succeeded');
    expect((await repo.getRun('scn-1'))?.run).toMatchObject({
      scenarioName: 'demo-signup',
      url: `${app.url}/`,
    });
    expect(printed).toMatch(/careful-first-timer\s+0 navigate /);
    await h.close();
  }, 180_000);
});
