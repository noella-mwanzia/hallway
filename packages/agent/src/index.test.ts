import { describe, expect, it } from 'vitest';
import { Persona, RunConfig } from '@hallway/shared';
import { agentPackage, type PersonaRunRequest } from './index';

describe('workspace imports', () => {
  it('resolves @hallway/shared by workspace name', () => {
    expect(agentPackage.version).toBe('0.0.0');
  });
});

describe('shared types', () => {
  it('builds a run request from shared schemas', () => {
    const req: PersonaRunRequest = {
      config: RunConfig.parse({
        url: 'http://localhost:4100',
        goal: 'Sign up',
        allowlist: ['localhost'],
      }),
      persona: Persona.parse({
        id: 'careful-first-timer',
        name: 'Careful first-timer',
        summary: 'Reads everything.',
        personality: 'You read every word on the page before you click anything at all.',
        constraints: { viewport: { width: 1280, height: 800 } },
      }),
    };
    expect(req.persona.constraints.network).toBe('unthrottled');
  });
});
