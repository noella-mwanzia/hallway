import { describe, expect, it } from 'vitest';
import { agentPackage } from './index';

describe('workspace imports', () => {
  it('resolves @hallway/shared by workspace name', () => {
    expect(agentPackage.version).toBe('0.0.0');
  });
});
