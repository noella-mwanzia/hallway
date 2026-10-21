import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Report } from '@hallway/shared';
import { hallway } from '@/lib/hallway';
import { issueMarkdown, newIssueUrl } from '@/lib/export';
import { requireSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

/** Export selected issues to GitHub: prefilled "new issue" links the person files themselves. */
export default async function ExportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ids?: string | string[]; repo?: string }>;
}) {
  const { id } = await params;
  const q = await searchParams;
  const { repo, store } = await hallway();
  const { workspace } = await requireSession();
  const found = await repo.getRunIn(workspace.id, id);
  if (!found?.run.report) notFound();
  const report = Report.parse(found.run.report);
  const ids = (Array.isArray(q.ids) ? q.ids : (q.ids ?? '').split(',')).filter(Boolean);
  const chosen = report.issues.filter((m) => ids.includes(m.id));
  const ghRepo = q.repo ?? process.env.HALLWAY_GITHUB_REPO ?? '';
  const raw = await repo.runIssues(id);
  const base = process.env.HALLWAY_WEB_URL ?? 'http://localhost:3000';
  const items = await Promise.all(
    chosen.map(async (m) => {
      const first = m.evidence[0]!;
      const row = await repo.personaFor(id, first.personaId);
      const steps = row
        ? (await repo.stepsFor(row.id)).filter(
            (s) => s.idx <= first.stepIdx && s.tool !== 'snapshot' && s.tool !== 'report_issue',
          )
        : [];
      const shotKey = raw.find((r) => r.id === first.issueId)?.screenshotKey;
      const md = issueMarkdown({
        issue: m,
        raw,
        stepsBefore: steps.map((s) => ({
          personaId: first.personaId,
          idx: s.idx,
          tool: s.tool,
          input: JSON.stringify(s.input),
          summary: s.resultSummary,
          url: s.url,
        })),
        runUrl: `${base}/runs/${id}/report`,
        replayUrl: `${base}/runs/${id}/replay/${encodeURIComponent(first.personaId)}?step=${first.stepIdx}`,
        ...(shotKey ? { screenshotUrl: await store.signedUrl(shotKey, 7 * 24 * 3600) } : {}),
        goal: found.run.goal,
        target: found.run.url,
        personas: report.personaOutcomes,
      });
      return { m, md };
    }),
  );
  return (
    <section>
      <p className="muted">
        <Link href={`/runs/${id}/report`}>Report</Link> / export to GitHub
      </p>
      <h1>Export {items.length} issue(s) to GitHub</h1>
      <form className="row" method="get">
        {ids.map((x) => (
          <input key={x} type="hidden" name="ids" value={x} />
        ))}
        <label>
          Repository (owner/name)
          <input
            name="repo"
            defaultValue={ghRepo}
            placeholder="acme/web-app"
            pattern="[\w.-]+/[\w.-]+"
          />
        </label>
        <button className="btn secondary" type="submit" style={{ alignSelf: 'flex-end' }}>
          Use this repository
        </button>
      </form>
      <p className="muted">
        Each link opens GitHub&apos;s own &ldquo;new issue&rdquo; page, filled in. You review it and
        file it; Hallway never creates issues for you.
      </p>
      {items.map(({ m, md }) => (
        <article key={m.id} className="card" style={{ marginTop: 12 }} aria-label={md.title}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <strong>{md.title}</strong>
            {ghRepo ? (
              <a
                className="btn"
                href={newIssueUrl(ghRepo, md.title, md.body)}
                target="_blank"
                rel="noreferrer"
              >
                Open in GitHub
              </a>
            ) : (
              <span className="muted">Pick a repository to get a GitHub link</span>
            )}
          </div>
          <label style={{ marginTop: 8 }}>
            Issue text
            <textarea readOnly rows={12} value={md.body} />
          </label>
        </article>
      ))}
    </section>
  );
}
