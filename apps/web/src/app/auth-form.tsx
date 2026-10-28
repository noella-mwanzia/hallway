'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { signIn, signUp, type AuthState } from './auth-actions';

export default function AuthForm({ mode, next }: { mode: 'login' | 'signup'; next?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(
    mode === 'login' ? signIn : signUp,
    {},
  );
  return (
    <form className="stack card" action={action} style={{ maxWidth: 420 }}>
      <input type="hidden" name="next" value={next ?? '/runs'} />
      {mode === 'signup' ? (
        <label>
          Your name
          <input name="name" autoComplete="name" required />
        </label>
      ) : null}
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          required
        />
        {mode === 'signup' ? (
          <span className="muted" style={{ fontWeight: 400, fontSize: '0.85rem' }}>
            At least 10 characters.
          </span>
        ) : null}
      </label>
      {mode === 'signup' ? (
        <label>
          Workspace name{' '}
          <span className="muted" style={{ fontWeight: 400 }}>
            (optional)
          </span>
          <input name="workspace" placeholder="Acme" />
        </label>
      ) : null}
      {state.error ? (
        <p role="alert" style={{ color: 'var(--bad)' }}>
          {state.error}
        </p>
      ) : null}
      <button className="btn" type="submit" disabled={pending}>
        {mode === 'login' ? 'Sign in' : 'Create account'}
      </button>
      <p className="muted">
        {mode === 'login' ? (
          <>
            New here?{' '}
            <Link href={`/signup${next ? `?next=${encodeURIComponent(next)}` : ''}`}>
              Create an account
            </Link>
          </>
        ) : (
          <>
            Have an account?{' '}
            <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Sign in</Link>
          </>
        )}
      </p>
    </form>
  );
}
