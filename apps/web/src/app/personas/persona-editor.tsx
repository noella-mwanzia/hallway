'use client';

import { useActionState, useMemo, useState } from 'react';
import { Persona, type PersonaInput } from '@hallway/shared';
import { savePersona, type SavePersonaState } from './actions';

const BLANK: PersonaInput = {
  id: '',
  name: '',
  summary: '',
  personality: '',
  constraints: {
    viewport: { width: 1280, height: 800 },
    isMobile: false,
    network: 'unthrottled',
    locale: 'en-US',
    timezone: 'UTC',
    inputMode: 'mouse',
  },
  frustration: { maxRetriesPerAction: 2, giveUpAfterStepsWithoutProgress: 8 },
};

/** Edits a persona with live checks against the shared Persona schema. */
export default function PersonaEditor({
  initial,
  lockId,
}: {
  initial?: PersonaInput;
  lockId?: boolean;
}) {
  const [p, setP] = useState<PersonaInput>(initial ?? BLANK);
  const [state, action, pending] = useActionState<SavePersonaState, FormData>(savePersona, {});
  const check = useMemo(() => Persona.safeParse(p), [p]);
  const problems = check.success
    ? []
    : check.error.issues.map((i) => `${i.path.join('.') || 'persona'}: ${i.message}`);
  const c = p.constraints;
  const set = (patch: Partial<PersonaInput>) => setP((cur) => ({ ...cur, ...patch }));
  const setC = (patch: Partial<PersonaInput['constraints']>) =>
    setP((cur) => ({ ...cur, constraints: { ...cur.constraints, ...patch } }));
  const f = p.frustration ?? { maxRetriesPerAction: 2, giveUpAfterStepsWithoutProgress: 8 };

  return (
    <form className="stack" action={action}>
      <input type="hidden" name="profile" value={JSON.stringify(p)} />
      <div className="row">
        <label>
          Id
          <input
            value={p.id}
            onChange={(e) => set({ id: e.target.value })}
            readOnly={lockId}
            placeholder="my-persona"
          />
        </label>
        <label style={{ flex: 1 }}>
          Name
          <input value={p.name} onChange={(e) => set({ name: e.target.value })} />
        </label>
      </div>
      <label>
        Summary
        <input value={p.summary} onChange={(e) => set({ summary: e.target.value })} />
      </label>
      <label>
        Personality
        <textarea
          rows={6}
          value={p.personality}
          onChange={(e) => set({ personality: e.target.value })}
        />
        <span className="muted" style={{ fontWeight: 400, fontSize: '0.85rem' }}>
          Describe the person, not the app. Don&apos;t name bugs you hope they&apos;ll find.
        </span>
      </label>
      <fieldset className="card row">
        <legend>Constraints (enforced by the browser)</legend>
        <label>
          Width
          <input
            type="number"
            value={c.viewport.width}
            onChange={(e) => setC({ viewport: { ...c.viewport, width: Number(e.target.value) } })}
          />
        </label>
        <label>
          Height
          <input
            type="number"
            value={c.viewport.height}
            onChange={(e) => setC({ viewport: { ...c.viewport, height: Number(e.target.value) } })}
          />
        </label>
        <label>
          Mobile
          <select
            value={String(c.isMobile ?? false)}
            onChange={(e) => setC({ isMobile: e.target.value === 'true' })}
          >
            <option value="false">No</option>
            <option value="true">Yes</option>
          </select>
        </label>
        <label>
          Network
          <select
            value={c.network ?? 'unthrottled'}
            onChange={(e) => setC({ network: e.target.value as never })}
          >
            {['unthrottled', '4g', '3g', 'slow-3g'].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Input
          <select
            value={c.inputMode ?? 'mouse'}
            onChange={(e) => setC({ inputMode: e.target.value as never })}
          >
            {['mouse', 'touch', 'keyboard_only'].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Locale
          <input value={c.locale ?? ''} onChange={(e) => setC({ locale: e.target.value })} />
        </label>
        <label>
          Time zone
          <input value={c.timezone ?? ''} onChange={(e) => setC({ timezone: e.target.value })} />
        </label>
      </fieldset>
      <fieldset className="card row">
        <legend>Frustration rule</legend>
        <label>
          Retries per action
          <input
            type="number"
            value={f.maxRetriesPerAction}
            onChange={(e) =>
              set({ frustration: { ...f, maxRetriesPerAction: Number(e.target.value) } })
            }
          />
        </label>
        <label>
          Give up after steps without progress
          <input
            type="number"
            value={f.giveUpAfterStepsWithoutProgress}
            onChange={(e) =>
              set({
                frustration: { ...f, giveUpAfterStepsWithoutProgress: Number(e.target.value) },
              })
            }
          />
        </label>
      </fieldset>
      <div aria-live="polite">
        {problems.length ? (
          <ul aria-label="Problems" style={{ color: 'var(--bad)' }}>
            {problems.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        ) : (
          <p style={{ color: 'var(--ok)' }}>Valid persona.</p>
        )}
        {state.errors?.length ? (
          <ul role="alert" style={{ color: 'var(--bad)' }}>
            {state.errors.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <div>
        <button className="btn" type="submit" disabled={pending || problems.length > 0}>
          Save persona
        </button>
      </div>
    </form>
  );
}
