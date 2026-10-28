import Link from 'next/link';
import { hallway } from '@/lib/hallway';
import { fmtDate, fmtDuration, fmtUsd } from '@/lib/format';
import { StatusBadge } from '../badges';
import { requireSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function RunsPage() {
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  const runs = await repo.listRuns(100, workspace.id);
  return (
    <section>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1>Runs</h1>
        <Link className="btn" href="/runs/new">
          New run
        </Link>
      </div>
      {runs.length === 0 ? (
        <p className="muted">
          No runs yet. <Link href="/runs/new">Start one</Link>, or run <code>pnpm db:seed</code> for
          an example.
        </p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Run</th>
              <th>Goal</th>
              <th>Status</th>
              <th>Started</th>
              <th>Took</th>
              <th>Cost</th>
            </tr>
          </thead>
          <tbody>
            {runs.map((r) => (
              <tr key={r.id}>
                <td>
                  <Link href={`/runs/${r.id}`}>{r.id}</Link>
                  <div className="muted" style={{ fontSize: '0.85rem' }}>
                    {r.url}
                  </div>
                </td>
                <td>{r.goal}</td>
                <td>
                  <StatusBadge status={r.status} />
                </td>
                <td>{fmtDate(r.createdAt)}</td>
                <td>{fmtDuration(r.startedAt, r.finishedAt)}</td>
                <td>{fmtUsd(r.costUsd)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
