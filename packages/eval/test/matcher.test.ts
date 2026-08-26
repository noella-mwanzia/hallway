import { readFileSync } from 'node:fs';
import { FakeModel } from '@hallway/agent';
import { AnswerKey } from '@hallway/shared';
import { describe, expect, it } from 'vitest';
import {
  candidatesFor,
  HeuristicJudge,
  judgeAgreement,
  labelledToIssue,
  loadLabelledSet,
  matchIssues,
  ModelJudge,
} from '../src';

const key = AnswerKey.parse(
  JSON.parse(readFileSync(new URL('../../../apps/demo-buggy/bugs.json', import.meta.url), 'utf8')),
);
const items = loadLabelledSet();

async function heuristicAgreement() {
  const matches = await matchIssues(
    items.map((i) => ({ issue: labelledToIssue(i) })),
    key,
    new HeuristicJudge(),
  );
  const wrong = matches
    .map((m, i) => ({ id: m.issueId, got: m.bug_id, want: items[i]!.label, why: m.rationale }))
    .filter((w) => w.got !== w.want);
  return { agreement: (matches.length - wrong.length) / matches.length, wrong };
}

describe('labelled set', () => {
  it('has about 40 hand-labelled pairs, labels are real bug ids, every bug and null appear', () => {
    expect(items.length).toBeGreaterThanOrEqual(40);
    const ids = new Set(key.bugs.map((b) => b.id));
    for (const i of items) if (i.label) expect(ids.has(i.label), i.id).toBe(true);
    for (const b of key.bugs)
      expect(
        items.some((i) => i.label === b.id),
        b.id,
      ).toBe(true);
    expect(items.filter((i) => i.label === null).length).toBeGreaterThanOrEqual(10);
  });
});

describe('candidates by location', () => {
  it('limits candidates to bugs on the reported route, all bugs when the route has none', () => {
    const issue = labelledToIssue(items.find((i) => i.id === 'L05')!);
    expect(
      candidatesFor(key, { issue })
        .map((b) => b.id)
        .sort(),
    ).toEqual(['double-click-signup', 'late-password-rules']);
    expect(
      candidatesFor(key, { issue: { ...issue, url: 'http://localhost:4100/setting' } }),
    ).toHaveLength(key.bugs.length);
    expect(candidatesFor(key, { issue: { ...issue, url: undefined } })).toHaveLength(
      key.bugs.length,
    );
  });
});

describe('HeuristicJudge (offline)', () => {
  // Measured, not tuned: the hints were written from the bug descriptions before this set was
  // scored, and are not adjusted to it. 35/40 on 2026-11-26; every miss is a cautious null.
  it('stays at or above its measured agreement (35/40) and never picks a wrong bug', async () => {
    const { agreement, wrong } = await heuristicAgreement();
    if (process.env.SHOW_MISSES) console.log(JSON.stringify({ agreement, wrong }, null, 1));
    expect(agreement).toBeGreaterThanOrEqual(35 / 40);
    expect(wrong.filter((w) => w.got !== null)).toEqual([]);
  });

  it('judgeAgreement reports the same number', async () => {
    const r = await judgeAgreement(new HeuristicJudge(), key);
    expect(r).toMatchObject({ judge: 'heuristic', total: items.length, agree: 35 });
  });
});

describe('ModelJudge (FakeModel; the live agreement check is the owner’s)', () => {
  const issue = labelledToIssue(items.find((i) => i.id === 'L23')!);
  const cands = candidatesFor(key, { issue });

  it('sends a structured-output request and parses the verdict', async () => {
    const model = new FakeModel([
      {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              bug_id: 'date-format-locale',
              confidence: 0.9,
              rationale: 'German date rejected.',
            }),
          },
        ],
      },
    ]);
    const v = await new ModelJudge(model).judge(issue, cands);
    expect(v).toEqual({
      bug_id: 'date-format-locale',
      confidence: 0.9,
      rationale: 'German date rejected.',
    });
    const req = model.calls[0]!;
    expect(req.outputSchema).toMatchObject({ required: ['bug_id', 'confidence', 'rationale'] });
    expect(JSON.stringify(req.outputSchema)).toContain('date-format-locale');
    expect(req.messages[0]!.content).toContain('31.12.2026');
  });

  it('falls back to null on bad JSON, bad shape, or a bug that was not a candidate', async () => {
    for (const text of [
      'not json',
      JSON.stringify({ bug: 'x' }),
      JSON.stringify({ bug_id: 'double-click-signup', confidence: 1, rationale: 'r' }),
    ]) {
      const v = await new ModelJudge(new FakeModel([{ content: [{ type: 'text', text }] }])).judge(
        issue,
        cands,
      );
      expect(v.bug_id).toBeNull();
    }
  });
});
