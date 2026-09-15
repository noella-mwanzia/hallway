'use client';

import { useActionState, useMemo, useState } from 'react';
import { estimateRunCost, hostOf } from '@/lib/estimate';
import { startRun, type StartRunState } from './actions';

export interface PersonaCard {
  id: string;
  name: string;
  summary: string;
  details: string;
}

export default function NewRunForm({
  personas,
  offline,
}: {
  personas: PersonaCard[];
  offline: boolean;
}) {
  const [state, action, pending] = useActionState<StartRunState, FormData>(startRun, {});
  const [url, setUrl] = useState('');
  const [picked, setPicked] = useState<string[]>(personas.slice(0, 3).map((p) => p.id));
  const [maxSteps, setMaxSteps] = useState(40);
  const [maxCost, setMaxCost] = useState(2);
  const host = hostOf(url);
  const est = useMemo(
    () => estimateRunCost(picked.length, maxSteps, maxCost),
    [picked.length, maxSteps, maxCost],
  );

  return (
    <form className="stack" action={action}>
      <label>
        Start URL
        <input
          name="url"
          type="url"
          required
          placeholder="https://app.example.com/"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
      </label>
      <label>
        Goal
        <input
          name="goal"
          required
          minLength={3}
          placeholder="Sign up and create your first task"
        />
      </label>
      <label>
        Allowed domains
        <span className="muted" style={{ fontWeight: 400, fontSize: '0.85rem' }}>
          {host ? (
            <>
              Personas can visit <code>{host}</code>. Add more, separated by commas:
            </>
          ) : (
            'The start URL’s host is always allowed. Add more, separated by commas:'
          )}
        </span>
        <input name="allowlist" placeholder="auth.example.com, cdn.example.com" />
      </label>
      <fieldset className="card">
        <legend>Cast ({picked.length} selected)</legend>
        <div className="grid">
          {personas.map((p) => (
            <label
              key={p.id}
              className="card"
              style={{
                fontWeight: 400,
                cursor: 'pointer',
                borderColor: picked.includes(p.id) ? 'var(--accent)' : undefined,
              }}
            >
              <span className="row">
                <input
                  type="checkbox"
                  name="persona"
                  value={p.id}
                  checked={picked.includes(p.id)}
                  onChange={(e) =>
                    setPicked((cur) =>
                      e.target.checked ? [...cur, p.id] : cur.filter((x) => x !== p.id),
                    )
                  }
                />
                <strong>{p.name}</strong>
              </span>
              <span>{p.summary}</span>
              <span className="muted" style={{ fontSize: '0.85rem' }}>
                {p.details}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="row">
        <label>
          Max steps per persona
          <input
            name="maxSteps"
            type="number"
            min={5}
            max={200}
            value={maxSteps}
            onChange={(e) => setMaxSteps(Number(e.target.value))}
          />
        </label>
        <label>
          Max minutes per persona
          <input name="maxMinutes" type="number" min={1} max={60} defaultValue={10} />
        </label>
        <label>
          Max $ per persona
          <input
            name="maxCost"
            type="number"
            min={0.1}
            max={20}
            step={0.1}
            value={maxCost}
            onChange={(e) => setMaxCost(Number(e.target.value))}
          />
        </label>
      </div>
      <p aria-live="polite">
        Estimated cost:{' '}
        <strong>
          ${est.low.toFixed(2)}–${est.high.toFixed(2)}
        </strong>{' '}
        for {picked.length} persona(s)
        {offline ? (
          <span className="muted"> · offline mode: nothing will be spent (FakeModel explorer)</span>
        ) : null}
      </p>
      {state.error ? (
        <p role="alert" style={{ color: 'var(--bad)' }}>
          {state.error}
        </p>
      ) : null}
      <div>
        <button className="btn" type="submit" disabled={pending || picked.length === 0}>
          {pending ? 'Starting…' : 'Start run'}
        </button>
      </div>
    </form>
  );
}
