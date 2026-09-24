import { mkdtemp, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PersonaConstraints } from '@hallway/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hostResolverRules, LocalPlaywrightSession } from '../src/browser';
import { startFixtureServer, type FixtureServer } from './support/fixture-server';

let server: FixtureServer;
beforeAll(async () => {
  server = await startFixtureServer();
});
afterAll(() => server.close());

const desktop = PersonaConstraints.parse({ viewport: { width: 1280, height: 800 } });

describe('hostResolverRules', () => {
  it('lets only allowlisted hostnames resolve', () => {
    expect(
      hostResolverRules([
        'app.example.com',
        '*.cdn.example.com:443',
        '127.0.0.1:4100',
        'localhost:4100',
      ]),
    ).toBe(
      'MAP * ~NOTFOUND, EXCLUDE app.example.com, EXCLUDE *.cdn.example.com, EXCLUDE 127.0.0.1, EXCLUDE localhost',
    );
  });
});

describe('LocalPlaywrightSession', () => {
  it('blocks and reports an off-allowlist navigation and subresource', async () => {
    const s = await LocalPlaywrightSession.start({
      constraints: desktop,
      allowlist: [server.host],
      blockPaymentUrls: true,
    });
    try {
      await s.page.goto(server.url);
      expect(s.takeBlocked()).toEqual([
        expect.objectContaining({
          url: 'https://tracker.example.net/pixel.png',
          reason: 'off_allowlist',
          navigation: false,
        }),
      ]);
      await expect(s.page.goto('https://example.com/')).rejects.toThrow(/ERR_ABORTED/);
      await s.page.getByRole('link', { name: 'Leave the site' }).click({ timeout: 5000 });
      await s.page.waitForTimeout(300);
      // The persona stays where it was, on the real page.
      expect(await s.page.title()).toBe('Fixture home');
      expect(s.page.url()).toBe(`${server.url}/`);
      const blocked = s.takeBlocked();
      expect(blocked.map((b) => [b.url, b.reason, b.navigation])).toEqual([
        ['https://example.com/', 'off_allowlist', true],
        ['https://example.com/', 'off_allowlist', true],
      ]);
    } finally {
      await s.close();
    }
  }, 30_000);

  it('blocks redirects off the allowlist, including after an allowed hop, and follows allowed ones', async () => {
    const s = await LocalPlaywrightSession.start({
      constraints: desktop,
      allowlist: [server.host],
      blockPaymentUrls: true,
    });
    try {
      await s.page.goto(`${server.url}/index`);
      // The blocked hop fails to resolve; the session puts the page back and lets callers wait for it.
      for (const path of ['/redirect-out', '/redirect-hop']) {
        await expect(s.page.goto(`${server.url}${path}`)).rejects.toThrow(
          /ERR_NAME_NOT_RESOLVED|ERR_ABORTED/,
        );
        await s.waitForRestore();
        expect(s.page.url()).toBe(`${server.url}/index`);
      }
      expect(await s.page.title()).toBe('Fixture home');
      expect(
        s
          .takeBlocked()
          .filter((b) => b.navigation)
          .map((b) => [b.url, b.reason]),
      ).toEqual([
        ['https://example.com/landed', 'off_allowlist'],
        ['https://example.com/landed', 'off_allowlist'],
      ]);
      await s.page.goto(`${server.url}/redirect-in`);
      expect(s.page.url()).toBe(`${server.url}/index`);
      expect(await s.page.title()).toBe('Fixture home');
    } finally {
      await s.close();
    }
  }, 30_000);

  it('target=_blank links and window.open never crash the run or open anything (popups)', async () => {
    const s = await LocalPlaywrightSession.start({
      constraints: desktop,
      allowlist: [server.host],
      blockPaymentUrls: true,
    });
    try {
      await s.page.goto(`${server.url}/popups`);
      await s.page.getByRole('link', { name: 'Contact support' }).click();
      await s.page.getByRole('link', { name: 'Same-site new tab' }).click();
      await s.page.getByRole('button', { name: 'Open window' }).click();
      await s.page.waitForTimeout(800);
      expect(s.context.pages()).toEqual([s.page]);
      expect(s.page.url()).toBe(`${server.url}/popups`);
      const reasons = s.takeBlocked().map((b) => b.reason);
      expect(reasons.filter((r) => r === 'popup').length).toBeGreaterThanOrEqual(3);
    } finally {
      await s.close();
    }
  }, 30_000);

  it('blocks payment URLs on an allowlisted host, unless turned off', async () => {
    const s = await LocalPlaywrightSession.start({
      constraints: desktop,
      allowlist: [server.host],
      blockPaymentUrls: true,
    });
    try {
      await expect(s.page.goto(`${server.url}/checkout`)).rejects.toThrow(/ERR_ABORTED/);
      expect(s.takeBlocked()).toEqual([
        expect.objectContaining({ reason: 'payment_url', navigation: true }),
      ]);
    } finally {
      await s.close();
    }
    const open = await LocalPlaywrightSession.start({
      constraints: desktop,
      allowlist: [server.host],
      blockPaymentUrls: false,
    });
    try {
      const res = await open.page.goto(`${server.url}/checkout`);
      expect(res?.status()).toBe(404); // reached the server
    } finally {
      await open.close();
    }
  }, 30_000);

  it('slow-3G visibly slows a page load', async () => {
    async function loadMs(network: 'unthrottled' | 'slow-3g') {
      const constraints = PersonaConstraints.parse({
        viewport: { width: 1280, height: 800 },
        network,
      });
      const s = await LocalPlaywrightSession.start({
        constraints,
        allowlist: [server.host],
        blockPaymentUrls: true,
      });
      try {
        const t = Date.now();
        await s.page.goto(`${server.url}/big`, { timeout: 30_000 });
        return Date.now() - t;
      } finally {
        await s.close();
      }
    }
    const fast = await loadMs('unthrottled');
    const slow = await loadMs('slow-3g');
    // 150 KB at 50 KB/s plus 2 s latency: well over 3 s. Unthrottled: tens of ms.
    expect(slow).toBeGreaterThan(3_000);
    // An absolute gap, not a ratio: a busy CI runner makes even the unthrottled load slow.
    expect(slow - fast).toBeGreaterThan(2_500);
  }, 60_000);

  it('applies viewport, locale, time zone and keyboard-only', async () => {
    const constraints = PersonaConstraints.parse({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      locale: 'de-DE',
      timezone: 'Europe/Berlin',
      inputMode: 'keyboard_only',
    });
    const s = await LocalPlaywrightSession.start({
      constraints,
      allowlist: [server.host],
      blockPaymentUrls: true,
    });
    try {
      await s.page.goto(server.url);
      const env = await s.page.evaluate(() => ({
        w: window.innerWidth,
        lang: navigator.language,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
        touch: navigator.maxTouchPoints > 0,
      }));
      expect(env).toEqual({ w: 375, lang: 'de-DE', tz: 'Europe/Berlin', touch: true });
      expect(s.mouseEnabled).toBe(false);
    } finally {
      await s.close();
    }
  }, 30_000);

  it('writes a trace and a video into the artifacts dir', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hallway-session-'));
    const s = await LocalPlaywrightSession.start({
      constraints: desktop,
      allowlist: [server.host],
      blockPaymentUrls: true,
      artifactsDir: dir,
    });
    await s.page.goto(server.url);
    await s.page.waitForTimeout(600); // let the recorder capture a few frames
    const out = await s.close();
    expect(s.warnings).toEqual([]);
    expect(out.tracePath).toBe(join(dir, 'trace.zip'));
    expect(out.videoPath).toBe(join(dir, 'video.webm'));
    expect((await stat(out.tracePath!)).size).toBeGreaterThan(1000);
    expect((await stat(out.videoPath!)).size).toBeGreaterThan(0);
  }, 30_000);
});

describe('BrowserbaseSession (HW-401 spike, never connects here)', () => {
  it('refuses to start without Browserbase credentials, before any network call', async () => {
    const { BrowserbaseSession, BrowserbaseRefusedError } = await import('../src/browser');
    await expect(
      BrowserbaseSession.start(
        { constraints: desktop, allowlist: ['example.com'], blockPaymentUrls: true },
        {},
      ),
    ).rejects.toThrow(BrowserbaseRefusedError);
  });
});
