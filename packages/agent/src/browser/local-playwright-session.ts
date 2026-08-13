import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page, type Route } from 'playwright';
import { isAllowed, isPaymentUrl, type PersonaConstraints } from '@hallway/shared';
import { NETWORK_PROFILES } from './network';
import type {
  BlockedRequest,
  BlockReason,
  BrowserSession,
  BrowserSessionOptions,
  SessionArtifacts,
} from './types';

export class LocalPlaywrightSession implements BrowserSession {
  readonly blocked: BlockedRequest[] = [];
  /** Non-fatal problems while saving artifacts. */
  readonly warnings: string[] = [];
  private cursor = 0;
  private closed = false;

  private constructor(
    private readonly browser: Browser,
    readonly context: BrowserContext,
    readonly page: Page,
    private readonly options: BrowserSessionOptions,
  ) {}

  get constraints(): PersonaConstraints {
    return this.options.constraints;
  }

  get mouseEnabled(): boolean {
    return this.options.constraints.inputMode !== 'keyboard_only';
  }

  static async start(options: BrowserSessionOptions): Promise<LocalPlaywrightSession> {
    const c = options.constraints;
    if (options.artifactsDir) await mkdir(options.artifactsDir, { recursive: true });
    const browser = await chromium.launch({ headless: !options.headed });
    const record = options.artifactsDir && options.video !== false;
    const context = await browser.newContext({
      viewport: c.viewport,
      screen: c.viewport,
      isMobile: c.isMobile,
      hasTouch: c.isMobile || c.inputMode === 'touch',
      locale: c.locale,
      timezoneId: c.timezone,
      extraHTTPHeaders: { 'Accept-Language': c.locale },
      ...(options.storageState ? { storageState: options.storageState } : {}),
      ...(record
        ? { recordVideo: { dir: join(options.artifactsDir!, '.video'), size: c.viewport } }
        : {}),
    });
    if (options.artifactsDir && options.trace !== false) {
      await context.tracing.start({ screenshots: true, snapshots: true, sources: false });
    }
    const page = await context.newPage();
    const session = new LocalPlaywrightSession(browser, context, page, options);
    await context.route('**/*', (route) => session.guard(route));
    // A popup to anywhere is closed; the agent works in one tab. Same-site popups are reported too.
    context.on('page', (p) => {
      if (p !== page) {
        session.record(p.url() || 'about:blank', 'popup', true);
        void p.close();
      }
    });
    await session.applyNetwork(page);
    return session;
  }

  private async applyNetwork(page: Page): Promise<void> {
    const profile = this.options.constraints.network;
    if (profile === 'unthrottled') return;
    const cdp = await this.context.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', NETWORK_PROFILES[profile]);
  }

  private record(url: string, reason: BlockReason, navigation: boolean): void {
    this.blocked.push({ url, reason, navigation, at: new Date().toISOString() });
  }

  private async guard(route: Route): Promise<void> {
    const req = route.request();
    const url = req.url();
    const navigation = req.isNavigationRequest() && req.frame() === this.page.mainFrame();
    let reason: BlockReason | undefined;
    if (!isAllowed(this.options.allowlist, url)) reason = 'off_allowlist';
    else if (this.options.blockPaymentUrls && isPaymentUrl(url)) reason = 'payment_url';
    if (reason) {
      this.record(url, reason, navigation);
      // ERR_ABORTED leaves the current page in place; other errors swap in Chrome's error page.
      await route.abort(navigation ? 'aborted' : 'blockedbyclient');
      return;
    }
    await route.continue();
  }

  takeBlocked(): BlockedRequest[] {
    const out = this.blocked.slice(this.cursor);
    this.cursor = this.blocked.length;
    return out;
  }

  async close(): Promise<SessionArtifacts> {
    if (this.closed) return {};
    this.closed = true;
    const out: SessionArtifacts = {};
    const dir = this.options.artifactsDir;
    if (dir && this.options.trace !== false) {
      out.tracePath = join(dir, 'trace.zip');
      try {
        await this.context.tracing.stop({ path: out.tracePath });
      } catch (e) {
        delete out.tracePath;
        this.warnings.push(`trace not saved: ${String(e)}`);
      }
    }
    const video = this.page.video();
    await this.context.close();
    if (dir && video) {
      // saveAs waits for the recording to be finalized after the context closes.
      try {
        out.videoPath = join(dir, 'video.webm');
        await video.saveAs(out.videoPath);
        await video.delete();
        await rm(join(dir, '.video'), { recursive: true, force: true });
      } catch (e) {
        delete out.videoPath;
        this.warnings.push(`video not saved: ${String(e)}`);
      }
    }
    await this.browser.close();
    return out;
  }
}
