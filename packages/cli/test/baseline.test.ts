import { describe, expect, it } from 'vitest';
import { baselineMarkdown, type BaselineRow } from '../src';

const row = (
  persona: string,
  repeat: number,
  status: 'succeeded' | 'gave_up',
  issues: string[],
): BaselineRow => ({
  persona,
  repeat,
  outcome: { status, reason: 'r' },
  issues: issues.length,
  bySeverity: { blocker: 0, major: issues.length, minor: 0, nit: 0 },
  issueTitles: issues,
  steps: 10,
  costUsd: 0.5,
  durationMs: 60_000,
  dir: 'x',
});

describe('baseline report', () => {
  it('summarises per persona and lists every run and issue', () => {
    const md = baselineMarkdown(
      {
        date: '2026-11-26',
        label: 'baseline',
        url: 'http://localhost:4100/',
        goal: 'Sign up',
        repeats: 2,
        model: 'LIVE · claude-opus-5-5',
        offline: false,
      },
      [
        row('keyboard-only', 1, 'succeeded', ['[major] Dialog traps focus']),
        row('keyboard-only', 2, 'gave_up', []),
      ],
    );
    expect(md).toContain('| keyboard-only | 2 | 1 | 1 | 0 | 0.5 | $0.5000 | 60.0 s |');
    expect(md).toContain('- keyboard-only #1: [major] Dialog traps focus');
    expect(md).not.toContain('Offline run');
  });
  it('labels offline runs as not a quality baseline', () => {
    const md = baselineMarkdown(
      { date: 'd', label: 'l', url: 'u', goal: 'g', repeats: 1, model: 'OFFLINE', offline: true },
      [row('a', 1, 'gave_up', [])],
    );
    expect(md).toContain('it is **not** a quality baseline');
  });
});
