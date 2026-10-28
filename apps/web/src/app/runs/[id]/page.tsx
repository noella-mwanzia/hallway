import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Report } from '@hallway/shared';
import { hallway } from '@/lib/hallway';
import { fmtDate, fmtDuration, fmtUsd } from '@/lib/format';
import AutoRefresh from '../../auto-refresh';
import { runState } from '@/lib/live';
import LiveRun from '../live-run';
import Comparison from './comparison';
import { OutcomeBadge, SeverityBadge, StatusBadge } from '../../badges';
import { requireSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function RunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  const found = await repo.getRunIn(workspace.id, id);
  if (!found) notFound();
  const { run, personas } = found;
  const report = run.report ? Report.parse(run.report) : undefined;
  const issues = await repo.issuesFor(id);
  const stepCounts = new Map(
    await Promise.all(personas.map(async (p) => [p.id, await repo.stepCount(p.id)] as const)),
  );
  const active = !['succeeded', 'failed', 'cancelled'].includes(run.status);
  const live = (await runState(repo, id))!;
  return (
    <section>
      {/* The live view streams; a slow refresh brings in the report once the run finishes. */}
      <AutoRefresh active={active} ms={4000} />
      <p className="muted">
        <Link href="/runs">Runs</Link> / {run.id}
      </p>
      <h1>{run.goal}</h1>
      <div className="kv">
        <span className="muted">Status</span>
        <span>
          <StatusBadge status={run.status} />
          {run.error ? <span className="muted"> · {run.error}</span> : null}
        </span>
        <span className="muted">Target</span>
        <a href={run.url}>{run.url}</a>
        <span className="muted">Started</span>
        <span>
          {fmtDate(run.startedAt ?? run.createdAt)} · took{' '}
          {fmtDuration(run.startedAt, run.finishedAt)}
        </span>
        <span className="muted">Cost</span>
        <span>{fmtUsd(run.costUsd)}</span>
      </div>

      <LiveRun runId={run.id} initial={live} />

      {run.scenarioName && report ? (
        <Comparison runId={run.id} scenario={run.scenarioName} />
      ) : null}

      {report ? (
        <>
          <h2>
            Summary{' '}
            <Link href={`/runs/${run.id}/report`} style={{ fontSize: '0.9rem', fontWeight: 400 }}>
              Open the full report →
            </Link>
          </h2>
          <p>{report.summary}</p>
          <h2>Issues ({report.issues.length})</h2>
          <table>
            <thead>
              <tr>
                <th>Severity</th>
                <th>Issue</th>
                <th>Personas</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {report.issues.map((m) => (
                <tr key={m.id}>
                  <td>
                    <SeverityBadge severity={m.severity} />
                  </td>
                  <td>
                    <Link href={`/runs/${run.id}/issues/${m.id}`}>{m.title}</Link>
                    <div className="muted" style={{ fontSize: '0.85rem' }}>
                      {m.category}
                    </div>
                  </td>
                  <td>{m.personas.join(', ')}</td>
                  <td>{m.evidence.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : (
        <p className="muted">
          No report yet{issues.length ? ` · ${issues.length} issue(s) reported so far` : ''}.
        </p>
      )}

      <h2>Personas</h2>
      <table>
        <thead>
          <tr>
            <th>Persona</th>
            <th>Status</th>
            <th>Outcome</th>
            <th>Steps</th>
            <th>Issues</th>
            <th>Cost</th>
          </tr>
        </thead>
        <tbody>
          {personas.map((p) => (
            <tr key={p.id}>
              <td>
                {p.name}
                <div className="muted" style={{ fontSize: '0.85rem' }}>
                  {p.personaKey}
                </div>
              </td>
              <td>
                <StatusBadge status={p.status} />
              </td>
              <td>
                <OutcomeBadge outcome={p.outcome} />
                {p.outcome ? (
                  <div className="muted" style={{ fontSize: '0.85rem' }}>
                    {p.outcome.reason}
                  </div>
                ) : null}
              </td>
              <td data-testid={`steps-${p.personaKey}`}>{stepCounts.get(p.id)}</td>
              <td>{issues.filter((i) => i.personaId === p.id).length}</td>
              <td>{fmtUsd(p.costUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
