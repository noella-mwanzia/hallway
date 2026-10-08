'use client';

import { useActionState } from 'react';
import { createKey, type CreateKeyState } from './actions';

export default function CreateKey() {
  const [state, action, pending] = useActionState<CreateKeyState, FormData>(createKey, {});
  return (
    <form className="stack card" action={action} aria-label="New API key">
      <label>
        Name
        <input name="name" placeholder="GitHub Actions" />
      </label>
      <div>
        <button className="btn" type="submit" disabled={pending}>
          Create key
        </button>
      </div>
      {state.error ? (
        <p role="alert" style={{ color: 'var(--bad)' }}>
          {state.error}
        </p>
      ) : null}
      {state.key ? (
        <div role="status">
          <p>Copy it now: it won&apos;t be shown again.</p>
          <pre aria-label="New API key value">{state.key}</pre>
        </div>
      ) : null}
    </form>
  );
}
