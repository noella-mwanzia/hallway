import { mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import {
  chromium,
  type Browser,
  type BrowserContext,
  type Frame,
  type Page,
  type Request,
  type Route,
} from 'playwright';
import { isAllowed, isPaymentUrl, type PersonaConstraints } from '@hallway/shared';
import { NETWORK_PROFILES } from './network';
import type {
  BlockedRequest,
  BlockReason,
  BrowserSession,
  BrowserSessionOptions,
  SessionArtifacts,
} from './types';

/**
 * Chromium host resolver rules that only let allowlisted hosts resolve. In Chromium the rules
 * apply to IP literals too, so a redirect to a bare IP is blocked as well.
 */
export function hostResolverRules(allowlist: readonly string[]): string {
  const hosts = new Set<string>();
  for (const p of allowlist) {
    hosts.add(
      p
        .trim()
        .toLowerCase()
        .replace(/:\d{1,5}$/, '')
        .replace(/^\[|\]$/g, ''),
    );
  }
  return ['MAP * ~NOTFOUND', ...[...hosts].map((h) => `EXCLUDE ${h}`)].join(', ');
}

/** request.frame() throws for a popup's first navigation (no frame yet). */
function frameOf(req: Request): Frame | undefined {
  try {
    return req.frame();
  } catch {
    return undefined;
  }
}

export class LocalPlaywrightSession implements BrowserSession {
  readonly blocked: BlockedRequest[] = [];
  /** Non-fatal problems while saving artifacts. */
  readonly warnings: string[] = [];
  private cursor = 0;
  private restorePending = false;
  private restoring: Promise<void> = Promise.resolve();
  private finishRestore: (() => void) | undefined;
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
    // Network-level allowlist: every hostname not on the allowlist resolves to nothing. This also
    // covers what the route below can't see: redirect hops, workers and sockets.
    const browser = await chromium.launch({
      headless: !options.headed,
      args: [`--host-resolver-rules=${hostResolverRules(options.allowlist)}`],
    });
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
    // Backstop: a main-frame navigation that still ends up off the allowlist (a redirect to a
    // blocked host fails to resolve) is recorded, and the persona is put back where it was.
    page.on('requestfailed', (req) => {
      if (!req.isNavigationRequest() || frameOf(req) !== page.mainFrame()) return;
      if (req.redirectedFrom() && !isAllowed(options.allowlist, req.url())) {
        session.record(req.url(), 'off_allowlist', true);
        session.beginRestore();
        // The error page may already be showing (event order varies).
        if (page.url().startsWith('chrome-error://')) session.doRestore();
      }
    });
    page.on('framenavigated', (frame) => {
      // Last line: the main frame landed somewhere off the allowlist anyway. Record it and go back.
      if (frame === page.mainFrame() && !isAllowed(options.allowlist, frame.url())) {
        session.record(frame.url(), 'off_allowlist', true);
        session.beginRestore();
        session.doRestore();
        return;
      }
      if (
        frame === page.mainFrame() &&
        session.restorePending &&
        frame.url().startsWith('chrome-error://')
      ) {
        session.doRestore();
      }
    });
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

  /** Never throws: an error in here must not crash the run or let a request through. */
  private async guard(route: Route): Promise<void> {
    try {
      await this.guardUnsafe(route);
    } catch {
      this.record(route.request().url(), 'off_allowlist', false);
      await route.abort('blockedbyclient').catch(() => undefined);
    }
  }

  private async guardUnsafe(route: Route): Promise<void> {
    const req = route.request();
    const url = req.url();
    const navigation = req.isNavigationRequest() && frameOf(req) === this.page.mainFrame();
    let reason: BlockReason | undefined;
    if (!isAllowed(this.options.allowlist, url)) reason = 'off_allowlist';
    else if (this.options.blockPaymentUrls && isPaymentUrl(url)) reason = 'payment_url';
    if (reason) {
      this.record(url, reason, navigation);
      // ERR_ABORTED leaves the current page in place; other errors swap in Chrome's error page.
      await route.abort(navigation ? 'aborted' : 'blockedbyclient');
      return;
    }
    // Throttling is CDP emulation in the page's network stack, which route.fetch bypasses; under
    // throttling the framenavigated backstop below handles such a hop instead.
    if (navigation && this.pinsPort && this.options.constraints.network === 'unthrottled') {
      // The resolver rules work on hostnames, so a redirect to another port on an allowed host
      // would get through, and the route never sees redirect hops. Fetch the hop ourselves.
      const response = await route.fetch({ maxRedirects: 0 });
      const location =
        response.status() >= 300 && response.status() < 400
          ? response.headers()['location']
          : undefined;
      if (location) {
        const next = new URL(location, url).href;
        const hopReason: BlockReason | undefined = !isAllowed(this.options.allowlist, next)
          ? 'off_allowlist'
          : this.options.blockPaymentUrls && isPaymentUrl(next)
            ? 'payment_url'
            : undefined;
        if (hopReason) {
          this.record(next, hopReason, true);
          await route.abort('aborted');
          return;
        }
      }
      await route.fulfill({ response });
      return;
    }
    await route.continue();
  }

  /** Some allowlist entry names a port (`host:8080`), which the resolver rules can't enforce. */
  private get pinsPort(): boolean {
    return this.options.allowlist.some((p) => /:\d{1,5}$/.test(p.trim()));
  }

  /** A refused redirect is being undone; callers wait for it before reading the page. */
  private beginRestore(): void {
    if (this.restorePending) return;
    this.restorePending = true;
    this.restoring = new Promise<void>((resolve) => {
      this.finishRestore = resolve;
      // If Chromium never shows its error page, don't wait forever.
      setTimeout(() => this.endRestore(), 5_000);
    });
  }

  private restoreStarted = false;

  /** Goes back from Chrome's error page to where the persona was. Runs once per refused redirect. */
  private doRestore(): void {
    if (this.restoreStarted) return;
    this.restoreStarted = true;
    void this.page
      .goBack({ waitUntil: 'domcontentloaded' })
      .catch(() => undefined)
      .finally(() => this.endRestore());
  }

  private endRestore(): void {
    this.restorePending = false;
    this.restoreStarted = false;
    this.finishRestore?.();
    this.finishRestore = undefined;
  }

  /**
   * Waits until the page is back where it was after a refused redirect. The failed load, the
   * `requestfailed` event and Chrome's error page can arrive in any order, so this also waits
   * (up to 3 s) while the page is on an error page that a restore is about to undo.
   */
  async waitForRestore(): Promise<void> {
    const deadline = Date.now() + 3_000;
    while (Date.now() < deadline) {
      if (this.restorePending) {
        await this.restoring;
        continue;
      }
      if (!this.page.url().startsWith('chrome-error://')) return;
      const last = this.blocked.at(-1);
      if (last?.navigation && last.reason === 'off_allowlist') {
        // Blocked and recorded, but the error page arrived after the restore check: undo it now.
        this.beginRestore();
        this.doRestore();
        continue;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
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
