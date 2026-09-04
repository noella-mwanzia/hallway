import type { Issue } from '@hallway/shared';
import { describe, expect, it } from 'vitest';
import { FakeModel } from '../src/model';
import { HeuristicSynthesizer, ModelSynthesizer, type SynthesisInput } from '../src/synthesize';

const issue = (
  id: string,
  personaId: string,
  title: string,
  path = '/signup',
  severity: Issue['severity'] = 'major',
): Issue => ({
  id,
  personaId,
  stepIdx: 3,
  severity,
  category: 'functional',
  title,
  detail: `${title}.`,
  url: `http://localhost:4100${path}`,
});
const input: SynthesisInput = {
  goal: 'Sign up and create a task',
  personas: [
    {
      personaId: 'impatient-mobile',
      name: 'Impatient',
      outcome: { status: 'gave_up', reason: 'Could not sign up' },
      steps: 6,
      costUsd: 0.4,
    },
    {
      personaId: 'keyboard-only',
      name: 'Keyboard',
      outcome: { status: 'blocked', blockedBy: 'error', reason: 'Stuck' },
      steps: 5,
      costUsd: 0.3,
    },
    {
      personaId: 'careful-first-timer',
      name: 'Careful',
      outcome: { status: 'succeeded', reason: 'Done' },
      steps: 12,
      costUsd: 0.6,
    },
  ],
  issues: [
    issue(
      'impatient-mobile-1',
      'impatient-mobile',
      'Sign up button does nothing',
      '/signup',
      'blocker',
    ),
    issue('keyboard-only-1', 'keyboard-only', "Can't submit the sign-up form with the keyboard"),
    issue(
      'careful-first-timer-1',
      'careful-first-timer',
      'Account only created after a double click',
    ),
    issue(
      'careful-first-timer-2',
      'careful-first-timer',
      'Delete buttons have no name',
      '/dashboard',
    ),
  ],
};
const answer = (groups: unknown[], summary = 'Two of three personas could not sign up.') =>
  new FakeModel([{ content: [{ type: 'text', text: JSON.stringify({ summary, groups }) }] }]);

describe('ModelSynthesizer (FakeModel offline; live merge check is the owner’s)', () => {
  it('the same bug found by 3 personas shows up once, with 3 pieces of evidence', async () => {
    const model = answer([
      {
        issue_ids: ['impatient-mobile-1', 'keyboard-only-1', 'careful-first-timer-1'],
        title: 'Sign up only works with a double click',
        detail: 'A single click or Enter does nothing.',
        category: 'functional',
        severity: 'blocker',
      },
      {
        issue_ids: ['careful-first-timer-2'],
        title: 'Delete buttons have no accessible name',
        detail: 'Icon-only.',
        category: 'accessibility',
        severity: 'major',
      },
    ]);
    const report = await new ModelSynthesizer(model).synthesize(input);
    expect(report.issues).toHaveLength(2);
    const top = report.issues[0]!;
    expect(top).toMatchObject({
      id: 'm1',
      title: 'Sign up only works with a double click',
      severity: 'blocker',
      score: 24,
      personas: ['careful-first-timer', 'impatient-mobile', 'keyboard-only'],
    });
    expect(top.evidence).toEqual([
      { personaId: 'impatient-mobile', issueId: 'impatient-mobile-1', stepIdx: 3 },
      { personaId: 'keyboard-only', issueId: 'keyboard-only-1', stepIdx: 3 },
      { personaId: 'careful-first-timer', issueId: 'careful-first-timer-1', stepIdx: 3 },
    ]);
    expect(report.personaOutcomes.map((o) => [o.personaId, o.issueCount])).toEqual([
      ['impatient-mobile', 1],
      ['keyboard-only', 1],
      ['careful-first-timer', 2],
    ]);
    const req = model.calls[0]!;
    expect(req.outputSchema).toBeDefined();
    expect(JSON.stringify(req.messages)).toContain('keyboard-only-1');
  });

  it('keeps issues the model left out, on their own', async () => {
    const report = await new ModelSynthesizer(
      answer([
        {
          issue_ids: ['impatient-mobile-1', 'keyboard-only-1'],
          title: 'Sign up dead',
          detail: 'd',
          category: 'functional',
          severity: 'blocker',
        },
      ]),
    ).synthesize(input);
    expect(report.issues.flatMap((i) => i.evidence.map((e) => e.issueId)).sort()).toEqual(
      input.issues.map((i) => i.id).sort(),
    );
  });

  it.each([
    [
      'unknown issue id',
      [{ issue_ids: ['nope'], title: 'x x', detail: 'd', category: 'copy', severity: 'nit' }],
    ],
    [
      'issue in two groups',
      [
        {
          issue_ids: ['keyboard-only-1'],
          title: 'a a',
          detail: 'd',
          category: 'copy',
          severity: 'nit',
        },
        {
          issue_ids: ['keyboard-only-1'],
          title: 'b b',
          detail: 'd',
          category: 'copy',
          severity: 'nit',
        },
      ],
    ],
  ])('falls back to the heuristic synthesizer on %s', async (why, groups) => {
    const s = new ModelSynthesizer(answer(groups));
    const report = await s.synthesize(input);
    expect(s.lastFallbackReason).toContain(why.split(' ')[0]);
    expect(report.issues.flatMap((i) => i.evidence).length).toBe(4);
  });

  it('falls back on output that is not JSON', async () => {
    const s = new ModelSynthesizer(
      new FakeModel([{ content: [{ type: 'text', text: 'Here is your report!' }] }]),
    );
    await s.synthesize(input);
    expect(s.lastFallbackReason).toBe('not JSON');
  });
});

describe('HeuristicSynthesizer (offline)', () => {
  it('merges near-identical titles on the same page and ranks by severity × personas', async () => {
    const r = await new HeuristicSynthesizer().synthesize({
      ...input,
      issues: [
        issue('a-1', 'impatient-mobile', 'Sign up button does nothing', '/signup', 'blocker'),
        issue('b-1', 'keyboard-only', 'The sign up button does nothing at all'),
        issue('c-1', 'careful-first-timer', 'Sign up button does nothing when clicked'),
        issue('c-2', 'careful-first-timer', 'Delete buttons have no name', '/dashboard'),
      ],
    });
    expect(r.issues[0]).toMatchObject({
      severity: 'blocker',
      personas: ['careful-first-timer', 'impatient-mobile', 'keyboard-only'],
      score: 24,
    });
    expect(r.issues[0]!.evidence).toHaveLength(3);
    expect(r.issues).toHaveLength(2);
  });
});
