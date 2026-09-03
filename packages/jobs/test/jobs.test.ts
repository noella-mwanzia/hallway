import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeModel, listBuiltinPersonas, reply } from '@hallway/agent';
import { openDb, Repo, type DbHandle } from '@hallway/db';
import { defaultAllowlist, Report, RunConfig } from '@hallway/shared';
import { LocalFsArtifactStore } from '@hallway/storage';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import { InfraError, JobRunner, registerTasks, TaskTimeoutError } from '../src';

describe('JobRunner (in-process Trigger.dev stand-in)', () => {
  it('respects the concurrency limit', async () => {
    const runner = new JobRunner({ concurrency: { 'persona.run': 2 } }).register(
      'persona.run',
      async () => {
        await new Promise((r) => setTimeout(r, 30));
      },
    );
    await Promise.all(Array.from({ length: 6 }, (_, i) => runner.trigger('persona.run', { i })));
    expect(runner.semaphores['persona.run'].maxSeen).toBe(2);
  });

  it('retries infrastructure failures only', async () => {
    let n = 0;
    const events: string[] = [];
    const runner = new JobRunner({
      retryBackoffMs: 1,
      onEvent: (e) => events.push(`${e.event}:${e.attempt}`),
    }).register('persona.run', async () => {
      n += 1;
      if (n < 3) throw new InfraError('browser failed to launch');
      return 'ok';
    });
    expect(await runner.trigger('persona.run', {})).toBe('ok');
    expect(events).toEqual(['start:1', 'retry:1', 'start:2', 'retry:2', 'start:3', 'done:3']);
    let m = 0;
    const r2 = new JobRunner({ retryBackoffMs: 1 }).register('persona.run', async () => {
      m += 1;
      throw new Error('a plain bug');
    });
    await expect(r2.trigger('persona.run', {})).rejects.toThrow('a plain bug');
    expect(m).toBe(1);
  });

  it('enforces max duration', async () => {
    const runner = new JobRunner().register('persona.run', () => new Promise(() => undefined), {
      maxDurationMs: () => 50,
    });
    await expect(runner.trigger('persona.run', {})).rejects.toThrow(TaskTimeoutError);
  });
});

describe('orchestrate → persona.run ×5 → synthesize, recorded in Postgres (PGlite)', () => {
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

  const scripted = (title: string) =>
    new FakeModel([
      reply({ turn: 0 }, 'Look.', [{ name: 'screenshot', input: {} }]),
      reply({ turn: 1 }, 'Found something.', [
        {
          name: 'report_issue',
          input: {
            severity: 'major',
            category: 'usability',
            title,
            detail: 'Hard to tell what to do first.',
            ref: null,
          },
        },
        { name: 'finish', input: { outcome: 'gave_up', reason: 'Not sure where to start.' } },
      ]),
    ]);

  async function start(runId: string, count: number) {
    const cast = listBuiltinPersonas().slice(0, count);
    const config = RunConfig.parse({
      url: `${app.url}/?clean=1`,
      goal: 'Sign up',
      allowlist: defaultAllowlist(app.url),
    });
    await repo.createRun({ id: runId, config, personas: cast });
    return cast;
  }

  it('a 5-persona run completes, records everything and merges duplicate issues', async () => {
    await start('five', 5);
    const store = new LocalFsArtifactStore(await mkdtemp(join(tmpdir(), 'hallway-jobs-art-')), 'k');
    const runner = registerTasks(new JobRunner({ concurrency: { 'persona.run': 3 } }), {
      repo,
      store,
      rootDir: await mkdtemp(join(tmpdir(), 'hallway-jobs-')),
      // Four personas report the same problem in slightly different words; one reports another.
      modelFor: (p) =>
        scripted(
          p.id === 'slow-connection'
            ? 'Pages load slowly'
            : p.id === 'keyboard-only'
              ? 'Unclear where to start on the landing page'
              : 'Unclear where to start',
        ),
    });
    const t = Date.now();
    const result = await runner.trigger('run.orchestrate', { runId: 'five' });
    expect(result).toEqual({ status: 'succeeded', failedPersonas: [] });
    expect(runner.semaphores['persona.run'].maxSeen).toBeLessThanOrEqual(3);
    const r = await repo.getRun('five');
    expect(r?.run.status).toBe('succeeded');
    expect(r?.personas.every((p) => p.status === 'done' && p.traceKey?.endsWith('trace.zip'))).toBe(
      true,
    );
    expect(await repo.issuesFor('five')).toHaveLength(5);
    const report = Report.parse(r?.run.report);
    expect(report.issues.length).toBeLessThan(5);
    expect(report.issues[0]!.evidence.length).toBeGreaterThanOrEqual(3);
    expect(report.personaOutcomes).toHaveLength(5);
    expect(Date.now() - t).toBeLessThan(10 * 60_000);
  }, 180_000);

  it('one persona crashing does not fail the whole run', async () => {
    const cast = await start('crash', 3);
    const crashing = cast[1]!.id;
    const runner = registerTasks(new JobRunner({ retryBackoffMs: 1 }), {
      repo,
      rootDir: await mkdtemp(join(tmpdir(), 'hallway-jobs-')),
      modelFor: (p) => {
        if (p.id === crashing) throw new Error('browser could not start');
        return scripted('Unclear where to start');
      },
    });
    const result = await runner.trigger('run.orchestrate', { runId: 'crash' });
    expect(result).toEqual({ status: 'succeeded', failedPersonas: [crashing] });
    const r = await repo.getRun('crash');
    expect(r?.run.status).toBe('succeeded');
    const failed = r?.personas.find((p) => p.personaKey === crashing);
    expect(failed).toMatchObject({
      status: 'failed',
      outcome: { status: 'blocked', blockedBy: 'error' },
    });
    expect(failed?.error).toContain('browser could not start');
    expect(
      Report.parse(r?.run.report).personaOutcomes.find((o) => o.personaId === crashing)?.outcome
        .status,
    ).toBe('blocked');
  }, 180_000);
});
