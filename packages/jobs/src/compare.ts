import type { Repo } from '@hallway/db';
import {
  comparable,
  compareRuns,
  HeuristicTiebreaker,
  type DiffEntry,
  type DiffStatus,
  type Tiebreaker,
} from '@hallway/eval';
import { Report } from '@hallway/shared';

export interface RunComparison {
  runId: string;
  scenario: string | null;
  baselineRunId: string | null;
  counts: Record<DiffStatus, number>;
  entries: DiffEntry[];
}

/**
 * Compares a finished run with its scenario's baseline (or an explicit baseline run). Without a
 * baseline every issue is `new`.
 */
export async function compareRun(
  repo: Repo,
  runId: string,
  opts: { baselineRunId?: string; tiebreaker?: Tiebreaker } = {},
): Promise<RunComparison> {
  const found = await repo.getRun(runId);
  if (!found?.run.report) throw new Error(`Run ${runId} has no report yet.`);
  const scenario = found.run.scenarioName;
  let baselineRunId =
    opts.baselineRunId ??
    (scenario
      ? ((await repo.getScenario(scenario, found.run.workspaceId))?.baselineRunId ?? null)
      : null);
  if (baselineRunId === runId) baselineRunId = null;
  const issuesOf = async (id: string) => {
    const r = await repo.getRunIn(found.run.workspaceId, id);
    if (!r?.run.report) return [];
    const raw = await repo.runIssues(id);
    return Report.parse(r.run.report).issues.map((m) => comparable(m, raw));
  };
  const current = await issuesOf(runId);
  const baseline = baselineRunId ? await issuesOf(baselineRunId) : [];
  const dismissed = scenario ? await repo.listDismissals(scenario, found.run.workspaceId) : [];
  const entries = await compareRuns(
    baseline,
    current,
    opts.tiebreaker ?? new HeuristicTiebreaker(),
    dismissed.map((d) => ({
      title: d.title,
      category: d.category,
      route: d.route,
      reason: d.reason,
    })),
  );
  const counts = { new: 0, still_present: 0, fixed: 0, dismissed: 0 } as Record<DiffStatus, number>;
  for (const e of entries) counts[e.status] += 1;
  return { runId, scenario, baselineRunId, counts, entries };
}
