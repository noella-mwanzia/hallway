'use client';

import { useState, type FormEvent } from 'react';
import { useBug } from '@/lib/bugs-context';

const RULES = 'At least 8 characters, including a number.';

export default function SignupPage() {
  const doubleClickOnly = useBug('double-click-signup');
  const lateRules = useBug('late-password-rules');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [failedOnce, setFailedOnce] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch('/api/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    });
    setBusy(false);
    if (res.ok) {
      // Full navigation so the header (server-rendered) picks up the new session.
      window.location.assign('/onboarding');
      return;
    }
    const body = (await res.json()) as { error: string };
    setError(body.error);
    setFailedOnce(true);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    // Planted bug "double-click-signup": a normal click or Enter does nothing.
    if (!doubleClickOnly) void submit();
  }

  const showRules = !lateRules || failedOnce;

  return (
    <section className="card">
      <h1>Create your account</h1>
      <form className="stack" onSubmit={onSubmit} noValidate>
        <label>
          Your name
          <input
            type="text"
            name="name"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <label>
          Email
          <input
            type="email"
            name="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {showRules && <span className="hint">{RULES}</span>}
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <div className="row">
          {doubleClickOnly ? (
            <button className="btn" type="button" onDoubleClick={() => void submit()}>
              Sign up
            </button>
          ) : (
            <button className="btn" type="submit" disabled={busy}>
              Sign up
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
