import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  FakeModel,
  HeuristicSynthesizer,
  latestSnapshot,
  loadPersona,
  refFor,
  reply,
  type ScriptFn,
} from '@hallway/agent';
import { AnswerKey, defaultAllowlist, type Persona } from '@hallway/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import {
  demoBuggyUrls,
  findPreviousEval,
  HeuristicJudge,
  runEval,
  toEvalFile,
  writeEval,
} from '../src';

const key = AnswerKey.parse(
  JSON.parse(readFileSync(new URL('../../../apps/demo-buggy/bugs.json', import.meta.url), 'utf8')),
);

/** Scripted stand-in: try to sign up; report the dead button if it is dead. One persona files a false positive in clean mode. */
function reporter(persona: Persona): ScriptFn {
  return (ctx) => {
    const snap = latestSnapshot(ctx.request.messages);
    const url = /^URL: (.*)$/m.exec(snap)?.[1] ?? '';
    if (ctx.turn === 0)
      return reply(ctx, 'Go to sign up.', [
        { name: 'navigate', input: { url: '/signup' } },
        { name: 'snapshot', input: {} },
      ]);
    if (ctx.turn === 1) {
      return reply(ctx, 'Fill in and submit.', [
        {
          name: 'type',
          input: { ref: refFor(snap, 'textbox', 'Your name'), text: 'Eve Eval', submit: false },
        },
        {
          name: 'type',
          input: {
            ref: refFor(snap, 'textbox', 'Email'),
            text: `eval-${persona.id}-${Date.now()}-${Math.random()}@tasklet.test`,
            submit: false,
          },
        },
        {
          name: 'type',
          input: { ref: refFor(snap, 'textbox', /^Password/), text: 'evaluate123', submit: false },
        },
        { name: 'click', input: { ref: refFor(snap, 'button', 'Sign up'), text: null } },
        { name: 'snapshot', input: {} },
      ]);
    }
    if (url.endsWith('/signup')) {
      return reply(ctx, 'The button did nothing.', [
        {
          name: 'report_issue',
          input: {
            severity: 'blocker',
            category: 'functional',
            title: 'Sign up button does nothing',
            detail: 'Filled the form and clicked Sign up once. Nothing happened, no message.',
            ref: null,
          },
        },
        { name: 'finish', input: { outcome: 'gave_up', reason: 'Could not sign up.' } },
      ]);
    }
    const calls =
      persona.id === 'careful-first-timer'
        ? [
            {
              name: 'report_issue',
              input: {
                severity: 'nit',
                category: 'copy',
                title: 'Workspace concept not explained',
                detail: 'I am asked for a workspace name but nothing says what it is.',
                ref: null,
              },
            },
          ]
        : [];
    return reply(ctx, 'Signed up.', [
      ...calls,
      { name: 'finish', input: { outcome: 'succeeded', reason: 'Signed up.' } },
    ]);
  };
}

let app: DemoBuggy;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());

describe('runEval end to end (offline, scripted)', () => {
  it('runs buggy and clean modes, matches issues, and computes the metrics by the book', async () => {
    const personas = [loadPersona('impatient-mobile'), loadPersona('careful-first-timer')];
    const root = await mkdtemp(join(tmpdir(), 'hallway-eval-'));
    const { buggyUrl, cleanUrl } = demoBuggyUrls(`${app.url}/`);
    const { runs, metrics } = await runEval({
      buggyUrl,
      cleanUrl,
      goal: 'Sign up',
      allowlist: defaultAllowlist(app.url),
      personas,
      repeats: 1,
      key,
      modelFor: (p) => new FakeModel(reporter(p)),
      judge: new HeuristicJudge(),
      rootDir: root,
      synthesizer: new HeuristicSynthesizer(),
    });
    expect(runs.map((r) => `${r.personaId}/${r.mode}/${r.outcome.status}`)).toEqual([
      'impatient-mobile/buggy/gave_up',
      'careful-first-timer/buggy/gave_up',
      'impatient-mobile/clean/succeeded',
      'careful-first-timer/clean/succeeded',
    ]);
    // Both found double-click-signup: 1 of 10 bugs. 2 matched of 3 issues (1 clean false positive).
    expect(metrics.castRecall).toBeCloseTo(0.1);
    expect(metrics.precision).toBeCloseTo(2 / 3);
    expect(metrics.falsePositivesClean).toBe(1);
    expect(metrics.personas.find((p) => p.personaId === 'impatient-mobile')?.recall).toBeCloseTo(
      1 / 3,
    );
    expect(metrics.personas.find((p) => p.personaId === 'careful-first-timer')?.recall).toBeCloseTo(
      1 / 6,
    );
    expect(metrics.bugs.find((b) => b.bugId === 'double-click-signup')).toMatchObject({
      repeatsFound: 1,
      foundBy: ['careful-first-timer', 'impatient-mobile'],
    });
    expect(metrics.goalSuccessClean).toBe(1);
    // The synthesized report is scored too: 2 raw reports of the same bug → 1 merged issue.
    expect(metrics.report).toEqual({
      synthesizer: 'heuristic',
      recall: 0.1,
      precision: 1,
      rawIssuesPerRepeat: 2,
      mergedIssuesPerRepeat: 1,
      duplicatesLeft: 0,
    });

    // Report files, with comparison against the previous eval of the same app.
    const evals = await mkdtemp(join(tmpdir(), 'hallway-evals-'));
    const meta = {
      date: '2026-11-26',
      app: 'demo-buggy',
      goal: 'Sign up',
      model: 'OFFLINE',
      judge: 'heuristic' as const,
      offline: true,
    };
    const first = await writeEval(evals, toEvalFile({ ...meta, label: 'a' }, metrics, runs));
    expect(first.previous).toBeUndefined();
    const second = await writeEval(evals, toEvalFile({ ...meta, label: 'b' }, metrics, runs));
    expect(second.previous).toBe('2026-11-26-a.json');
    const md = readFileSync(second.md, 'utf8');
    expect(md).toContain('| Cast recall | 10.0% (+0.0 pts) | ≥ 60.0% | not met |');
    expect(md).toContain('Sign up button does nothing → double-click-signup');
    expect(md).toContain('Workspace concept not explained → false positive (clean mode)');
    expect(md).toContain('| double-click-signup | ');
    expect(md).toContain('## Synthesized report (heuristic)');
    expect(findPreviousEval(evals, 'demo-buggy')?.file).toBe('2026-11-26-b.json');
    expect(existsSync(first.json)).toBe(true);
  }, 180_000);
});
