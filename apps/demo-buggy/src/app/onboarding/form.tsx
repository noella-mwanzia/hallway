'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';

export default function OnboardingForm({ initial }: { initial: string }) {
  const router = useRouter();
  const [workspace, setWorkspace] = useState(initial);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const res = await fetch('/api/onboarding', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ workspace }),
    });
    if (res.ok) router.push('/dashboard');
    else setError('Please give your workspace a name.');
  }

  return (
    <form className="stack" onSubmit={onSubmit} noValidate>
      <label>
        Workspace name
        <input
          type="text"
          name="workspace"
          value={workspace}
          onChange={(e) => setWorkspace(e.target.value)}
        />
        <span className="hint">For example &quot;Home&quot; or &quot;Side project&quot;.</span>
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="row">
        <button className="btn" type="submit">
          Continue to dashboard
        </button>
      </div>
    </form>
  );
}
