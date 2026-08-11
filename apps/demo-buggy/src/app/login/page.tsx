'use client';

import { useState, type FormEvent } from 'react';
import { useBug } from '@/lib/bugs-context';

export default function LoginPage() {
  const offscreenError = useBug('offscreen-mobile-error');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (res.ok) {
      const body = (await res.json()) as { next: string };
      window.location.assign(body.next);
      return;
    }
    setError('Wrong email or password. Check both and try again.');
  }

  return (
    <section className="card">
      <h1>Log in</h1>
      <form className="stack" onSubmit={onSubmit} noValidate>
        {error && (
          // Planted bug "offscreen-mobile-error": at ≤480px wide this is pushed off the right edge.
          <p className={offscreenError ? 'error bug-offscreen' : 'error'} role="alert">
            {error}
          </p>
        )}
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
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <div className="row">
          <button className="btn" type="submit">
            Log in
          </button>
        </div>
      </form>
    </section>
  );
}
