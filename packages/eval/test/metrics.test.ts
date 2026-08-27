import type { AnswerKey, Issue } from '@hallway/shared';
import { describe, expect, it } from 'vitest';
import { computeMetrics, expectedBugs, type EvalRun } from '../src';

const bug = (id: string, personas: string[]) => ({
  id,
  flag: id,
  title: `${id} title`,
  category: 'functional' as const,
  severity: 'major' as const,
  route: '/',
  personas,
  mobileOnly: false,
  repro: ['x'],
  expected: 'e',
  actual: 'a',
  hints: [],
});
const key: AnswerKey = {
  app: 't',
  bugs: [bug('a', ['p1']), bug('b', ['p1', 'p2']), bug('c', ['p2']), bug('d', ['p2'])],
};
const personas = [
  { id: 'p1', expectedBugs: [] },
  { id: 'p2', expectedBugs: [] },
];
const issue = (id: string, personaId: string): Issue => ({
  id,
  personaId,
  stepIdx: 1,
  severity: 'major',
  category: 'functional',
  title: 'Something broke',
  detail: 'd',
});

function run(
  personaId: string,
  repeat: number,
  mode: 'buggy' | 'clean',
  found: (string | null)[],
  status: 'succeeded' | 'gave_up' = 'succeeded',
  cost = 1,
): EvalRun {
  const issues = found.map((_, i) => issue(`${personaId}-${repeat}-${mode}-${i}`, personaId));
  return {
    personaId,
    repeat,
    mode,
    outcome: { status, reason: 'r' },
    issues,
    matches: found.map((b, i) => ({
      bug_id: b,
      confidence: 1,
      rationale: 'r',
      issueId: issues[i]!.id,
      personaId,
      judge: 'heuristic' as const,
      candidates: [],
    })),
    costUsd: cost,
    durationMs: 60_000,
  };
}

describe('eval metrics (hand-computed)', () => {
  it('expected bugs come from the answer key plus persona.expectedBugs', () => {
    expect(expectedBugs(key, { id: 'p2', expectedBugs: ['a', 'zzz'] })).toEqual([
      'a',
      'b',
      'c',
      'd',
    ]);
  });

  it('computes cast recall, precision, persona recall, per-bug hit rates and cost per bug', () => {
    const runs = [
      // repeat 1: p1 finds a (+1 unmatched issue); p2 finds b and c. Union {a,b,c} = 3/4.
      run('p1', 1, 'buggy', ['a', null]),
      run('p2', 1, 'buggy', ['b', 'c'], 'gave_up'),
      // repeat 2: p1 finds a, b; p2 finds nothing. Union {a,b} = 2/4.
      run('p1', 2, 'buggy', ['a', 'b']),
      run('p2', 2, 'buggy', [], 'gave_up'),
      // clean: p1 reports one (false positive), p2 none.
      run('p1', 1, 'clean', [null]),
      run('p2', 1, 'clean', []),
    ];
    const m = computeMetrics(runs, key, personas);
    expect(m.castRecall).toBeCloseTo((3 / 4 + 2 / 4) / 2); // 0.625
    // matched buggy issues: a, b, c, a, b = 5; all issues: 2+2+2+0 buggy + 1 clean = 7
    expect(m.precision).toBeCloseTo(5 / 7);
    expect(m.falsePositivesClean).toBe(1);
    expect(m.unmatchedBuggy).toBe(1);
    expect(m.goalSuccessBuggy).toBeCloseTo(0.5);
    expect(m.goalSuccessClean).toBeCloseTo(1);
    // finds per repeat: 3 + 2 = 5; total cost 6 runs × $1
    expect(m.costPerBugFound).toBeCloseTo(6 / 5);
    const p1 = m.personas.find((p) => p.personaId === 'p1')!;
    const p2 = m.personas.find((p) => p.personaId === 'p2')!;
    expect(p1.expected).toEqual(['a', 'b']);
    expect(p1.recall).toBeCloseTo((1 / 2 + 2 / 2) / 2); // 0.75
    expect(p2.recall).toBeCloseTo((2 / 3 + 0) / 2); // 0.333…
    expect(p1.precision).toBeCloseTo(3 / 5); // a, a, b of 5 issues (incl. clean FP)
    expect(m.bugs.find((b) => b.bugId === 'b')).toEqual({
      bugId: 'b',
      hitRateExpected: 2 / 4,
      repeatsFound: 2,
      foundBy: ['p1', 'p2'],
    });
    expect(m.bugs.find((b) => b.bugId === 'd')).toEqual({
      bugId: 'd',
      hitRateExpected: 0,
      repeatsFound: 0,
      foundBy: [],
    });
  });

  it('handles no issues at all', () => {
    const m = computeMetrics([run('p1', 1, 'buggy', []), run('p1', 1, 'clean', [])], key, personas);
    expect(m.precision).toBeNull();
    expect(m.castRecall).toBe(0);
    expect(m.costPerBugFound).toBeNull();
  });
});
