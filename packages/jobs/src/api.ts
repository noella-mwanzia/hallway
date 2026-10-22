import type { Repo } from '@hallway/db';
import type { Tiebreaker } from '@hallway/eval';
import { Report } from '@hallway/shared';
import type { ArtifactStore } from '@hallway/storage';
import { compareRun } from './compare';
import type { JobRunner } from './runner';
import { CapError } from './caps';
import { DomainError } from './domains';
import { createScenarioRun, ScenarioError } from './scenario';

/**
 * The public REST API (HW-503), framework-free: `Request` in, `Response` out. The dashboard mounts
 * it under /api/v1; the CLI and the GitHub Action use nothing else.
 *
 *   POST /api/v1/scenarios/:name/runs   { vars?: { preview_url: "…" } } → 202 { runId, links }
 *   GET  /api/v1/runs/:id                → status, personas, report summary
 *   GET  /api/v1/runs/:id/comparison     → new / still present / fixed / dismissed vs the baseline
 *
 * Every request needs `Authorization: Bearer <api key>`.
 */
export interface ApiDeps {
  repo: Repo;
  runner: JobRunner;
  /** Public base URL of the dashboard, for links. */
  baseUrl: string;
  store?: ArtifactStore;
  tiebreaker?: Tiebreaker;
  /** Allow localhost targets (local development only; never in production). */
  allowLocalTargets?: boolean;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export async function handleApi(req: Request, deps: ApiDeps): Promise<Response> {
  const url = new URL(req.url);
  const auth = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') ?? '')?.[1];
  const key = auth ? await deps.repo.verifyApiKey(auth) : undefined;
  if (!key)
    return json(401, { error: 'Missing or invalid API key. Send Authorization: Bearer <key>.' });
  const parts = url.pathname
    .replace(/^\/api\/v1\/?/, '')
    .split('/')
    .filter(Boolean)
    .map(decodeURIComponent);
  try {
    if (
      req.method === 'POST' &&
      parts[0] === 'scenarios' &&
      parts[2] === 'runs' &&
      parts.length === 3
    ) {
      const body = (await req.json().catch(() => ({}))) as { vars?: Record<string, unknown> };
      const vars = Object.fromEntries(
        Object.entries(body.vars ?? {}).filter(([, v]) => typeof v === 'string'),
      ) as Record<string, string>;
      const { runId } = await createScenarioRun(deps.repo, parts[1]!, vars, {
        workspaceId: key.workspaceId,
        allowLocal: deps.allowLocalTargets ?? false,
      });
      void deps.runner.trigger('run.orchestrate', { runId }).catch(() => undefined);
      return json(202, { runId, status: 'queued', links: links(deps.baseUrl, runId) });
    }
    if (req.method === 'GET' && parts[0] === 'runs' && parts.length === 2) {
      const found = await deps.repo.getRunIn(key.workspaceId, parts[1]!);
      if (!found) return json(404, { error: 'No such run.' });
      const issues = await deps.repo.issuesFor(found.run.id);
      const report = found.run.report ? Report.parse(found.run.report) : null;
      return json(200, {
        id: found.run.id,
        status: found.run.status,
        scenario: found.run.scenarioName,
        url: found.run.url,
        goal: found.run.goal,
        costUsd: found.run.costUsd,
        personas: await Promise.all(
          found.personas.map(async (p) => ({
            id: p.personaKey,
            name: p.name,
            status: p.status,
            outcome: p.outcome,
            steps: await deps.repo.stepCount(p.id),
            issues: issues.filter((i) => i.personaId === p.id).length,
          })),
        ),
        report: report ? { summary: report.summary, issues: report.issues.length } : null,
        links: links(deps.baseUrl, found.run.id),
      });
    }
    if (
      req.method === 'GET' &&
      parts[0] === 'runs' &&
      parts[2] === 'comparison' &&
      parts.length === 3
    ) {
      const runId = parts[1]!;
      const found = await deps.repo.getRunIn(key.workspaceId, runId);
      if (!found) return json(404, { error: 'No such run.' });
      if (!found.run.report)
        return json(409, {
          error: `Run is ${found.run.status}; the comparison is ready when it has a report.`,
        });
      const raw = await deps.repo.runIssues(runId);
      const cmp = await compareRun(
        deps.repo,
        runId,
        deps.tiebreaker ? { tiebreaker: deps.tiebreaker } : {},
      );
      return json(200, {
        runId,
        scenario: cmp.scenario,
        baselineRunId: cmp.baselineRunId,
        counts: cmp.counts,
        entries: await Promise.all(
          cmp.entries.map(async (e) => {
            const i = e.current ?? e.baseline!;
            const shotKey = e.current?.first
              ? raw.find((r) => r.id === e.current!.first!.issueId)?.screenshotKey
              : undefined;
            return {
              status: e.status,
              title: i.title,
              detail: i.detail,
              severity: i.severity,
              category: i.category,
              route: i.fp.route,
              ...(e.dismissal ? { dismissal: e.dismissal } : {}),
              ...(e.current?.first
                ? {
                    replayUrl: `${deps.baseUrl}/runs/${runId}/replay/${encodeURIComponent(e.current.first.personaId)}?step=${e.current.first.stepIdx}`,
                  }
                : {}),
              ...(shotKey && deps.store
                ? { screenshotUrl: await deps.store.signedUrl(shotKey, 7 * 24 * 3600) }
                : {}),
            };
          }),
        ),
        links: links(deps.baseUrl, runId),
      });
    }
    return json(404, { error: `No route ${req.method} ${url.pathname}.` });
  } catch (e) {
    if (e instanceof DomainError) return json(403, { error: e.message });
    if (e instanceof CapError) return json(402, { error: e.message });
    if (e instanceof ScenarioError) return json(400, { error: e.message });
    return json(500, { error: 'Internal error.' });
  }
}

const links = (base: string, runId: string) => ({
  status: `${base}/api/v1/runs/${runId}`,
  comparison: `${base}/api/v1/runs/${runId}/comparison`,
  report: `${base}/runs/${runId}/report`,
  run: `${base}/runs/${runId}`,
});
