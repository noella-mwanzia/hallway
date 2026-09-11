import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeModel, reply, runPersonaToDir } from '@hallway/agent';
import { Persona, RunConfig } from '@hallway/shared';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import { openDb, PostgresRunRecorder, Repo, type DbHandle } from '../src';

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

const persona = Persona.parse({
  id: 'careful-first-timer',
  name: 'Careful first-timer',
  summary: 'Reads everything.',
  personality: 'You read every word on the page before you click anything at all.',
  constraints: { viewport: { width: 1280, height: 800 } },
});

async function setup(runId: string) {
  const config = RunConfig.parse({
    url: `${app.url}/?clean=1`,
    goal: 'Look around',
    allowlist: [app.host],
  });
  const { personas } = await repo.createRun({ id: runId, config, personas: [persona] });
  await repo.setRunStatus(runId, 'running');
  return { config, personaRow: personas[0]! };
}

describe('Postgres recorder (HW-303)', () => {
  it('writes steps as they happen, then the outcome', async () => {
    const { config, personaRow } = await setup('live');
    const rec = new PostgresRunRecorder(repo, 'live', personaRow.id);
    const countsSeen: number[] = [];
    const model = new FakeModel([
      reply({ turn: 0 }, 'Look.', [
        { name: 'snapshot', input: {} },
        { name: 'scroll', input: { direction: 'down', amount: 'half' } },
      ]),
      reply({ turn: 1 }, 'Noted.', [
        {
          name: 'report_issue',
          input: {
            severity: 'nit',
            category: 'copy',
            title: 'Landing page says little',
            detail: 'One sentence.',
            ref: null,
          },
        },
      ]),
      reply({ turn: 2 }, 'Done.', [
        { name: 'finish', input: { outcome: 'gave_up', reason: 'Seen enough.' } },
      ]),
    ]);
    await runPersonaToDir({
      config,
      persona,
      model,
      runId: 'live',
      rootDir: await mkdtemp(join(tmpdir(), 'hallway-pg-')),
      recorders: [rec],
      observer: {
        onStep: async () => void countsSeen.push((await repo.stepsFor(personaRow.id)).length),
      },
    });
    // The database already had each step when the observer looked: 1, 2, 3, …
    expect(countsSeen).toEqual(countsSeen.map((_, i) => i + 1));
    const r = await repo.getRun('live');
    expect(r?.personas[0]).toMatchObject({ status: 'done', outcome: { status: 'gave_up' } });
    expect(r?.personas[0]?.traceKey).toBeNull(); // no store passed: artifacts stayed local
    const issues = await repo.issuesFor('live');
    expect(issues.map((i) => [i.issueKey, i.stepIdx])).toEqual([['careful-first-timer-1', 3]]);
  }, 90_000);

  it('killing a persona mid-run leaves a consistent partial record with status failed', async () => {
    const { config, personaRow } = await setup('killed');
    const rec = new PostgresRunRecorder(repo, 'killed', personaRow.id);
    let release!: () => void;
    const hung = new Promise<void>((r) => (release = r));
    const model = new FakeModel(async (ctx) => {
      if (ctx.turn === 0) return reply(ctx, 'Look.', [{ name: 'snapshot', input: {} }]);
      if (ctx.turn === 1)
        return reply(ctx, 'Hm.', [
          {
            name: 'report_issue',
            input: {
              severity: 'minor',
              category: 'usability',
              title: 'Unclear start',
              detail: 'Not sure where to begin.',
              ref: null,
            },
          },
        ]);
      await hung; // the worker "dies" here: it never comes back on its own
      return reply(ctx, 'Back from the dead.', [
        { name: 'finish', input: { outcome: 'succeeded', reason: 'Too late.' } },
      ]);
    });
    const running = runPersonaToDir({
      config,
      persona,
      model,
      runId: 'killed',
      rootDir: await mkdtemp(join(tmpdir(), 'hallway-pg-')),
      recorders: [rec],
    });

    // Wait until the persona has written its steps, then declare the worker dead.
    for (let i = 0; i < 200 && (await repo.stepsFor(personaRow.id)).length < 3; i++)
      await new Promise((r) => setTimeout(r, 50));
    expect(await repo.markInterrupted('killed')).toBe(1);
    await repo.setRunStatus('killed', 'failed', { error: 'Worker lost' });

    const r = await repo.getRun('killed');
    expect(r?.run.status).toBe('failed');
    expect(r?.personas[0]).toMatchObject({
      status: 'failed',
      outcome: { status: 'blocked', blockedBy: 'error' },
    });
    const steps = await repo.stepsFor(personaRow.id);
    expect(steps.map((s) => s.idx)).toEqual(steps.map((_, i) => i)); // contiguous from 0
    const issues = await repo.issuesFor('killed');
    for (const i of issues) expect(steps.some((s) => s.idx === i.stepIdx)).toBe(true); // no dangling issue

    // The stale worker comes back and tries to finish: the failed record must not be overwritten.
    const stepsAtKill = steps.length;
    release();
    await running;
    expect((await repo.stepsFor(personaRow.id)).length).toBe(stepsAtKill); // nothing appended after death
    const after = await repo.getRun('killed');
    expect(after?.personas[0]?.status).toBe('failed');
    expect(after?.personas[0]?.outcome).toMatchObject({ status: 'blocked' });
  }, 90_000);
});
