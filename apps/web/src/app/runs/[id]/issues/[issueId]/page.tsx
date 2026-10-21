import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Report } from '@hallway/shared';
import { hallway } from '@/lib/hallway';
import { SeverityBadge } from '../../../../badges';
import { requireSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function IssuePage({
  params,
}: {
  params: Promise<{ id: string; issueId: string }>;
}) {
  const { id, issueId } = await params;
  const { repo, store } = await hallway();
  const { workspace } = await requireSession();
  const found = await repo.getRunIn(workspace.id, id);
  if (!found?.run.report) notFound();
  const report = Report.parse(found.run.report);
  const issue = report.issues.find((m) => m.id === issueId);
  if (!issue) notFound();
  const raw = await repo.issuesFor(id);
  const evidence = await Promise.all(
    issue.evidence.map(async (e) => {
      const r = raw.find((x) => x.issueKey === e.issueId);
      return {
        ...e,
        title: r?.title ?? e.issueId,
        detail: r?.detail ?? '',
        shot: r?.screenshotKey ? await store.signedUrl(r.screenshotKey, 3600) : undefined,
      };
    }),
  );
  return (
    <section>
      <p className="muted">
        <Link href="/runs">Runs</Link> / <Link href={`/runs/${id}`}>{id}</Link> / {issue.id}
      </p>
      <h1>{issue.title}</h1>
      <p className="row">
        <SeverityBadge severity={issue.severity} />
        <span className="muted">
          {issue.category} · hit by {issue.personas.join(', ')}
        </span>
      </p>
      <p>{issue.detail}</p>
      <h2>Evidence ({evidence.length})</h2>
      <div className="grid">
        {evidence.map((e) => (
          <div className="card" key={e.issueId}>
            <strong>{e.personaId}</strong>
            <p style={{ margin: '6px 0' }}>&ldquo;{e.title}&rdquo;</p>
            <p className="muted" style={{ margin: '6px 0' }}>
              {e.detail}
            </p>
            {e.shot ? (
              <img
                className="shot"
                src={e.shot}
                alt={`Screenshot when ${e.personaId} reported it`}
              />
            ) : null}
            <Link href={`/runs/${id}/replay/${encodeURIComponent(e.personaId)}?step=${e.stepIdx}`}>
              Replay from step {e.stepIdx}
            </Link>
          </div>
        ))}
      </div>
    </section>
  );
}
