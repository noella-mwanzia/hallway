import type { Step } from '@hallway/shared';
import { hallway } from '@/lib/hallway';
import { frameKey, frames, runEvents, runState } from '@/lib/live';
import { currentSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

const DONE = new Set(['succeeded', 'failed', 'cancelled']);

/**
 * Server-Sent Events for the live run view: `state` whenever any persona's steps, status or
 * issues change (checked every 400 ms), and `frame` with the newest screencast frame of each
 * persona (at most ~2 per second each). Ends once the run is finished.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const { repo } = await hallway();
  const session = await currentSession();
  if (!session) return new Response('Sign in first', { status: 401 });
  if (!(await repo.getRunIn(session.workspace.id, id)))
    return new Response('Not found', { status: 404 });
  const enc = new TextEncoder();
  let closed = false;
  req.signal.addEventListener('abort', () => (closed = true));
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown) =>
        controller.enqueue(enc.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      // Push each recorded step at once, without waiting for the next database read.
      const onStep = (e?: { key: string; step: Step }) => {
        if (!e || closed) return;
        const s = e.step;
        send('step', {
          key: e.key,
          last: {
            idx: s.idx,
            tool: s.tool,
            summary: s.resultSummary.split('\n')[0] ?? '',
            thought: s.thought ?? null,
            at: Date.parse(s.at) + (s.durationMs ?? 0),
            isError: s.isError,
          },
        });
      };
      runEvents.on(`run:${id}`, onStep);
      req.signal.addEventListener('abort', () => runEvents.off(`run:${id}`, onStep));
      let lastState = '';
      const lastFrame = new Map<string, number>();
      let doneTicks = 0;
      while (!closed) {
        const state = await runState(repo, id).catch(() => undefined);
        if (!state) {
          send('error', { message: 'Run not found' });
          break;
        }
        const json = JSON.stringify(state);
        if (json !== lastState) {
          send('state', state);
          lastState = json;
        }
        for (const p of state.personas) {
          const f = frames.get(frameKey(id, p.key));
          if (
            f &&
            f.seq !== lastFrame.get(p.key) &&
            Date.now() - (lastFrame.get(`${p.key}:t`) ?? 0) >= 900
          ) {
            send('frame', { key: p.key, data: f.data, at: f.at });
            lastFrame.set(p.key, f.seq);
            lastFrame.set(`${p.key}:t`, Date.now());
          }
        }
        if (DONE.has(state.status) && ++doneTicks > 1) break;
        // Wake as soon as a step is recorded; otherwise check again shortly (frames, status).
        await new Promise<void>((resolve) => {
          const done = () => {
            clearTimeout(t);
            runEvents.off(`run:${id}`, done);
            resolve();
          };
          const t = setTimeout(done, 400);
          runEvents.once(`run:${id}`, done);
        });
      }
      runEvents.off(`run:${id}`, onStep);
      if (!closed) send('end', {});
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
    },
  });
}
