import type { BrowserContext, Page } from 'playwright';
import type { PersonaConstraints } from '@hallway/shared';

export type BlockReason = 'off_allowlist' | 'payment_url' | 'popup';

export interface BlockedRequest {
  url: string;
  reason: BlockReason;
  /** True when the blocked request was a top-level navigation (the agent tried to leave). */
  navigation: boolean;
  at: string;
}

export interface BrowserSessionOptions {
  constraints: PersonaConstraints;
  allowlist: readonly string[];
  blockPaymentUrls: boolean;
  /** Where trace.zip and video.webm go. Omit to record nothing. */
  artifactsDir?: string;
  headed?: boolean;
  /** Playwright storageState file to start signed in. */
  storageState?: string;
  trace?: boolean;
  video?: boolean;
}

export interface SessionArtifacts {
  tracePath?: string;
  videoPath?: string;
}

/**
 * The agent's only view of a browser. Implemented by LocalPlaywrightSession now;
 * a hosted implementation (Browserbase, HW-401) would also hand back a Playwright Page over CDP.
 */
export interface BrowserSession {
  readonly page: Page;
  readonly context: BrowserContext;
  readonly constraints: PersonaConstraints;
  /** False for keyboard_only personas: mouse tools must refuse. */
  readonly mouseEnabled: boolean;
  /** Requests the guard refused, oldest first. */
  readonly blocked: readonly BlockedRequest[];
  /** Blocked requests since the last call, for reporting them to the agent. */
  takeBlocked(): BlockedRequest[];
  /** Resolves once any in-progress "put the page back" after a refused redirect has finished. */
  waitForRestore(): Promise<void>;
  close(): Promise<SessionArtifacts>;
}
