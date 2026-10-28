import Link from 'next/link';
import { notFound } from 'next/navigation';
import { IssueCategory, Report, Severity } from '@hallway/shared';
import { hallway } from '@/lib/hallway';
import { fmtUsd } from '@/lib/format';
import { OutcomeBadge, SeverityBadge } from '../../../badges';
import { requireSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

type Search = { persona?: string; category?: string; severity?: string };

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Search>;
}) {
  const { id } = await params;
  const filter = await searchParams;
  const { repo, store } = await hallway();
  const { workspace } = await requireSession();
  const found = await repo.getRunIn(workspace.id, id);
  if (!found) notFound();
  if (!found.run.report) {
    return (
      <section>
        <h1>Report</h1>
        <p className="muted">
          No report yet: the run is {found.run.status}.{' '}
          <Link href={`/runs/${id}`}>Watch it live</Link>.
        </p>
      </section>
    );
  }
  const report = Report.parse(found.run.report);
  const raw = await repo.issuesFor(id);
  const personas = report.personaOutcomes.map((p) => p.personaId);
  const shown = report.issues.filter(
    (m) =>
      (!filter.persona || m.personas.includes(filter.persona)) &&
      (!filter.category || m.category === filter.category) &&
      (!filter.severity || m.severity === filter.severity),
  );
  const shotFor = async (issueKey: string) => {
    const key = raw.find((r) => r.issueKey === issueKey)?.screenshotKey;
    return key ? store.signedUrl(key, 3600) : undefined;
  };
  return (
    <section>
      <p className="muted">
        <Link href="/runs">Runs</Link> / <Link href={`/runs/${id}`}>{id}</Link> / report
      </p>
      <h1>Report: {found.run.goal}</h1>
      <p>{report.summary}</p>

      <h2>Personas</h2>
      <table>
        <thead>
          <tr>
            <th>Persona</th>
            <th>Outcome</th>
            <th>Issues</th>
            <th>Steps</th>
            <th>Cost</th>
          </tr>
        </thead>
        <tbody>
          {report.personaOutcomes.map((p) => (
            <tr key={p.personaId}>
              <td>{p.name}</td>
              <td>
                <OutcomeBadge outcome={p.outcome} />{' '}
                <span className="muted">{p.outcome.reason}</span>
              </td>
              <td>{p.issueCount}</td>
              <td>{p.steps}</td>
              <td>{fmtUsd(p.costUsd)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>
        Issues ({shown.length}
        {shown.length !== report.issues.length ? ` of ${report.issues.length}` : ''})
      </h2>
      <form className="row" method="get" aria-label="Filter issues">
        <label>
          Persona
          <select name="persona" defaultValue={filter.persona ?? ''}>
            <option value="">All</option>
            {personas.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select name="category" defaultValue={filter.category ?? ''}>
            <option value="">All</option>
            {IssueCategory.options.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Severity
          <select name="severity" defaultValue={filter.severity ?? ''}>
            <option value="">All</option>
            {Severity.options.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button className="btn secondary" type="submit" style={{ alignSelf: 'flex-end' }}>
          Filter
        </button>
      </form>

      <form id="bulk-export" method="get" action={`/runs/${id}/export`} style={{ marginTop: 8 }}>
        <button className="btn secondary" type="submit">
          Export selected to GitHub
        </button>
      </form>
      {shown.map(async (m) => (
        <article
          key={m.id}
          className="card"
          style={{ marginTop: 12 }}
          aria-labelledby={`issue-${m.id}`}
        >
          <div className="row">
            <input
              type="checkbox"
              name="ids"
              value={m.id}
              form="bulk-export"
              aria-label={`Select ${m.title}`}
            />
            <SeverityBadge severity={m.severity} />
            <strong id={`issue-${m.id}`}>
              <Link href={`/runs/${id}/issues/${m.id}`}>{m.title}</Link>
            </strong>
            <span className="muted">
              {m.category} · hit by {m.personas.length} persona{m.personas.length === 1 ? '' : 's'}:{' '}
              {m.personas.join(', ')}
            </span>
          </div>
          <p>
            {m.detail} <Link href={`/runs/${id}/export?ids=${m.id}`}>Create GitHub issue</Link>
          </p>
          <div className="grid">
            {await Promise.all(
              m.evidence.map(async (e) => {
                const r = raw.find((x) => x.issueKey === e.issueId);
                const shot = await shotFor(e.issueId);
                return (
                  <div key={e.issueId} className="card">
                    <div>
                      <strong>{e.personaId}</strong>: &ldquo;{r?.title ?? e.issueId}&rdquo;
                    </div>
                    {r?.detail ? <div className="muted">{r.detail}</div> : null}
                    {shot ? (
                      <img className="shot" src={shot} alt={`Screenshot from ${e.personaId}`} />
                    ) : null}
                    <Link
                      href={`/runs/${id}/replay/${encodeURIComponent(e.personaId)}?step=${e.stepIdx}`}
                    >
                      Step {e.stepIdx} →
                    </Link>
                  </div>
                );
              }),
            )}
          </div>
        </article>
      ))}
    </section>
  );
}
