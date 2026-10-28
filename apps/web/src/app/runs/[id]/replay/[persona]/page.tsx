import Link from 'next/link';
import { notFound } from 'next/navigation';
import { hallway } from '@/lib/hallway';
import Replay, { type ReplayStep } from './replay';
import { requireSession } from '@/lib/session';

export const dynamic = 'force-dynamic';

export default async function ReplayPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; persona: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { id, persona } = await params;
  const { step } = await searchParams;
  const { repo, store } = await hallway();
  const { workspace } = await requireSession();
  if (!(await repo.getRunIn(workspace.id, id))) notFound();
  const row = await repo.personaFor(id, decodeURIComponent(persona));
  if (!row) notFound();
  const rows = await repo.stepsFor(row.id);
  const issues = (await repo.issuesFor(id)).filter((i) => i.personaId === row.id);
  const start = (row.startedAt ?? rows[0]?.at ?? new Date()).getTime();
  const steps: ReplayStep[] = await Promise.all(
    rows.map(async (s) => ({
      idx: s.idx,
      tool: s.tool,
      input: JSON.stringify(s.input),
      summary: s.resultSummary,
      thought: s.thought,
      url: s.url,
      isError: s.isError,
      atOffsetS: Math.max(0, (s.at.getTime() - start) / 1000),
      shot: s.screenshotKey ? await store.signedUrl(s.screenshotKey, 3600) : null,
      issues: issues.filter((i) => i.stepIdx === s.idx).map((i) => `[${i.severity}] ${i.title}`),
    })),
  );
  const video = row.videoKey ? await store.signedUrl(row.videoKey, 3600) : null;
  const trace = row.traceKey ? await store.signedUrl(row.traceKey, 3600) : null;
  const wanted = Number(step ?? 0);
  return (
    <section>
      <p className="muted">
        <Link href="/runs">Runs</Link> / <Link href={`/runs/${id}`}>{id}</Link> / replay /{' '}
        {row.personaKey}
      </p>
      <h1>Replay: {row.name}</h1>
      <Replay
        steps={steps}
        initial={Number.isInteger(wanted) ? wanted : 0}
        video={video}
        trace={trace}
      />
    </section>
  );
}
