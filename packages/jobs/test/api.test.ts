import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { explorerScript, FakeModel } from '@hallway/agent';
import { apiKeys, hashKey, openDb, Repo, type DbHandle } from '@hallway/db';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import { JobRunner, registerTasks, serveApi } from '../src';

let app: DemoBuggy;
let h: DbHandle;
let repo: Repo;
let api: Awaited<ReturnType<typeof serveApi>>;
let key: string;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());
beforeEach(async () => {
  h = await openDb({ url: 'memory://' });
  await h.migrate();
  repo = new Repo(h.db);
  const runner = registerTasks(new JobRunner(), {
    repo,
    rootDir: await mkdtemp(join(tmpdir(), 'hallway-api-')),
    modelFor: () => new FakeModel(explorerScript({ maxActions: 3 })),
  });
  api = await serveApi({ repo, runner, allowLocalTargets: true });
  key = (await repo.createApiKey('ci')).key;
  await repo.saveScenario({
    name: 'tasklet',
    url: '{{preview_url}}/',
    goal: 'Sign up',
    personas: ['careful-first-timer'],
  });
});
afterEach(async () => {
  await api.close();
  await h.close();
});

const call = (path: string, init: RequestInit = {}, k: string | null = key) =>
  fetch(`${api.url}/api/v1${path}`, {
    ...init,
    headers: {
      ...(k ? { authorization: `Bearer ${k}` } : {}),
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });

describe('public API (HW-503)', () => {
  it('needs a valid, unrevoked key; stores only a hash', async () => {
    expect((await call('/runs/x', {}, null)).status).toBe(401);
    expect((await call('/runs/x', {}, 'hw_not-a-real-key-at-all-xxxxxxxx')).status).toBe(401);
    const rows = await h.db.select().from(apiKeys);
    expect(rows[0]!.hash).toBe(hashKey(key));
    expect(JSON.stringify(rows)).not.toContain(key);
    await repo.revokeApiKey(rows[0]!.id);
    expect((await call('/runs/x')).status).toBe(401);
  });

  it('starts a scenario run, reports its status, and gives the comparison', async () => {
    const start = await call('/scenarios/tasklet/runs', {
      method: 'POST',
      body: JSON.stringify({ vars: { preview_url: app.url } }),
    });
    expect(start.status).toBe(202);
    const { runId, links } = (await start.json()) as {
      runId: string;
      links: { comparison: string };
    };
    expect(links.comparison).toBe(`${api.url}/api/v1/runs/${runId}/comparison`);
    let status = '';
    for (let i = 0; i < 300 && !['succeeded', 'failed'].includes(status); i++) {
      const r = (await (await call(`/runs/${runId}`)).json()) as {
        status: string;
        personas: { id: string; steps: number }[];
      };
      status = r.status;
      if (status === 'succeeded')
        expect(r.personas[0]).toMatchObject({ id: 'careful-first-timer' });
      await new Promise((res) => setTimeout(res, 200));
    }
    expect(status).toBe('succeeded');
    const cmp = (await (await call(`/runs/${runId}/comparison`)).json()) as {
      baselineRunId: string | null;
      counts: Record<string, number>;
    };
    expect(cmp).toMatchObject({
      baselineRunId: null,
      counts: { new: 0, still_present: 0, fixed: 0, dismissed: 0 },
    });
  }, 180_000);

  it('explains errors', async () => {
    expect((await call('/runs/nope')).status).toBe(404);
    const noVar = await call('/scenarios/tasklet/runs', { method: 'POST', body: '{}' });
    expect(noVar.status).toBe(400);
    expect(((await noVar.json()) as { error: string }).error).toMatch(
      /Missing value for \{\{preview_url\}\}/,
    );
    expect((await call('/scenarios/none/runs', { method: 'POST', body: '{}' })).status).toBe(400);
    expect((await call('/teapot')).status).toBe(404);
  });
});
