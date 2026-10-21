'use client';

import { useActionState } from 'react';
import { createInvite, type InviteState } from '../../auth-actions';

export default function InviteForm() {
  const [state, action, pending] = useActionState<InviteState, FormData>(createInvite, {});
  return (
    <form className="stack card" action={action} aria-label="Invite a teammate">
      <label>
        Teammate&apos;s email
        <input name="email" type="email" required />
      </label>
      <div>
        <button className="btn" type="submit" disabled={pending}>
          Create invite link
        </button>
      </div>
      {state.error ? (
        <p role="alert" style={{ color: 'var(--bad)' }}>
          {state.error}
        </p>
      ) : null}
      {state.link ? (
        <div role="status">
          <p>Send this link to your teammate (valid 7 days, single use):</p>
          <pre aria-label="Invite link">{state.link}</pre>
        </div>
      ) : null}
    </form>
  );
}
