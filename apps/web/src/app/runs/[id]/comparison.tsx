import Link from 'next/link';
import { compareRun } from '@hallway/jobs';
import { hallway } from '@/lib/hallway';
import { dismissIssue, useAsBaseline } from './comparison-actions';
import { requireSession } from '@/lib/session';

/** "Compared with the baseline" section of a scenario run (HW-502). */
export default async function Comparison({ runId, scenario }: { runId: string; scenario: string }) {
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  const s = await repo.getScenario(scenario, workspace.id);
  const cmp = await compareRun(repo, runId).catch(() => undefined);
  return (
    <section aria-label="Comparison">
      <h2>
        Compared with the baseline{' '}
        <span className="muted" style={{ fontWeight: 400 }}>
          · scenario {scenario}
        </span>
      </h2>
      {s?.baselineRunId === runId ? (
        <p className="muted">This run is the baseline.</p>
      ) : (
        <form action={useAsBaseline}>
          <input type="hidden" name="runId" value={runId} />
          <button className="btn secondary" type="submit">
            Use this run as the baseline
          </button>
        </form>
      )}
      {cmp && cmp.baselineRunId ? (
        <>
          <p>
            Against <Link href={`/runs/${cmp.baselineRunId}`}>{cmp.baselineRunId}</Link>:{' '}
            {cmp.counts.new} new, {cmp.counts.still_present} still present, {cmp.counts.fixed}{' '}
            fixed, {cmp.counts.dismissed} dismissed.
          </p>
          <table>
            <tbody>
              {cmp.entries.map((e, i) => {
                const issue = e.current ?? e.baseline!;
                return (
                  <tr key={i}>
                    <td>
                      <span
                        className={`badge ${e.status === 'new' ? 'sev-blocker' : e.status === 'fixed' ? 's-succeeded' : 'sev-nit'}`}
                      >
                        {e.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td>{issue.title}</td>
                    <td className="muted">{issue.fp.route}</td>
                    <td>
                      {e.current && e.status !== 'dismissed' ? (
                        <form action={dismissIssue} className="row">
                          <input type="hidden" name="runId" value={runId} />
                          <input type="hidden" name="scenario" value={scenario} />
                          <input type="hidden" name="title" value={e.current.title} />
                          <input type="hidden" name="category" value={e.current.category} />
                          <input type="hidden" name="route" value={e.current.fp.route} />
                          <select
                            name="reason"
                            aria-label={`Dismiss reason for ${e.current.title}`}
                          >
                            <option value="wont_fix">Won&apos;t fix</option>
                            <option value="false_positive">False positive</option>
                          </select>
                          <button className="btn secondary" type="submit">
                            Dismiss
                          </button>
                        </form>
                      ) : e.dismissal ? (
                        <span className="muted">{e.dismissal.replace('_', ' ')}</span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      ) : (
        <p className="muted">No baseline yet: set one to see what's new and what's fixed.</p>
      )}
    </section>
  );
}
