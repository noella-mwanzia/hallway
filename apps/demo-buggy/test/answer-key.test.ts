import { readFileSync } from 'node:fs';
import { AnswerKey } from '@hallway/shared';
import { describe, expect, it } from 'vitest';
import { BUG_IDS } from '../src/lib/bugs';

const key = AnswerKey.parse(
  JSON.parse(readFileSync(new URL('../bugs.json', import.meta.url), 'utf8')),
);

describe('bugs.json (answer key)', () => {
  it('validates against AnswerKey from @hallway/shared', () => {
    expect(key.app).toBe('demo-buggy');
    expect(key.bugs.length).toBeGreaterThanOrEqual(10);
  });
  it('matches the bugs planted in the code, one flag each', () => {
    expect(key.bugs.map((b) => b.id).sort()).toEqual([...BUG_IDS].sort());
    for (const b of key.bugs) expect(b.flag).toBe(b.id);
  });
  it('covers at least five categories', () => {
    expect(new Set(key.bugs.map((b) => b.category)).size).toBeGreaterThanOrEqual(5);
  });
  it('is documented in BUGS.md', () => {
    const md = readFileSync(new URL('../BUGS.md', import.meta.url), 'utf8');
    for (const b of key.bugs) expect(md).toContain(`\`${b.id}\``);
  });
});
