import { hallway } from '@/lib/hallway';
import { fmtDate, fmtUsd } from '@/lib/format';
import { requireAdmin } from '@/lib/session';

export const dynamic = 'force-dynamic';

/**
 * Internal admin view (HW-605), across all workspaces: failed or troubled runs with their cause
 * (run error, each persona's error or outcome, and its last steps), and cost outliers.
 */
export default async function AdminPage() {
  await requireAdmin();
  const { repo } = await hallway();
  const [failed, outliers] = await Promise.all([repo.failedRuns(50), repo.costOutliers(30, 3)]);
  return (
    <section>
      <h1>Admin</h1>
      <p className="muted">All workspaces. Logs for a run: filter the JSON logs on its runId.</p>

      <h2>Failed runs</h2>
      {failed.length === 0 ? (
        <p className="muted">No failed runs.</p>
      ) : (
        failed.map(({ run, personas }) => (
          <article key={run.id} className="card" aria-label={`Failed run ${run.id}`}>
            <p>
              <code>{run.id}</code> · workspace <code>{run.workspaceId}</code> · {run.status} ·{' '}
              {fmtDate(run.createdAt)} · {fmtUsd(run.costUsd)}
              <br />
              <span className="muted">{run.url}</span>
            </p>
            {run.error ? (
              <p>
                <strong>Run error:</strong> {run.error}
              </p>
            ) : null}
            {personas.map((p) => (
              <div key={p.personaKey} style={{ marginTop: 8 }}>
                <strong>{p.name}</strong> ({p.personaKey}): {p.status}
                {p.outcome ? (
                  <>
                    , {p.outcome.status}
                    {p.outcome.blockedBy ? ` by ${p.outcome.blockedBy}` : ''}
                  </>
                ) : null}
                <div>
                  <strong>Cause:</strong> {p.error ?? p.outcome?.reason ?? 'unknown'}
                </div>
                {p.lastSteps.length ? (
                  <ol start={p.lastSteps[0]!.idx} className="muted" aria-label="Last steps">
                    {p.lastSteps.map((s) => (
                      <li key={s.idx}>
                        <code>{s.tool}</code>{' '}
                        <span style={s.isError ? { color: 'var(--bad)' } : undefined}>
                          {s.resultSummary.split('\n')[0]}
                        </span>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="muted">No steps recorded.</div>
                )}
              </div>
            ))}
          </article>
        ))
      )}

      <h2>Cost outliers (last 30 days, at least 3× the median run)</h2>
      {outliers.length === 0 ? (
        <p className="muted">None.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Run</th>
              <th>Workspace</th>
              <th>Status</th>
              <th>Cost</th>
              <th>Median</th>
              <th>Started</th>
            </tr>
          </thead>
          <tbody>
            {outliers.map((o) => (
              <tr key={o.id}>
                <td>
                  <code>{o.id}</code>
                </td>
                <td>{o.workspaceId}</td>
                <td>{o.status}</td>
                <td>{fmtUsd(o.costUsd)}</td>
                <td>{fmtUsd(o.medianUsd)}</td>
                <td>{fmtDate(o.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
