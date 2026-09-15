import type { BrowserSession } from './types';

export interface ScreencastFrame {
  /** JPEG, base64. */
  data: string;
  at: number;
  seq: number;
}

/**
 * Streams the persona's screen as JPEG frames via CDP (`Page.startScreencast`): the self-hosted
 * live view (decision 018). Frames are small (max 640 px wide) and acked so Chromium keeps sending.
 * Returns a stop function. Never throws: a live view must not break a run.
 */
export async function startScreencast(
  session: BrowserSession,
  onFrame: (f: ScreencastFrame) => void,
  opts: { maxWidth?: number; quality?: number } = {},
): Promise<() => Promise<void>> {
  let seq = 0;
  try {
    const cdp = await session.context.newCDPSession(session.page);
    cdp.on('Page.screencastFrame', (e: { data: string; sessionId: number }) => {
      onFrame({ data: e.data, at: Date.now(), seq: ++seq });
      void cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => undefined);
    });
    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: opts.quality ?? 50,
      maxWidth: opts.maxWidth ?? 640,
      maxHeight: 900,
      everyNthFrame: 2,
    });
    return async () => {
      await cdp.send('Page.stopScreencast').catch(() => undefined);
      await cdp.detach().catch(() => undefined);
    };
  } catch {
    return async () => undefined;
  }
}
