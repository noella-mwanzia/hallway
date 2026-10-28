import { openDb, Repo, type DbHandle } from '@hallway/db';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createScenarioRun, ScenarioError } from '../src';

let h: DbHandle;
let repo: Repo;
beforeEach(async () => {
  h = await openDb({ url: 'memory://' });
  await h.migrate();
  repo = new Repo(h.db);
});
afterEach(() => h.close());

describe('saved scenarios (HW-501)', () => {
  beforeEach(async () => {
    for (const d of ['example.app', 'example.com']) {
      await repo.addDomain('default', d);
      await repo.markDomainVerified('default', d, 'dns');
    }
  });

  it('creates a run from a scenario by name, filling {{preview_url}}', async () => {
    await repo.saveScenario({
      name: 'signup',
      url: '{{preview_url}}/signup',
      goal: 'Sign up',
      personas: ['keyboard-only', 'impatient-mobile'],
      allowlist: ['cdn.example.com'],
      limits: { maxSteps: 12 },
    });
    const { runId, config } = await createScenarioRun(repo, 'signup', {
      preview_url: 'https://pr-7.example.app',
    });
    expect(config.url).toBe('https://pr-7.example.app/signup');
    expect(config.allowlist).toEqual(['pr-7.example.app', 'cdn.example.com']);
    expect(config.limits.maxSteps).toBe(12);
    expect(config.limits.maxCostUsd).toBe(2);
    const r = await repo.getRun(runId);
    expect(r?.run.scenarioName).toBe('signup');
    expect(r?.personas.map((p) => p.personaKey).sort()).toEqual([
      'impatient-mobile',
      'keyboard-only',
    ]);
  });

  it('explains what is wrong', async () => {
    await expect(createScenarioRun(repo, 'nope')).rejects.toThrow('No scenario named "nope".');
    await repo.saveScenario({
      name: 'tpl',
      url: '{{preview_url}}/',
      goal: 'Sign up',
      personas: ['keyboard-only'],
    });
    await expect(createScenarioRun(repo, 'tpl')).rejects.toThrow(
      /Missing value for \{\{preview_url\}\}/,
    );
    await repo.saveScenario({
      name: 'ghost',
      url: 'http://localhost:4100/',
      goal: 'Sign up',
      personas: ['ghost'],
    });
    await expect(createScenarioRun(repo, 'ghost')).rejects.toThrow(ScenarioError);
    await expect(
      repo.saveScenario({ name: 'Bad Name', url: 'x', goal: 'Sign up', personas: ['a'] }),
    ).rejects.toThrow();
  });
});
