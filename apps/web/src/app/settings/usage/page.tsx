import { monthStart } from '@hallway/db';
import { hallway } from '@/lib/hallway';
import { fmtUsd } from '@/lib/format';
import { requireSession } from '@/lib/session';
import { saveCaps } from './actions';

export const dynamic = 'force-dynamic';

export default async function UsagePage() {
  const s = await requireSession();
  const { repo } = await hallway();
  const [days, caps, spent] = await Promise.all([
    repo.usageByDay(s.workspace.id, 30),
    repo.getWorkspaceCaps(s.workspace.id),
    repo.spendSince(s.workspace.id, monthStart()),
  ]);
  const pct = Math.min(100, Math.round((spent / caps.monthlyCapUsd) * 100));
  return (
    <section>
      <h1>Usage</h1>
      <p aria-label="This month">
        This month: <strong>{fmtUsd(spent)}</strong> of the{' '}
        <strong>{fmtUsd(caps.monthlyCapUsd)}</strong> monthly cap ({pct}%). Each run is capped at{' '}
        {fmtUsd(caps.runCapUsd)}.
        {spent >= caps.monthlyCapUsd ? (
          <strong style={{ color: 'var(--bad)' }}> New runs are paused until next month.</strong>
        ) : null}
      </p>
      <div
        style={{
          height: 10,
          background: 'var(--code)',
          borderRadius: 5,
          overflow: 'hidden',
          maxWidth: 480,
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: '100%',
            background: pct >= 100 ? 'var(--bad)' : pct >= 80 ? 'var(--warn)' : 'var(--ok)',
          }}
        />
      </div>
      <h2>Last 30 days</h2>
      {days.length === 0 ? (
        <p className="muted">No runs yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Day (UTC)</th>
              <th>Runs</th>
              <th>Persona-minutes</th>
              <th>Dollars</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d) => (
              <tr key={d.day}>
                <td>{d.day}</td>
                <td>{d.runs}</td>
                <td>{d.personaMinutes}</td>
                <td>{fmtUsd(d.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {s.role === 'owner' ? (
        <>
          <h2>Caps</h2>
          <form className="row card" action={saveCaps} aria-label="Spending caps">
            <label>
              Monthly cap ($)
              <input
                name="monthly"
                type="number"
                min={1}
                step={1}
                defaultValue={caps.monthlyCapUsd}
              />
            </label>
            <label>
              Per-run cap ($)
              <input name="run" type="number" min={0.5} step={0.5} defaultValue={caps.runCapUsd} />
            </label>
            <button className="btn" type="submit" style={{ alignSelf: 'flex-end' }}>
              Save caps
            </button>
          </form>
        </>
      ) : null}
    </section>
  );
}
