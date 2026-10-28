import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb, Repo } from '@hallway/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import { explorerScript, FakeModel } from '@hallway/agent';
import { JobRunner, registerTasks, serveApi } from '@hallway/jobs';
import { failsThreshold, remoteRunCommand, resolveCast, scenarioCommand } from '../src';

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

describe('hallway run --scenario <name> through the public API (HW-501, HW-503)', () => {
  it('re-runs a saved scenario by name, follows it over the API, and applies --fail-on', async () => {
    const h = await openDb({ url: 'memory://' });
    await h.migrate();
    const repo = new Repo(h.db);
    await repo.saveScenario({
      name: 'demo-signup',
      url: '{{preview_url}}/',
      goal: 'Sign up',
      personas: ['careful-first-timer'],
    });
    const runner = registerTasks(new JobRunner(), {
      repo,
      rootDir: await mkdtemp(join(tmpdir(), 'hallway-scn-')),
      modelFor: () => new FakeModel(explorerScript({ maxActions: 3 })),
    });
    const api = await serveApi({ repo, runner, allowLocalTargets: true });
    const { key } = await repo.createApiKey('cli');
    let printed = '';
    const r = await scenarioCommand(
      {
        scenario: 'demo-signup',
        vars: { preview_url: app.url },
        apiUrl: api.url,
        apiKey: key,
        failOn: 'major',
        pollMs: 200,
      },
      (s) => void (printed += `${s}\n`),
    );
    expect(r.run.status).toBe('succeeded');
    expect(r.failed).toBe(false); // the explorer reports nothing, so nothing new
    expect(printed).toMatch(/careful-first-timer\s+done/);
    expect(printed).toContain('No baseline yet');
    expect((await repo.getRun(r.run.id))?.run.scenarioName).toBe('demo-signup');
    await expect(
      scenarioCommand({
        scenario: 'demo-signup',
        vars: {},
        apiUrl: api.url,
        apiKey: 'hw_wrong-key-xxxxxxxxxxxxxxxxxxxx',
      }),
    ).rejects.toThrow(/invalid API key/);
    await api.close();
    await h.close();
  }, 180_000);
});

describe('--fail-on threshold', () => {
  it('fails only on new issues at or above the severity', () => {
    const cmp = {
      entries: [
        { status: 'new', severity: 'minor' },
        { status: 'still_present', severity: 'blocker' },
      ],
    } as never;
    expect(failsThreshold(cmp, 'minor')).toBe(true);
    expect(failsThreshold(cmp, 'major')).toBe(false);
    expect(failsThreshold(cmp, 'none')).toBe(false);
    expect(() => failsThreshold(cmp, 'huge')).toThrow();
  });
});
