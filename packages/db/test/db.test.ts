import { readFileSync } from 'node:fs';
import { Persona, Report } from '@hallway/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { EXAMPLE_RUN_ID, openDb, Repo, seedExample, type DbHandle } from '../src';

let h: DbHandle;
let repo: Repo;
beforeEach(async () => {
  h = await openDb({ url: 'memory://' });
  await h.migrate();
  repo = new Repo(h.db);
});
afterEach(() => h.close());

describe('database (PGlite stand-in for Neon)', () => {
  it('migrates from empty and seeds one finished example run (idempotent)', async () => {
    await seedExample(repo);
    await seedExample(repo);
    const r = await repo.getRun(EXAMPLE_RUN_ID);
    expect(r?.run.status).toBe('succeeded');
    expect(r?.personas.map((p) => p.personaKey)).toEqual([
      'careful-first-timer',
      'impatient-mobile',
      'keyboard-only',
    ]);
    expect(Report.parse(r?.run.report).issues).toHaveLength(2);
    expect(r?.run.costUsd).toBeCloseTo(0.18);
    const issues = await repo.issuesFor(EXAMPLE_RUN_ID);
    expect(issues).toHaveLength(4);
    const steps = await repo.stepsFor(
      r!.personas.find((p) => p.personaKey === 'keyboard-only')!.id,
    );
    expect(steps.map((s) => s.idx)).toEqual([0, 1, 2, 3]);
    expect((await repo.listRuns()).map((x) => x.id)).toEqual([EXAMPLE_RUN_ID]);
  });

  it('row types come from the schema, and JSON is checked against the shared schemas on write', async () => {
    const persona = Persona.parse({
      id: 'p',
      name: 'P',
      summary: 's',
      personality: 'A persona used only in this database test here.',
      constraints: { viewport: { width: 1280, height: 800 } },
    });
    const config = {
      url: 'http://localhost:4100/',
      goal: 'Sign up',
      allowlist: ['localhost:4100'],
    };
    await expect(
      repo.createRun({
        id: 'bad',
        config: { ...config, allowlist: [] } as never,
        personas: [persona],
      }),
    ).rejects.toThrow();
    await expect(
      repo.createRun({
        id: 'bad2',
        config: config as never,
        personas: [{ ...persona, id: 'Not A Slug' }],
      }),
    ).rejects.toThrow();
    const { personas } = await repo.createRun({
      id: 'ok',
      config: config as never,
      personas: [persona],
    });
    const pid = personas[0]!.id;
    await expect(
      repo.insertStep(pid, {
        idx: 0,
        tool: 'teleport',
        input: {},
        resultSummary: 'x',
        isError: false,
        at: new Date().toISOString(),
      } as never),
    ).rejects.toThrow();
    await expect(
      repo.insertIssue('ok', pid, {
        id: 'i',
        personaId: 'p',
        stepIdx: 0,
        severity: 'catastrophic',
        category: 'copy',
        title: 'Bad severity',
        detail: 'd',
      } as never),
    ).rejects.toThrow();
    await expect(
      repo.finishPersona(pid, {
        outcome: { status: 'blocked', reason: 'no blockedBy' } as never,
        usage: {
          model: 'm',
          turns: 0,
          inputTokens: 0,
          outputTokens: 0,
          cacheReadInputTokens: 0,
          cacheCreationInputTokens: 0,
          costUsd: 0,
        },
      }),
    ).rejects.toThrow();
    // Nothing invalid got in; the valid run is there.
    expect((await repo.listRuns()).map((r) => r.id)).toEqual(['ok']);
    expect(await repo.stepsFor(pid)).toEqual([]);
  });

  it('has one SQL migration that creates every table', () => {
    const sql = readFileSync(new URL('../drizzle/0000_init.sql', import.meta.url), 'utf8');
    for (const t of ['apps', 'runs', 'personas', 'steps', 'issues'])
      expect(sql).toContain(`CREATE TABLE "${t}"`);
  });
});

describe('custom personas (HW-407)', () => {
  it('saves, updates, lists and rejects invalid profiles', async () => {
    const p = Persona.parse({
      id: 'my-user',
      name: 'My user',
      summary: 's',
      personality: 'A custom persona made in the dashboard for this test.',
      constraints: { viewport: { width: 400, height: 800 } },
    });
    await repo.saveCustomPersona(p);
    await repo.saveCustomPersona({ ...p, name: 'Renamed' });
    expect((await repo.listCustomPersonas()).map((x) => x.name)).toEqual(['Renamed']);
    await expect(
      repo.saveCustomPersona({
        ...p,
        constraints: { ...p.constraints, viewport: { width: 10, height: 10 } },
      }),
    ).rejects.toThrow();
    expect((await repo.getCustomPersona('my-user'))?.constraints.viewport.width).toBe(400);
    await repo.deleteCustomPersona('my-user');
    expect(await repo.listCustomPersonas()).toEqual([]);
  });
});
