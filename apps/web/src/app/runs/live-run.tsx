'use client';

import { useEffect, useState } from 'react';
import type { RunState, TileState, TileStep } from '@/lib/live';

/**
 * Takes a database read (`next`) over the current state, except where a tile already shows a newer
 * pushed step: steps are pushed before they're written, so a read can lag behind them.
 */
function merge(cur: RunState, next: RunState): RunState {
  return {
    ...next,
    personas: next.personas.map((p) => {
      const mine = cur.personas.find((c) => c.key === p.key);
      return mine?.last && (!p.last || mine.last.idx > p.last.idx)
        ? { ...p, last: mine.last, steps: Math.max(p.steps, mine.steps), feed: mine.feed }
        : p;
    }),
  };
}

/** Live grid of persona tiles: screen, current step, thought, issues, status. Click to expand. */
export default function LiveRun({ runId, initial }: { runId: string; initial: RunState }) {
  const [state, setState] = useState(initial);
  const [shots, setShots] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  // When the live stream connected: steps before it arrive as catch-up, not as live updates.
  const [streamOpenAt, setStreamOpenAt] = useState<number | null>(null);
  // Fallback: when the page refreshes with newer server data (e.g. the stream dropped), use it,
  // without stepping a tile back to an older step than one already pushed.
  useEffect(() => {
    setState((cur) =>
      JSON.stringify(cur) === JSON.stringify(initial) ? cur : merge(cur, initial),
    );
  }, [initial]);

  useEffect(() => {
    if (['succeeded', 'failed', 'cancelled'].includes(initial.status)) return;
    const es = new EventSource(`/api/runs/${encodeURIComponent(runId)}/events`);
    es.addEventListener('open', () => setStreamOpenAt((t) => t ?? Date.now()));
    es.addEventListener('state', (e) => {
      const next = JSON.parse((e as MessageEvent).data) as RunState;
      setState((cur) => merge(cur, next));
    });
    es.addEventListener('step', (e) => {
      const { key, last } = JSON.parse((e as MessageEvent).data) as { key: string; last: TileStep };
      setState((cur) => ({
        ...cur,
        personas: cur.personas.map((p) =>
          p.key !== key || (p.last && p.last.idx >= last.idx)
            ? p
            : {
                ...p,
                last,
                steps: Math.max(p.steps, last.idx + 1),
                feed: [...p.feed.filter((f) => f.idx !== last.idx), last].slice(-40),
              },
        ),
      }));
    });
    es.addEventListener('frame', (e) => {
      const f = JSON.parse((e as MessageEvent).data) as { key: string; data: string };
      setShots((cur) => ({ ...cur, [f.key]: `data:image/jpeg;base64,${f.data}` }));
    });
    es.addEventListener('end', () => es.close());
    return () => es.close();
  }, [runId, initial.status]);

  const expanded = state.personas.find((p) => p.key === open);
  return (
    <section aria-label="Live view" data-stream-open-at={streamOpenAt ?? ''}>
      <h2>
        Cast <span className={`badge s-${state.status}`}>{state.status}</span>
      </h2>
      <div className="grid">
        {state.personas.map((p) => (
          <Tile
            key={p.key}
            p={p}
            shot={shots[p.key]}
            active={open === p.key}
            onClick={() => setOpen(open === p.key ? null : p.key)}
          />
        ))}
      </div>
      {expanded ? (
        <div className="card" style={{ marginTop: 12 }} aria-label={`Steps of ${expanded.name}`}>
          <strong>{expanded.name}: steps</strong>
          <ol start={expanded.feed[0]?.idx ?? 0} style={{ paddingLeft: 24 }}>
            {expanded.feed.map((s) => (
              <li key={s.idx} style={{ margin: '4px 0' }}>
                <code>{s.tool}</code>{' '}
                {s.isError ? (
                  <span style={{ color: 'var(--bad)' }}>{s.summary}</span>
                ) : (
                  <span className="muted">{s.summary}</span>
                )}
                {s.thought ? (
                  <div style={{ fontStyle: 'italic' }}>&ldquo;{s.thought}&rdquo;</div>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  );
}

function Tile({
  p,
  shot,
  active,
  onClick,
}: {
  p: TileState;
  shot: string | undefined;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="card"
      onClick={onClick}
      aria-expanded={active}
      aria-label={`${p.name}: ${p.status}, ${p.steps} steps, ${p.issues} issues`}
      data-testid={`tile-${p.key}`}
      data-step-at={p.last?.at ?? ''}
      style={{
        textAlign: 'left',
        font: 'inherit',
        color: 'inherit',
        cursor: 'pointer',
        borderColor: active ? 'var(--accent)' : undefined,
      }}
    >
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <strong>{p.name}</strong>
        <span className={`badge s-${p.status}`}>
          {p.outcome ? p.outcome.status.replace('_', ' ') : p.status}
        </span>
      </div>
      <div
        style={{
          aspectRatio: '4 / 3',
          background: 'var(--code)',
          borderRadius: 6,
          margin: '8px 0',
          overflow: 'hidden',
        }}
      >
        {shot ? (
          <img
            src={shot}
            alt={`Live screen of ${p.name}`}
            style={{ width: '100%', display: 'block' }}
          />
        ) : null}
      </div>
      <div data-testid={`tile-step-${p.key}`}>
        {p.last ? (
          <>
            Step {p.last.idx}: <code>{p.last.tool}</code>{' '}
            <span className="muted">{p.last.summary}</span>
          </>
        ) : (
          <span className="muted">Waiting to start…</span>
        )}
      </div>
      {p.last?.thought ? (
        <div style={{ fontStyle: 'italic', marginTop: 4 }}>&ldquo;{p.last.thought}&rdquo;</div>
      ) : null}
      <div className="muted" style={{ fontSize: '0.85rem', marginTop: 4 }}>
        {p.issues} issue(s) · {p.steps} step(s)
      </div>
    </button>
  );
}
