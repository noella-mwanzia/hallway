import { PersonaConstraints } from '@hallway/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LocalPlaywrightSession } from '../src/browser';
import { PageSnapshotter, StaleRefError } from '../src/snapshot';
import { startDemoBuggy, type DemoBuggy } from './support/demo-buggy';

let app: DemoBuggy;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());

const desktop = PersonaConstraints.parse({ viewport: { width: 1280, height: 800 } });
const mobile = PersonaConstraints.parse({ viewport: { width: 375, height: 812 }, isMobile: true });

async function session(constraints = desktop, bugs = 'on') {
  const s = await LocalPlaywrightSession.start({
    constraints,
    allowlist: [app.host],
    blockPaymentUrls: true,
  });
  await s.page.goto(`${app.url}/?bugs=${bugs}`);
  return s;
}

async function loginSeed(s: LocalPlaywrightSession) {
  const r = await s.page.request.post(`${app.url}/api/login`, {
    data: { email: 'demo@tasklet.test', password: 'tasklet-demo-1' },
  });
  expect(r.ok()).toBe(true);
}

describe('snapshot on demo-buggy', () => {
  it('dashboard is under 3k tokens and exposes the unnamed delete button (bug 5)', async () => {
    const s = await session();
    try {
      await loginSeed(s);
      await s.page.goto(`${app.url}/dashboard`);
      await s.page.getByText('Water the plants').waitFor();
      const snap = await new PageSnapshotter(s.page).take();
      if (process.env.SHOW_SNAPSHOT) console.log(snap.text);
      expect(snap.estimatedTokens).toBeLessThan(3000);
      expect(snap.truncated).toBe(false);
      expect(snap.text).toContain('- heading "Demo" [level=1]');
      expect(snap.text).toMatch(/- button "\+ New task" \[ref=e\d+\]/);
      // Three task rows, each with a button that has no name: the bug is visible, not papered over.
      expect(snap.text.match(/- button \[ref=e\d+\]/g)).toHaveLength(3);
    } finally {
      await s.close();
    }
  }, 60_000);

  it('names the delete button in clean mode', async () => {
    const s = await session(desktop, 'off');
    try {
      await loginSeed(s);
      await s.page.goto(`${app.url}/dashboard`);
      await s.page.getByText('Water the plants').waitFor();
      const snap = await new PageSnapshotter(s.page).take();
      expect(snap.text).toMatch(/- button "Delete \\"Water the plants\\"" \[ref=e\d+\]/);
      expect(snap.text.match(/- button \[ref=e\d+\]/g)).toBeNull();
    } finally {
      await s.close();
    }
  }, 60_000);

  it('resolves refs to locators and reports stale refs clearly', async () => {
    const s = await session();
    try {
      await s.page.goto(`${app.url}/login`);
      const snapper = new PageSnapshotter(s.page);
      const snap = await snapper.take();
      const email = [...snap.refs.values()].find((r) => r.role === 'textbox' && r.name === 'Email');
      expect(email).toBeDefined();
      await (await snapper.resolve(email!.ref)).fill('x@y.test');
      expect(await s.page.getByLabel('Email').inputValue()).toBe('x@y.test');
      await expect(snapper.resolve('e999')).rejects.toThrow(StaleRefError);
      await s.page.goto(`${app.url}/signup`);
      await expect(snapper.resolve(email!.ref)).rejects.toThrow(
        /no longer exists|not in the latest/,
      );
      const after = await snapper.take();
      expect(after.generation).toBe(snap.generation + 1);
      expect(after.text).toContain('textbox "Your name"');
    } finally {
      await s.close();
    }
  }, 60_000);

  it('marks what a phone user cannot see: CTA below the fold (bug 7), error off-screen (bug 3)', async () => {
    const s = await session(mobile, 'only:cta-below-fold,offscreen-mobile-error');
    try {
      await loginSeed(s);
      await s.page.goto(`${app.url}/dashboard`);
      await s.page.getByText('Water the plants').waitFor();
      const snapper = new PageSnapshotter(s.page);
      expect((await snapper.take()).text).toMatch(
        /- button "\+ New task" \[ref=e\d+\] \[below fold\]/,
      );
      await s.page.request.post(`${app.url}/api/logout`);
      await s.page.goto(`${app.url}/login`);
      await s.page.getByLabel('Email').fill('nobody@tasklet.test');
      await s.page.getByLabel('Password').fill('wrong-password-1');
      await s.page.getByRole('button', { name: 'Log in' }).click();
      await s.page.getByRole('main').getByRole('alert').waitFor({ state: 'attached' });
      expect((await snapper.take()).text).toMatch(/- alert \[off-screen\]/);
    } finally {
      await s.close();
    }
  }, 60_000);

  it('never shows a password value', async () => {
    const s = await session();
    try {
      await s.page.goto(`${app.url}/login`);
      await s.page.getByLabel('Password').fill('super-secret-9');
      const snap = await new PageSnapshotter(s.page).take();
      expect(snap.text).not.toContain('super-secret-9');
    } finally {
      await s.close();
    }
  }, 60_000);
});
