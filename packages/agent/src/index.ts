import { HALLWAY_VERSION, type Persona, type RunConfig } from '@hallway/shared';

export * from './model';

export const agentPackage = { name: '@hallway/agent', version: HALLWAY_VERSION } as const;

/** What one persona run needs. The loop itself lands in HW-104. */
export interface PersonaRunRequest {
  config: RunConfig;
  persona: Persona;
}
export * from './browser';
export * from './snapshot';
export * from './tools';
export * from './agent';
export * from './recorder';
export * from './run-to-dir';
export * from './personas';
export * from './offline';
export * from './synthesize';
