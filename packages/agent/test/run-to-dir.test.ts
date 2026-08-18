import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Issue, Persona, PersonaRunRecord, RunConfig, Step, Usage } from '@hallway/shared';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { FakeModel, type ScriptFn } from '../src/model';
import { runPersonaToDir } from '../src/run-to-dir';
import { startDemoBuggy, type DemoBuggy } from './support/demo-buggy';
import { happyPathScript, reply } from './support/scripted';

let app: DemoBuggy;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());

const persona = Persona.parse({
  id: 'careful-first-timer',
  name: 'Careful first-timer',
  summary: 'Reads everything.',
  personality: 'You read every word on the page before you click anything at all.',
  constraints: { viewport: { width: 1280, height: 800 } },
});

it('writes steps.jsonl, issues.json, screenshots, trace.zip, video.webm and usage.json, all valid', async () => {
  const root = await mkdtemp(join(tmpdir(), 'hallway-runs-'));
  const happy = happyPathScript(`dir-${Date.now()}@tasklet.test`);
  const script: ScriptFn = (ctx) =>
    ctx.turn === 0
      ? reply(ctx, 'The landing page is a bit sparse.', [
          {
            name: 'report_issue',
            input: {
              severity: 'nit',
              category: 'copy',
              title: 'Landing page says little',
              detail: 'One sentence about the product; I wanted to know more before signing up.',
              ref: null,
            },
          },
        ])
      : happy(ctx);
  const config = RunConfig.parse({
    url: `${app.url}/?clean=1`,
    goal: 'Sign up and create your first task.',
    allowlist: [app.host],
  });
  const { result, dir, runId } = await runPersonaToDir({
    config,
    persona,
    model: new FakeModel(script),
    rootDir: root,
    runId: 'run-test-1',
  });

  expect(runId).toBe('run-test-1');
  expect(dir).toBe(join(root, 'run-test-1', 'careful-first-timer'));
  expect(result.outcome.status).toBe('succeeded');

  const steps = (await readFile(join(dir, 'steps.jsonl'), 'utf8'))
    .trim()
    .split('\n')
    .map((l) => Step.parse(JSON.parse(l)));
  expect(steps.map((s) => s.idx)).toEqual(result.steps.map((s) => s.idx));
  const issues = (JSON.parse(await readFile(join(dir, 'issues.json'), 'utf8')) as unknown[]).map(
    (i) => Issue.parse(i),
  );
  expect(issues).toHaveLength(1);
  expect(existsSync(join(dir, issues[0]!.screenshotKey!))).toBe(true);
  const usage = Usage.parse(JSON.parse(await readFile(join(dir, 'usage.json'), 'utf8')));
  const record = PersonaRunRecord.parse(
    JSON.parse(await readFile(join(dir, 'result.json'), 'utf8')),
  );
  expect(record).toMatchObject({
    runId: 'run-test-1',
    personaId: 'careful-first-timer',
    stepCount: steps.length,
    issueCount: 1,
    costUsd: usage.costUsd,
  });
  expect(record.files.trace).toBe('trace.zip');
  expect(record.files.video).toBe('video.webm');

  // Cost matches a hand calculation from the token counts (Opus 5.5: $4 in, $20 out, $0.20 cache read, $5 cache write per MTok).
  const hand =
    (usage.inputTokens * 4 +
      usage.outputTokens * 20 +
      usage.cacheReadInputTokens * 0.2 +
      usage.cacheCreationInputTokens * 5) /
    1_000_000;
  expect(Math.abs(usage.costUsd - hand)).toBeLessThan(1e-5);

  // The trace is a real Playwright trace archive; the video has data.
  const listing = execFileSync('unzip', ['-l', join(dir, 'trace.zip')], { encoding: 'utf8' });
  expect(listing).toMatch(/trace\.trace/);
  expect(listing).toMatch(/trace\.network/);
  expect((await stat(join(dir, 'video.webm'))).size).toBeGreaterThan(10_000);
  const transcript = await readFile(join(dir, 'transcript.json'), 'utf8');
  expect(transcript).toContain('Landing page says little');
}, 120_000);
