import type { BrowserContext, Page } from '@playwright/test';

let n = 0;
export function uniqueEmail(): string {
  n += 1;
  return `e2e-${Date.now()}-${n}@tasklet.test`;
}

/** Sets the bug spec for this browser context (`off`, `on`, `only:<id>`, `-<id>`). */
export async function setBugs(page: Page, spec: string): Promise<void> {
  await page.goto(`/?bugs=${encodeURIComponent(spec)}`);
}

/** Signs up and finishes onboarding through the API, so a test can start on the dashboard. */
export async function signedIn(page: Page, opts: { onboard?: boolean } = {}): Promise<string> {
  const email = uniqueEmail();
  const r = await page.request.post('/api/signup', {
    data: { name: 'Erin Tester', email, password: 'longenough1' },
  });
  if (!r.ok()) throw new Error(`signup failed: ${await r.text()}`);
  if (opts.onboard !== false) {
    await page.request.post('/api/onboarding', { data: { workspace: 'Home' } });
  }
  return email;
}

export async function throttleSlow3g(context: BrowserContext, page: Page): Promise<void> {
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 2000,
    downloadThroughput: 50_000,
    uploadThroughput: 50_000,
  });
}

export const MOBILE = { width: 375, height: 812 };
