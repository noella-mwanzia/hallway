import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { LiveModelRefusedError, loadPersona } from '@hallway/agent';
import { PersonaRunRecord } from '@hallway/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import { buildConfig, buildProgram, chooseModel, runCommand } from '../src';

describe('hallway run: options', () => {
  it('builds the run config: start host always allowed, extra domains, limits', () => {
    const cfg = buildConfig({
      url: 'http://localhost:4100/',
      goal: 'Sign up',
      persona: 'keyboard-only',
      allow: ['cdn.example.com'],
      maxSteps: 12,
      maxMinutes: 2,
      maxCost: 0.5,
    });
    expect(cfg.allowlist).toEqual(['localhost:4100', '127.0.0.1:4100', 'cdn.example.com']);
    expect(cfg.limits).toMatchObject({ maxSteps: 12, maxWallClockMs: 120_000, maxCostUsd: 0.5 });
  });

  it('is offline by default and refuses live without a key', () => {
    const persona = loadPersona('keyboard-only');
    const opts = { url: 'http://localhost:4100/', goal: 'Sign up', persona: 'keyboard-only' };
    expect(chooseModel(opts, persona, {}).offline).toBe(true);
    expect(chooseModel(opts, persona, { ANTHROPIC_API_KEY: 'sk-placeholder' }).model.kind).toBe(
      'fake',
    );
    expect(() => chooseModel(opts, persona, { HALLWAY_LIVE: '1' })).toThrow(LiveModelRefusedError);
  });

  it('parses the gate command and --headed', async () => {
    const program = buildProgram();
    let seen: Record<string, unknown> = {};
    program.commands
      .find((c) => c.name() === 'run')!
      .action((o: Record<string, unknown>) => {
        seen = o;
      });
    await program.parseAsync([
      'node',
      'hallway',
      'run',
      '--persona',
      'impatient-mobile',
      '--url',
      'http://localhost:4100',
      '--goal',
      'Sign up',
      '--allow',
      'a.test',
      '--allow',
      'b.test',
      '--max-steps',
      '9',
      '--headed',
    ]);
    expect(seen).toMatchObject({
      persona: 'impatient-mobile',
      url: 'http://localhost:4100',
      goal: 'Sign up',
      allow: ['a.test', 'b.test'],
      maxSteps: 9,
      headed: true,
    });
  });
});

describe('hallway run: end to end against demo-buggy (offline)', () => {
  let app: DemoBuggy;
  beforeAll(async () => {
    app = await startDemoBuggy();
  }, 60_000);
  afterAll(() => app?.stop());

  it.each(['impatient-mobile', 'keyboard-only', 'careful-first-timer'])(
    '%s: completes and writes every artifact',
    async (persona) => {
      const out = await mkdtemp(join(tmpdir(), 'hallway-cli-'));
      let printed = '';
      const { result, dir } = await runCommand(
        {
          url: `${app.url}/`,
          goal: 'Sign up and create your first task',
          persona,
          out,
          runId: `gate-${persona}`,
        },
        (s) => void (printed += s),
      );
      expect(result.outcome.status).not.toBe('blocked');
      for (const f of [
        'steps.jsonl',
        'issues.json',
        'usage.json',
        'result.json',
        'transcript.json',
        'trace.zip',
        'video.webm',
      ]) {
        expect(existsSync(join(dir, f)), f).toBe(true);
      }
      expect(
        PersonaRunRecord.parse(JSON.parse(readFileSync(join(dir, 'result.json'), 'utf8')))
          .personaId,
      ).toBe(persona);
      expect(printed).toContain('Offline mode');
      expect(printed).toContain('Summary');
      expect(printed).toMatch(/\n\s+0 navigate /);
      expect(printed).toContain(`npx playwright show-trace ${dir}/trace.zip`);
    },
    120_000,
  );

  it('respects the allowlist and the step limit', async () => {
    const out = await mkdtemp(join(tmpdir(), 'hallway-cli-'));
    const { result } = await runCommand(
      { url: `${app.url}/`, goal: 'Explore', persona: 'careful-first-timer', out, maxSteps: 2 },
      () => undefined,
    );
    expect(result.outcome).toMatchObject({ status: 'blocked', blockedBy: 'max_steps' });
    expect(result.steps.length).toBe(3);
    expect(result.steps.every((s) => !s.url || s.url.startsWith(app.url))).toBe(true);
  }, 120_000);
});
