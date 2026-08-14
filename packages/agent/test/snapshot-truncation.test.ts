import { PersonaConstraints } from '@hallway/shared';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { LocalPlaywrightSession } from '../src/browser';
import { PageSnapshotter } from '../src/snapshot';
import { startFixtureServer, type FixtureServer } from './support/fixture-server';

let server: FixtureServer;
beforeAll(async () => {
  server = await startFixtureServer();
});
afterAll(() => server.close());

it('trims a long page to the cap, keeping the modal dialog and saying so', async () => {
  const constraints = PersonaConstraints.parse({ viewport: { width: 1280, height: 800 } });
  const s = await LocalPlaywrightSession.start({
    constraints,
    allowlist: [server.host],
    blockPaymentUrls: true,
  });
  try {
    await s.page.goto(`${server.url}/long`);
    const snap = await new PageSnapshotter(s.page).take({ maxTokens: 1500 });
    expect(snap.truncated).toBe(true);
    expect(snap.estimatedTokens).toBeLessThanOrEqual(1500);
    expect(snap.text).toMatch(
      /- dialog "Cookie choices" \[ref=e\d+\]|- dialog "Cookie choices" \[modal\]/,
    );
    expect(snap.text).toMatch(/- button "Accept" \[ref=e\d+\]/);
    expect(snap.text).toMatch(/- button "Decline" \[ref=e\d+\]/);
    expect(snap.text).toContain('- heading "Archive" [level=1]');
    expect(snap.text).toMatch(/snapshot trimmed: \d+ less important lines left out/);
    // Full snapshot without a cap really is bigger.
    const full = await new PageSnapshotter(s.page).take({ maxTokens: 100_000 });
    expect(full.estimatedTokens).toBeGreaterThan(5000);
  } finally {
    await s.close();
  }
}, 60_000);
