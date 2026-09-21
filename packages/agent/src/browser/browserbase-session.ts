import { chromium, type Browser, type BrowserContext, type Page, type Route } from 'playwright';
import { isAllowed, isPaymentUrl, type PersonaConstraints } from '@hallway/shared';
import { NETWORK_PROFILES } from './network';
import type {
  BlockedRequest,
  BrowserSession,
  BrowserSessionOptions,
  SessionArtifacts,
} from './types';

/**
 * HW-401 spike: a hosted browser from Browserbase behind the same BrowserSession interface.
 * Written against Browserbase's public API docs and typechecked; never run here (no account, no
 * spending: Rule 1). It refuses to start without BROWSERBASE_API_KEY and BROWSERBASE_PROJECT_ID.
 *
 * Gap vs LocalPlaywrightSession: we don't launch Chromium, so the DNS-level allowlist
 * (--host-resolver-rules, decision 013) isn't available; only the route guard applies, which
 * misses redirect hops. That gap is one reason decision 018 stays self-hosted.
 */
export class BrowserbaseRefusedError extends Error {}

export class BrowserbaseSession implements BrowserSession {
  readonly blocked: BlockedRequest[] = [];
  private cursor = 0;

  private constructor(
    private readonly browser: Browser,
    readonly context: BrowserContext,
    readonly page: Page,
    private readonly options: BrowserSessionOptions,
    readonly liveViewUrl: string | undefined,
  ) {}

  get constraints(): PersonaConstraints {
    return this.options.constraints;
  }
  get mouseEnabled(): boolean {
    return this.options.constraints.inputMode !== 'keyboard_only';
  }

  static async start(
    options: BrowserSessionOptions,
    env: Readonly<Record<string, string | undefined>> = process.env,
  ): Promise<BrowserbaseSession> {
    const apiKey = env.BROWSERBASE_API_KEY;
    const projectId = env.BROWSERBASE_PROJECT_ID;
    if (!apiKey || !projectId)
      throw new BrowserbaseRefusedError(
        'Browserbase needs BROWSERBASE_API_KEY and BROWSERBASE_PROJECT_ID (see docs/hw-401-browserbase.md).',
      );
    const headers = { 'content-type': 'application/json', 'X-BB-API-Key': apiKey };
    const c = options.constraints;
    const created = (await (
      await fetch('https://api.browserbase.com/v1/sessions', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          projectId,
          browserSettings: { viewport: c.viewport },
          keepAlive: false,
        }),
      })
    ).json()) as { id: string; connectUrl: string };
    const debug = (await (
      await fetch(`https://api.browserbase.com/v1/sessions/${created.id}/debug`, { headers })
    ).json()) as { debuggerFullscreenUrl?: string };
    const browser = await chromium.connectOverCDP(created.connectUrl);
    const context = browser.contexts()[0] ?? (await browser.newContext());
    const page = context.pages()[0] ?? (await context.newPage());
    await page.setViewportSize(c.viewport);
    const session = new BrowserbaseSession(
      browser,
      context,
      page,
      options,
      debug.debuggerFullscreenUrl,
    );
    await context.route('**/*', (route) => session.guard(route));
    if (c.network !== 'unthrottled') {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', NETWORK_PROFILES[c.network]);
    }
    return session;
  }

  private async guard(route: Route): Promise<void> {
    const url = route.request().url();
    const reason = !isAllowed(this.options.allowlist, url)
      ? 'off_allowlist'
      : this.options.blockPaymentUrls && isPaymentUrl(url)
        ? 'payment_url'
        : undefined;
    if (reason) {
      this.blocked.push({
        url,
        reason,
        navigation: route.request().isNavigationRequest(),
        at: new Date().toISOString(),
      });
      await route.abort('aborted').catch(() => undefined);
      return;
    }
    await route.continue().catch(() => undefined);
  }

  takeBlocked(): BlockedRequest[] {
    const out = this.blocked.slice(this.cursor);
    this.cursor = this.blocked.length;
    return out;
  }

  async waitForRestore(): Promise<void> {}

  async close(): Promise<SessionArtifacts> {
    await this.browser.close();
    // Recordings live in Browserbase (session replay); traces/video aren't written locally.
    return {};
  }
}
