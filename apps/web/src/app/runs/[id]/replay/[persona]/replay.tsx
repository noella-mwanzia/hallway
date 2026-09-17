'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface ReplayStep {
  idx: number;
  tool: string;
  input: string;
  summary: string;
  thought: string | null;
  url: string | null;
  isError: boolean;
  atOffsetS: number;
  shot: string | null;
  issues: string[];
}

/** Step timeline + the moment itself (screenshot, video at that time). ←/→ step through. */
export default function Replay({
  steps,
  initial,
  video,
  trace,
}: {
  steps: ReplayStep[];
  initial: number;
  video: string | null;
  trace: string | null;
}) {
  const router = useRouter();
  const search = useSearchParams();
  const clamp = useCallback(
    (n: number) => Math.max(0, Math.min(steps.length - 1, n)),
    [steps.length],
  );
  const [pos, setPos] = useState(
    clamp(
      steps.findIndex((s) => s.idx === initial) === -1
        ? 0
        : steps.findIndex((s) => s.idx === initial),
    ),
  );
  const videoRef = useRef<HTMLVideoElement>(null);
  const current = steps[pos];

  const go = useCallback(
    (n: number) => {
      const p = clamp(n);
      setPos(p);
      const q = new URLSearchParams(search.toString());
      q.set('step', String(steps[p]?.idx ?? 0));
      router.replace(`?${q.toString()}`, { scroll: false });
    },
    [clamp, router, search, steps],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight') go(pos + 1);
      if (e.key === 'ArrowLeft') go(pos - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, pos]);

  // Jump the video to this step's moment (once metadata has loaded, or seeking is ignored).
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !current) return;
    const seek = () => {
      v.currentTime = Math.min(
        current.atOffsetS,
        Number.isFinite(v.duration) ? v.duration : current.atOffsetS,
      );
    };
    if (v.readyState >= 1) seek();
    else v.addEventListener('loadedmetadata', seek, { once: true });
    return () => v.removeEventListener('loadedmetadata', seek);
  }, [current]);

  if (!current) return <p className="muted">This persona recorded no steps.</p>;
  // The nearest screenshot at or before this step.
  const shot =
    steps
      .slice(0, pos + 1)
      .reverse()
      .find((s) => s.shot)?.shot ?? null;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(220px, 1fr) 3fr', gap: 16 }}>
      <ol
        aria-label="Steps"
        style={{ listStyle: 'none', padding: 0, margin: 0, maxHeight: '75vh', overflowY: 'auto' }}
      >
        {steps.map((s, i) => (
          <li key={s.idx}>
            <button
              type="button"
              onClick={() => go(i)}
              aria-current={i === pos ? 'step' : undefined}
              className="card"
              style={{
                width: '100%',
                textAlign: 'left',
                font: 'inherit',
                color: 'inherit',
                cursor: 'pointer',
                padding: '6px 10px',
                marginBottom: 4,
                borderColor: i === pos ? 'var(--accent)' : undefined,
              }}
            >
              {s.idx}. <code>{s.tool}</code>
              {s.issues.length ? (
                <span className="badge sev-major" style={{ marginLeft: 6 }}>
                  issue
                </span>
              ) : null}
              {s.isError ? (
                <span className="badge sev-blocker" style={{ marginLeft: 6 }}>
                  error
                </span>
              ) : null}
            </button>
          </li>
        ))}
      </ol>
      <div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h2 style={{ margin: 0 }} aria-live="polite">
            Step {current.idx}: <code>{current.tool}</code>
          </h2>
          <div className="row">
            <button
              className="btn secondary"
              type="button"
              onClick={() => go(pos - 1)}
              disabled={pos === 0}
            >
              ← Previous
            </button>
            <button
              className="btn secondary"
              type="button"
              onClick={() => go(pos + 1)}
              disabled={pos === steps.length - 1}
            >
              Next →
            </button>
          </div>
        </div>
        <p className="muted">
          {current.atOffsetS.toFixed(1)} s into the run{current.url ? ` · ${current.url}` : ''} ·
          use ← and → to step through
        </p>
        {current.thought ? (
          <p style={{ fontStyle: 'italic' }}>&ldquo;{current.thought}&rdquo;</p>
        ) : null}
        {current.issues.map((i) => (
          <p key={i} role="note" style={{ color: 'var(--bad)', fontWeight: 600 }}>
            Issue reported here: {i}
          </p>
        ))}
        <pre aria-label="Step input">{current.input}</pre>
        <pre aria-label="Step result">{current.summary}</pre>
        {shot ? <img className="shot" src={shot} alt={`Screen at step ${current.idx}`} /> : null}
        {video ? (
          <>
            <h2>Video</h2>
            <video
              ref={videoRef}
              src={video}
              controls
              muted
              style={{ width: '100%', borderRadius: 8 }}
              aria-label="Recording of this persona's session"
            />
          </>
        ) : null}
        {trace ? (
          <p>
            <a href={trace} download>
              Download the Playwright trace
            </a>{' '}
            <span className="muted">(open it with npx playwright show-trace trace.zip)</span>
          </p>
        ) : null}
      </div>
    </div>
  );
}
