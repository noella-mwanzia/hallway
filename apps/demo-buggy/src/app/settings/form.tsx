'use client';

import { useState } from 'react';
import { useBug } from '@/lib/bugs-context';

interface Values {
  name: string;
  emailNotifications: boolean;
}

export default function SettingsForm({ initial }: { initial: Values }) {
  const saveDiscards = useBug('save-discards');
  const [saved, setSaved] = useState(initial);
  const [values, setValues] = useState(initial);
  const [message, setMessage] = useState<string | null>(null);

  async function save() {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(values),
    });
    if (res.ok) {
      setSaved(values);
      setMessage('Saved.');
    } else {
      setMessage('Could not save. Please give a name.');
    }
  }

  function discard() {
    setValues(saved);
    setMessage(saveDiscards ? null : 'Changes discarded.');
  }

  return (
    <form className="stack" onSubmit={(e) => e.preventDefault()} noValidate>
      <label>
        Display name
        <input
          type="text"
          name="name"
          value={values.name}
          onChange={(e) => setValues({ ...values, name: e.target.value })}
        />
      </label>
      <label className="inline">
        <input
          type="checkbox"
          name="emailNotifications"
          checked={values.emailNotifications}
          onChange={(e) => setValues({ ...values, emailNotifications: e.target.checked })}
        />
        Email me a summary every morning
      </label>
      {message && <p role="status">{message}</p>}
      <div className="row">
        {saveDiscards ? (
          <>
            {/* Planted bug "save-discards": "Save" throws the changes away; "Apply" is the real save. */}
            <button className="btn" type="button" onClick={discard}>
              Save
            </button>
            <button className="btn secondary" type="button" onClick={() => void save()}>
              Apply
            </button>
          </>
        ) : (
          <>
            <button className="btn" type="button" onClick={() => void save()}>
              Save
            </button>
            <button className="btn secondary" type="button" onClick={discard}>
              Discard changes
            </button>
          </>
        )}
      </div>
    </form>
  );
}
