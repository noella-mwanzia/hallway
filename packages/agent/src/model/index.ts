import { FakeModel, type Script } from './fake-model';
import { assertLiveAllowed, liveRequested, type LiveEnv } from './guard';
import { LiveModel } from './live-model';
import type { ModelClient } from './types';

export * from './types';
export * from './fake-model';
export * from './guard';
export * from './pricing';

export interface CreateModelClientOptions {
  /** Ask for the live client explicitly. Still refused without HALLWAY_LIVE=1 + a key. */
  mode?: 'fake' | 'live';
  /** Defaults to process.env. Tests pass their own. */
  env?: LiveEnv;
  /** Script for the FakeModel. */
  script?: Script;
}

/**
 * The one way to get a model client. Returns a FakeModel unless live mode is on.
 * Live mode needs BOTH HALLWAY_LIVE=1 and ANTHROPIC_API_KEY, otherwise this throws.
 */
export function createModelClient(options: CreateModelClientOptions = {}): ModelClient {
  const env = options.env ?? process.env;
  if (options.mode === 'live' || liveRequested(env)) {
    assertLiveAllowed(env);
    return LiveModel.fromEnv(env);
  }
  return new FakeModel(options.script);
}
