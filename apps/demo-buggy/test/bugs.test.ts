import { describe, expect, it } from 'vitest';
import { BUG_IDS, parseBugSpec, specFromQuery } from '../src/lib/bugs';
import { parseDueDate, parseDueDateUsOnly } from '../src/lib/dates';

describe('bug specs', () => {
  it('defaults to every bug on', () => {
    expect(parseBugSpec(undefined).size).toBe(BUG_IDS.length);
    expect(parseBugSpec('on').size).toBe(BUG_IDS.length);
  });
  it('turns everything off', () => {
    expect(parseBugSpec('off').size).toBe(0);
    expect(parseBugSpec('OFF').size).toBe(0);
  });
  it('turns single bugs off', () => {
    const s = parseBugSpec('-slow-spinner,-save-discards');
    expect(s.has('slow-spinner')).toBe(false);
    expect(s.has('save-discards')).toBe(false);
    expect(s.size).toBe(BUG_IDS.length - 2);
  });
  it('keeps only named bugs, ignoring unknown ids', () => {
    expect([...parseBugSpec('only:modal-focus-trap,nope')]).toEqual(['modal-focus-trap']);
  });
  it('reads ?clean=1 and ?bugs=', () => {
    expect(specFromQuery(new URLSearchParams('clean=1'))).toBe('off');
    expect(specFromQuery(new URLSearchParams('bugs=-slow-spinner'))).toBe('-slow-spinner');
    expect(specFromQuery(new URLSearchParams('x=1'))).toBeUndefined();
  });
});

describe('due dates', () => {
  it('clean parser accepts ISO, European and US formats', () => {
    expect(parseDueDate('2026-12-31')).toBe('2026-12-31');
    expect(parseDueDate('31.12.2026')).toBe('2026-12-31');
    expect(parseDueDate('12/31/2026')).toBe('2026-12-31');
    expect(parseDueDate('31.02.2026')).toBeNull();
  });
  it('buggy parser accepts US only', () => {
    expect(parseDueDateUsOnly('12/31/2026')).toBe('2026-12-31');
    expect(parseDueDateUsOnly('31.12.2026')).toBeNull();
    expect(parseDueDateUsOnly('2026-12-31')).toBeNull();
  });
});
