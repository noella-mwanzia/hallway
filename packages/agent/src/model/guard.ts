export type LiveEnv = Readonly<Record<string, string | undefined>>;

export class LiveModelRefusedError extends Error {
  constructor(missing: string[]) {
    super(
      `Live model calls are off (missing: ${missing.join(', ')}). ` +
        'Hallway only talks to the Claude API when the owner sets HALLWAY_LIVE=1 and their own ANTHROPIC_API_KEY. ' +
        'The live checks to run are listed in docs/owner-inbox.md under "Live checks to run".',
    );
    this.name = 'LiveModelRefusedError';
  }
}

/** Returns the API key if, and only if, live mode is explicitly enabled. */
export function assertLiveAllowed(env: LiveEnv): string {
  const missing: string[] = [];
  if (env.HALLWAY_LIVE !== '1') missing.push('HALLWAY_LIVE=1');
  const key = env.ANTHROPIC_API_KEY;
  if (!key) missing.push('ANTHROPIC_API_KEY');
  if (missing.length > 0 || !key) throw new LiveModelRefusedError(missing);
  return key;
}

export function liveRequested(env: LiveEnv): boolean {
  return env.HALLWAY_LIVE === '1';
}
