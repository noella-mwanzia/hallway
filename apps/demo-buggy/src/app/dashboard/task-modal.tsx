'use client';

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useBug } from '@/lib/bugs-context';
import { DATE_FORMAT_HINT, parseDueDate, parseDueDateUsOnly } from '@/lib/dates';

export default function TaskModal({ onClose }: { onClose: (created?: string) => void }) {
  const focusTrap = useBug('modal-focus-trap');
  const usOnly = useBug('date-format-locale');
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLInputElement>(null);

  useEffect(() => first.current?.focus(), []);

  function onKeyDown(e: KeyboardEvent) {
    if (e.key === 'Escape' && !focusTrap) {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key !== 'Tab' || !dialog.current) return;
    // Keep Tab inside the dialog (fine on its own; the bug is that there is no keyboard way out).
    const items = [...dialog.current.querySelectorAll<HTMLElement>('input, button')];
    const firstEl = items[0];
    const lastEl = items[items.length - 1];
    if (!firstEl || !lastEl) return;
    if (e.shiftKey && document.activeElement === firstEl) {
      e.preventDefault();
      lastEl.focus();
    } else if (!e.shiftKey && document.activeElement === lastEl) {
      e.preventDefault();
      firstEl.focus();
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!title.trim()) {
      setError('Give the task a title.');
      return;
    }
    // Planted bug "date-format-locale": only MM/DD/YYYY is accepted, with no explanation.
    const parsed = usOnly ? parseDueDateUsOnly(due) : parseDueDate(due);
    if (!parsed) {
      setError(usOnly ? 'Invalid date.' : `That date doesn't look right. ${DATE_FORMAT_HINT}`);
      return;
    }
    const res = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: title.trim(), due: parsed }),
    });
    if (res.ok) onClose(title.trim());
    else setError('Something went wrong. Try again.');
  }

  return (
    <div className="backdrop">
      <div
        ref={dialog}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-task-title"
        onKeyDown={onKeyDown}
      >
        <div className="head">
          <h2 id="new-task-title">New task</h2>
          {focusTrap ? (
            // Planted bug "modal-focus-trap": the close control is a span, so it isn't focusable.
            <span className="close-x" onClick={() => onClose()}>
              ×
            </span>
          ) : (
            <button
              className="icon-btn close-x"
              type="button"
              aria-label="Close"
              onClick={() => onClose()}
            >
              ×
            </button>
          )}
        </div>
        <form className="stack" onSubmit={onSubmit} noValidate>
          <label>
            Title
            <input
              ref={first}
              type="text"
              name="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <label>
            Due date
            <input
              type="text"
              name="due"
              value={due}
              onChange={(e) => setDue(e.target.value)}
              placeholder={usOnly ? 'Due date' : '2026-12-31'}
            />
            {!usOnly && <span className="hint">{DATE_FORMAT_HINT}</span>}
          </label>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="row">
            <button className="btn" type="submit">
              Create task
            </button>
            {!focusTrap && (
              <button className="btn secondary" type="button" onClick={() => onClose()}>
                Cancel
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
