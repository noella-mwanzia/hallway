'use client';

import { useActionState } from 'react';
import { saveScenario, type ScenarioState } from './actions';

export default function ScenarioForm({ personas }: { personas: { id: string; name: string }[] }) {
  const [state, action, pending] = useActionState<ScenarioState, FormData>(saveScenario, {});
  return (
    <form className="stack card" action={action} aria-label="New scenario">
      <div className="row">
        <label>
          Name
          <input name="name" required placeholder="signup-flow" />
        </label>
        <label style={{ flex: 1 }}>
          URL (may use {'{{preview_url}}'})
          <input name="url" required placeholder="{{preview_url}}/signup" />
        </label>
      </div>
      <label>
        Goal
        <input name="goal" required />
      </label>
      <label>
        Extra allowed domains
        <input name="allowlist" placeholder="auth.example.com" />
      </label>
      <fieldset className="row">
        <legend>Cast</legend>
        {personas.map((p) => (
          <label key={p.id} className="row" style={{ fontWeight: 400, flexDirection: 'row' }}>
            <input type="checkbox" name="persona" value={p.id} /> {p.name}
          </label>
        ))}
      </fieldset>
      <label>
        Max steps per persona
        <input name="maxSteps" type="number" defaultValue={40} min={5} max={200} />
      </label>
      {state.error ? (
        <p role="alert" style={{ color: 'var(--bad)' }}>
          {state.error}
        </p>
      ) : null}
      <div>
        <button className="btn" type="submit" disabled={pending}>
          Save scenario
        </button>
      </div>
    </form>
  );
}
