'use client';

import { useActionState } from 'react';
import { addDomain, type DomainState } from './actions';

export default function AddDomain() {
  const [state, action, pending] = useActionState<DomainState, FormData>(addDomain, {});
  return (
    <form className="row card" action={action} aria-label="Add a domain">
      <label style={{ flex: 1 }}>
        Domain
        <input name="domain" placeholder="app.example.com" />
      </label>
      <button className="btn" type="submit" disabled={pending} style={{ alignSelf: 'flex-end' }}>
        Add domain
      </button>
      {state.error ? (
        <p role="alert" style={{ color: 'var(--bad)', width: '100%' }}>
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p role="status" style={{ width: '100%' }}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
