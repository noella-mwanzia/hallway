import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeModel, listBuiltinPersonas, reply } from '@hallway/agent';
import { eq, openDb, Repo, runs, type DbHandle } from '@hallway/db';
import { RunConfig } from '@hallway/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import {
  createLogger,
  JobRunner,
  memoryTransport,
  registerTasks,
  sentryTracker,
  type LogFields,
} from '../src';

let app: DemoBuggy;
let h: DbHandle;
let repo: Repo;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());
beforeEach(async () => {
  h = await openDb({ url: 'memory://' });
  await h.migrate();
  repo = new Repo(h.db);
});
afterEach(() => h.close());

describe('observability (HW-605)', () => {
  it('a failed run can be traced to its cause: logs carry ids, errors are captured, the admin query explains', async () => {
    const [ok, broken, crashing] = listBuiltinPersonas();
    const config = RunConfig.parse({
      url: `${app.url}/?clean=1`,
      goal: 'Look around',
      allowlist: [app.host],
    });
    await repo.createRun({ id: 'troubled', config, personas: [ok!, broken!, crashing!] });
    const transport = memoryTransport();
    const captured: { error: unknown; context: LogFields }[] = [];
    const runner = registerTasks(new JobRunner({ retryBackoffMs: 0 }), {
      repo,
      rootDir: await mkdtemp(join(tmpdir(), 'obs-')),
      log: createLogger(transport),
      errors: { captureException: (error, context) => void captured.push({ error, context }) },
      modelFor: (p) => {
        if (p.id === crashing!.id) throw new Error('browser pool exhausted');
        if (p.id === broken!.id)
          return new FakeModel((ctx) => {
            if (ctx.turn < 2) return reply(ctx, 'Looking.', [{ name: 'snapshot', input: {} }]);
            throw new Error('model overloaded');
          });
        return new FakeModel((ctx) =>
          ctx.turn === 0
            ? reply(ctx, 'Looking.', [{ name: 'snapshot', input: {} }])
            : reply(ctx, 'Done.', [
                { name: 'finish', input: { outcome: 'succeeded', reason: 'Saw it.' } },
              ]),
        );
      },
    });
    await runner.trigger('run.orchestrate', { runId: 'troubled' });

    // Logs: every record carries the run id; persona records carry the persona key.
    const recs = transport.records;
    expect(recs.every((r) => r.runId === 'troubled')).toBe(true);
    expect(recs.find((r) => r.msg === 'run started')).toBeDefined();
    expect(recs.find((r) => r.msg === 'persona finished' && r.personaKey === ok!.id)).toMatchObject(
      {
        outcome: 'succeeded',
      },
    );
    expect(
      recs.find((r) => r.msg === 'persona finished' && r.personaKey === broken!.id),
    ).toMatchObject({ outcome: 'blocked', reason: expect.stringMatching(/model overloaded/) });
    // The infrastructure crash went to the error tracker with run and persona ids.
    expect(captured.some((c) => c.context.personaKey === crashing!.id)).toBe(true);
    expect(String(captured.find((c) => c.context.personaKey === crashing!.id)!.error)).toMatch(
      /browser pool exhausted/,
    );

    // The admin view's query: the run, each troubled persona's cause, and its last steps.
    const failed = await repo.failedRuns();
    expect(failed.map((f) => f.run.id)).toEqual(['troubled']);
    const byKey = Object.fromEntries(failed[0]!.personas.map((p) => [p.personaKey, p]));
    expect(Object.keys(byKey).sort()).toEqual([broken!.id, crashing!.id].sort());
    expect(byKey[crashing!.id]).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/browser pool exhausted/),
    });
    expect(byKey[broken!.id]!.outcome).toMatchObject({
      status: 'blocked',
      reason: expect.stringMatching(/model overloaded/),
    });
    expect(byKey[broken!.id]!.lastSteps.length).toBeGreaterThan(0);
  }, 120_000);

  it('cost outliers: runs at 3× the median or more', async () => {
    const config = RunConfig.parse({
      url: 'http://localhost:4100/',
      goal: 'Look around',
      allowlist: ['localhost:4100'],
    });
    for (const [id, cost] of [
      ['a', 0.1],
      ['b', 0.12],
      ['c', 0.11],
      ['d', 0.9],
    ] as const) {
      await repo.createRun({ id, config, personas: [listBuiltinPersonas()[0]!] });
      await h.db.update(runs).set({ costUsd: cost, status: 'succeeded' }).where(eq(runs.id, id));
    }
    const out = await repo.costOutliers(30, 3);
    expect(out.map((o) => o.id)).toEqual(['d']);
    expect(out[0]!.medianUsd).toBeCloseTo(0.115);
  });

  it('log transports and error trackers never break a run; Sentry gets searchable tags', () => {
    const log = createLogger(() => {
      throw new Error('disk full');
    });
    expect(() => log.child({ runId: 'r' }).error('boom')).not.toThrow();
    const sent: unknown[] = [];
    sentryTracker({ captureException: (e, hint) => sent.push([e, hint]) }).captureException(
      new Error('x'),
      { runId: 'r1', personaKey: 'p', workspaceId: 'w', attempt: 2 },
    );
    expect(sent[0]).toEqual([
      new Error('x'),
      { tags: { run_id: 'r1', persona_key: 'p', workspace_id: 'w' }, extra: { attempt: 2 } },
    ]);
    expect(() =>
      sentryTracker({
        captureException: () => {
          throw new Error('network');
        },
      }).captureException(new Error('y'), {}),
    ).not.toThrow();
  });
});
