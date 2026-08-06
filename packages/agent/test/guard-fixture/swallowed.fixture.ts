import { it } from 'vitest';

// A careless test that hides the error. The guard must still fail it.
it('tries to call the Claude API and swallows the error', async () => {
  try {
    await fetch('https://api.anthropic.com/v1/messages', { method: 'POST' });
  } catch {
    // swallowed on purpose
  }
});
