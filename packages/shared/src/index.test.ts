import { describe, expect, it } from 'vitest';
import { HALLWAY_VERSION } from './index';

describe('shared', () => {
  it('exports a version', () => {
    expect(HALLWAY_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
