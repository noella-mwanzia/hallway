import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeModel, listBuiltinPersonas, reply } from '@hallway/agent';
import { Accounts, eq, openDb, Repo, runs, type DbHandle } from '@hallway/db';
import { RunConfig } from '@hallway/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import {
  CapError,
  createScenarioRun,
  JobRunner,
  personaCap,
  registerTasks,
  serveApi,
} from '../src';

let app: DemoBuggy;
let h: DbHandle;
let repo: Repo;
let ws: string;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());
beforeEach(async () => {
  h = await openDb({ url: 'memory://' });
  await h.migrate();
  repo = new Repo(h.db);
  ws = (
    await new Accounts(h.db).signUp({
      email: 'o@example.com',
      name: 'O',
      password: 'long-enough-password',
    })
  ).workspaceId;
  await repo.saveScenario(
    { name: 's', url: 'http://localhost:4100/', goal: 'Sign up', personas: ['keyboard-only'] },
    ws,
  );
});
afterEach(() => h.close());

async function spend(amount: number) {
  const config = RunConfig.parse({
    url: 'http://localhost:4100/',
    goal: 'Old run',
    allowlist: ['localhost:4100'],
  });
  const id = `old-${Math.random()}`;
  await repo.createRun({ id, config, personas: [listBuiltinPersonas()[0]!], workspaceId: ws });
  await h.db.update(runs).set({ costUsd: amount }).where(eq(runs.id, id));
}

describe('spending caps (HW-603)', () => {
  it('hitting the monthly cap stops new runs and explains why (UI path, API, and queued runs)', async () => {
    await repo.setCaps(ws, { monthlyCapUsd: 5 });
    await spend(5.2);
    await expect(
      createScenarioRun(repo, 's', {}, { workspaceId: ws, allowLocal: true }),
    ).rejects.toThrow(CapError);
    await expect(
      createScenarioRun(repo, 's', {}, { workspaceId: ws, allowLocal: true }),
    ).rejects.toThrow(
      /reached its monthly spending cap: \$5\.20 of \$5\.00 spent this month\. New runs are paused until \d{4}-\d{2}-01/,
    );
    const key = (await repo.createApiKey('k', ws)).key;
    const api = await serveApi({ repo, runner: new JobRunner(), allowLocalTargets: true });
    const res = await fetch(`${api.url}/api/v1/scenarios/s/runs`, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: '{}',
    });
    expect(res.status).toBe(402);
    expect(((await res.json()) as { error: string }).error).toMatch(/monthly spending cap/);
    await api.close();
    // A run queued before the cap was hit doesn't start either.
    const config = RunConfig.parse({
      url: 'http://localhost:4100/',
      goal: 'Queued',
      allowlist: ['localhost:4100'],
    });
    await repo.createRun({
      id: 'queued',
      config,
      personas: [listBuiltinPersonas()[0]!],
      workspaceId: ws,
    });
    const runner = registerTasks(new JobRunner(), {
      repo,
      rootDir: await mkdtemp(join(tmpdir(), 'cap-')),
      modelFor: () => new FakeModel([]),
    });
    await runner.trigger('run.orchestrate', { runId: 'queued' });
    expect((await repo.getRun('queued'))?.run).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/monthly spending cap/),
    });
    expect(await repo.stepCount((await repo.getRun('queued'))!.personas[0]!.id)).toBe(0);
  });

  it('the per-run cap is split across the cast and enforced in the jobs', async () => {
    await repo.setCaps(ws, { monthlyCapUsd: 100, runCapUsd: 0.2 });
    const cast = listBuiltinPersonas().slice(0, 2);
    const config = RunConfig.parse({
      url: `${app.url}/?clean=1`,
      goal: 'Look',
      allowlist: [app.host],
    });
    await repo.createRun({ id: 'capped', config, personas: cast, workspaceId: ws });
    // Each turn costs $0.06; each persona may spend $0.10 of the $0.20 run cap.
    const pricey = () =>
      new FakeModel((ctx) => ({
        ...reply(ctx, 'Hmm.', [{ name: 'snapshot', input: {} }]),
        usage: { output_tokens: 3_000 },
      }));
    const runner = registerTasks(new JobRunner(), {
      repo,
      rootDir: await mkdtemp(join(tmpdir(), 'cap-')),
      modelFor: pricey,
    });
    await runner.trigger('run.orchestrate', { runId: 'capped' });
    const r = await repo.getRun('capped');
    for (const p of r!.personas) {
      expect(p.outcome).toMatchObject({ status: 'blocked', blockedBy: 'budget' });
      expect(p.costUsd).toBeGreaterThanOrEqual(0.1);
      expect(p.costUsd).toBeLessThan(0.2);
    }
    expect(r!.run.costUsd).toBeLessThan(0.4);
    expect(personaCap(2, 5, 10, 100)).toBe(2);
    expect(personaCap(2, 5, 1, 100)).toBeCloseTo(0.2);
    expect(personaCap(2, 5, 10, 0.5)).toBeCloseTo(0.1);
  }, 120_000);

  it('usage by day: runs, persona-minutes and dollars', async () => {
    await spend(1.25);
    await spend(0.5);
    const days = await repo.usageByDay(ws, 30);
    expect(days).toHaveLength(1);
    expect(days[0]).toMatchObject({ runs: 2 });
    expect(await repo.spendSince(ws)).toBeCloseTo(1.75);
  });
});
