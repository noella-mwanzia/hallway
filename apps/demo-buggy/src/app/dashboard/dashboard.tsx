'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useBug } from '@/lib/bugs-context';
import TaskModal from './task-modal';

interface Task {
  id: string;
  title: string;
  due: string;
}

function TrashIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
    </svg>
  );
}

export default function Dashboard({ workspace }: { workspace: string }) {
  const spinnerForever = useBug('slow-spinner');
  const unnamedDelete = useBug('unnamed-delete-button');
  const ctaBelowFold = useBug('cta-below-fold');
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [open, setOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const load = useCallback(async () => {
    setLoadError(false);
    setTasks(null);
    const ctrl = new AbortController();
    // Planted bug "slow-spinner": a 1.5 s timeout whose failure is swallowed, so on a slow
    // connection the spinner never resolves and no error is shown.
    const timer = spinnerForever ? setTimeout(() => ctrl.abort(), 1500) : undefined;
    try {
      const res = await fetch('/api/tasks', { signal: ctrl.signal, cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      setTasks(((await res.json()) as { tasks: Task[] }).tasks);
    } catch {
      if (!spinnerForever) setLoadError(true);
    } finally {
      clearTimeout(timer);
    }
  }, [spinnerForever]);

  useEffect(() => {
    void load();
  }, [load]);

  async function remove(task: Task) {
    await fetch(`/api/tasks/${task.id}`, { method: 'DELETE' });
    setNotice(`Deleted "${task.title}".`);
    await load();
  }

  function closeModal(created?: string) {
    setOpen(false);
    if (created) {
      setNotice(`Created "${created}".`);
      void load();
    }
    trigger.current?.focus();
  }

  const cta = (
    <button ref={trigger} className="btn" type="button" onClick={() => setOpen(true)}>
      + New task
    </button>
  );

  return (
    <section>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1>{workspace}</h1>
        {!ctaBelowFold && cta}
      </div>
      <div className="banner">
        <strong>Tip:</strong> give every task a due date. Tasks with dates get done twice as often.
        {/* Planted bug "cta-below-fold": on a phone this illustration pushes the CTA off-screen. */}
        {ctaBelowFold && <div className="illustration bug-tall" aria-hidden="true" />}
      </div>
      {ctaBelowFold && (
        <div className="row" style={{ marginBottom: 16 }}>
          {cta}
        </div>
      )}
      {notice && (
        <p className="success" role="status">
          {notice}
        </p>
      )}
      <h2>Your tasks</h2>
      {tasks === null && !loadError && (
        <div className="row">
          <div className="spinner" role="progressbar" aria-label="Loading tasks" />
          <span className="hint">Loading tasks…</span>
        </div>
      )}
      {loadError && (
        <p className="error" role="alert">
          Couldn&apos;t load your tasks.{' '}
          <button className="btn secondary" type="button" onClick={() => void load()}>
            Try again
          </button>
        </p>
      )}
      {tasks && tasks.length === 0 && <p className="hint">No tasks yet. Add your first one.</p>}
      {tasks && tasks.length > 0 && (
        <ul className="tasks">
          {tasks.map((t) => (
            <li key={t.id}>
              <div>
                <div>{t.title}</div>
                <div className="due">Due {t.due}</div>
              </div>
              {/* Planted bug "unnamed-delete-button": no accessible name on the icon-only button. */}
              <button
                className="icon-btn"
                type="button"
                onClick={() => void remove(t)}
                {...(unnamedDelete ? {} : { 'aria-label': `Delete "${t.title}"` })}
              >
                <TrashIcon />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <TaskModal onClose={closeModal} />}
    </section>
  );
}
