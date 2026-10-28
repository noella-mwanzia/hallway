import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import {
  Issue,
  Persona,
  PersonaOutcome,
  Report,
  RunConfig,
  Scenario,
  Step,
  Usage,
  type ScenarioInput,
} from '@hallway/shared';
import type { HallwayDb } from './client';
import { createHash, randomBytes } from 'node:crypto';
import {
  apiKeys,
  apps,
  customPersonas,
  dismissals,
  domains,
  workspaces,
  issues,
  personas,
  runs,
  scenarios,
  steps,
  type PersonaRow,
  type RunRow,
  type ScenarioRow,
} from './schema';

/**
 * Every JSON field is parsed with the shared Zod schemas before it is written, so the database
 * never holds a shape the rest of Hallway can't read.
 */
/** `execute` returns `{ rows }` on PGlite and node-postgres, a plain array on postgres-js. */
function rowsOf(result: unknown): Record<string, unknown>[] {
  return (
    (result as { rows?: Record<string, unknown>[] }).rows ?? (result as Record<string, unknown>[])
  );
}

export class Repo {
  constructor(readonly db: HallwayDb) {}

  async createApp(input: { name: string; baseUrl: string; allowlist: string[] }) {
    const [row] = await this.db.insert(apps).values(input).returning();
    return row!;
  }

  async createRun(input: {
    id: string;
    config: RunConfig;
    appId?: string;
    scenarioName?: string;
    workspaceId?: string;
    personas: Persona[];
  }): Promise<{ run: RunRow; personas: PersonaRow[] }> {
    const config = RunConfig.parse(input.config);
    const cast = input.personas.map((p) => Persona.parse(p));
    return this.db.transaction(async (tx) => {
      const [run] = await tx
        .insert(runs)
        .values({
          id: input.id,
          workspaceId: input.workspaceId ?? 'default',
          ...(input.scenarioName ? { scenarioName: input.scenarioName } : {}),
          url: config.url,
          goal: config.goal,
          config,
          ...(input.appId ? { appId: input.appId } : {}),
        })
        .returning();
      const rows = cast.length
        ? await tx
            .insert(personas)
            .values(
              cast.map((p) => ({ runId: input.id, personaKey: p.id, name: p.name, profile: p })),
            )
            .returning()
        : [];
      return { run: run!, personas: rows };
    });
  }

  async setRunStatus(id: string, status: RunRow['status'], extra: { error?: string } = {}) {
    const now = new Date();
    await this.db
      .update(runs)
      .set({
        status,
        ...(status === 'running' ? { startedAt: now } : {}),
        ...(['succeeded', 'failed', 'cancelled'].includes(status) ? { finishedAt: now } : {}),
        ...(extra.error !== undefined ? { error: extra.error } : {}),
      })
      .where(eq(runs.id, id));
  }

  async setReport(id: string, report: Report) {
    await this.db
      .update(runs)
      .set({ report: Report.parse(report) })
      .where(eq(runs.id, id));
  }

  async personaFor(runId: string, personaKey: string): Promise<PersonaRow | undefined> {
    const [row] = await this.db
      .select()
      .from(personas)
      .where(and(eq(personas.runId, runId), eq(personas.personaKey, personaKey)));
    return row;
  }

  async startPersona(personaId: string) {
    await this.db
      .update(personas)
      .set({ status: 'running', startedAt: new Date(), error: null })
      .where(eq(personas.id, personaId));
  }

  /** Only a running persona may write: a killed worker that comes back can't add to its record. */
  private async isRunning(personaId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ status: personas.status })
      .from(personas)
      .where(eq(personas.id, personaId));
    return row?.status === 'running';
  }

  async insertStep(personaId: string, step: Step) {
    const s = Step.parse(step);
    if (!(await this.isRunning(personaId))) return false;
    await this.db
      .insert(steps)
      .values({
        personaId,
        idx: s.idx,
        tool: s.tool,
        input: s.input,
        resultSummary: s.resultSummary,
        isError: s.isError,
        url: s.url ?? null,
        thought: s.thought ?? null,
        screenshotKey: s.screenshotKey ?? null,
        at: new Date(s.at),
        durationMs: s.durationMs ?? null,
      })
      .onConflictDoNothing();
  }

  async insertIssue(runId: string, personaId: string, issue: Issue) {
    const i = Issue.parse(issue);
    if (!(await this.isRunning(personaId))) return false;
    await this.db
      .insert(issues)
      .values({
        issueKey: i.id,
        personaId,
        runId,
        stepIdx: i.stepIdx,
        severity: i.severity,
        category: i.category,
        title: i.title,
        detail: i.detail,
        ref: i.ref ?? null,
        url: i.url ?? null,
        screenshotKey: i.screenshotKey ?? null,
      })
      .onConflictDoNothing();
  }

  async finishPersona(
    personaId: string,
    result: { outcome: PersonaOutcome; usage: Usage; traceKey?: string; videoKey?: string },
  ) {
    const usage = Usage.parse(result.usage);
    await this.db
      .update(personas)
      .set({
        status: 'done',
        outcome: PersonaOutcome.parse(result.outcome),
        usage,
        costUsd: usage.costUsd,
        traceKey: result.traceKey ?? null,
        videoKey: result.videoKey ?? null,
        finishedAt: new Date(),
      })
      // Compare-and-set: a persona already marked failed (killed) stays failed.
      .where(and(eq(personas.id, personaId), eq(personas.status, 'running')));
  }

  /**
   * Personas left `running` when their worker died (crash, kill, timeout): mark them failed,
   * keeping the steps and issues they wrote. Returns how many were marked.
   */
  async markInterrupted(
    runId: string,
    reason = 'Interrupted: the worker stopped before this persona finished.',
  ): Promise<number> {
    const rows = await this.db
      .update(personas)
      .set({
        status: 'failed',
        error: reason,
        outcome: PersonaOutcome.parse({ status: 'blocked', blockedBy: 'error', reason }),
        finishedAt: new Date(),
      })
      .where(and(eq(personas.runId, runId), eq(personas.status, 'running')))
      .returning({ id: personas.id });
    return rows.length;
  }

  /** A persona that crashed or was killed: keeps the steps it wrote and says why. */
  async failPersona(personaId: string, error: string) {
    await this.db
      .update(personas)
      .set({
        status: 'failed',
        error,
        outcome: PersonaOutcome.parse({ status: 'blocked', blockedBy: 'error', reason: error }),
        finishedAt: new Date(),
      })
      .where(eq(personas.id, personaId));
  }

  /** Before a retry: drop what a failed attempt wrote so the new attempt starts clean. */
  async resetPersona(personaId: string) {
    await this.db.delete(issues).where(eq(issues.personaId, personaId));
    await this.db.delete(steps).where(eq(steps.personaId, personaId));
    await this.db
      .update(personas)
      .set({
        status: 'queued',
        outcome: null,
        usage: null,
        costUsd: 0,
        error: null,
        startedAt: null,
        finishedAt: null,
      })
      .where(eq(personas.id, personaId));
  }

  /** Issues of a run as shared `Issue` objects (for the synthesizer and the eval). */
  async runIssues(runId: string): Promise<Issue[]> {
    const rows = await this.db
      .select({ i: issues, personaKey: personas.personaKey })
      .from(issues)
      .innerJoin(personas, eq(issues.personaId, personas.id))
      .where(eq(issues.runId, runId))
      .orderBy(asc(issues.createdAt), asc(issues.issueKey));
    return rows.map(({ i, personaKey }) =>
      Issue.parse({
        id: i.issueKey,
        personaId: personaKey,
        stepIdx: i.stepIdx,
        severity: i.severity,
        category: i.category,
        title: i.title,
        detail: i.detail,
        ...(i.ref ? { ref: i.ref } : {}),
        ...(i.url ? { url: i.url } : {}),
        ...(i.screenshotKey ? { screenshotKey: i.screenshotKey } : {}),
      }),
    );
  }

  async stepCount(personaId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: sql<number>`count(*)::int` })
      .from(steps)
      .where(eq(steps.personaId, personaId));
    return row?.n ?? 0;
  }

  /** Creates or replaces a custom persona; the profile is checked against the shared schema. */
  // Workspace-scoped (HW-601): pass the workspace of the signed-in user or API key.

  async saveCustomPersona(profile: Persona, workspaceId = 'default'): Promise<Persona> {
    const p = Persona.parse(profile);
    await this.db
      .insert(customPersonas)
      .values({ workspaceId, id: p.id, profile: p })
      .onConflictDoUpdate({
        target: [customPersonas.workspaceId, customPersonas.id],
        set: { profile: p, updatedAt: new Date() },
      });
    return p;
  }

  async listCustomPersonas(workspaceId = 'default'): Promise<Persona[]> {
    const rows = await this.db
      .select()
      .from(customPersonas)
      .where(eq(customPersonas.workspaceId, workspaceId))
      .orderBy(asc(customPersonas.id));
    return rows.map((r) => Persona.parse(r.profile));
  }

  async getCustomPersona(id: string, workspaceId = 'default'): Promise<Persona | undefined> {
    const [row] = await this.db
      .select()
      .from(customPersonas)
      .where(and(eq(customPersonas.workspaceId, workspaceId), eq(customPersonas.id, id)));
    return row ? Persona.parse(row.profile) : undefined;
  }

  async deleteCustomPersona(id: string, workspaceId = 'default') {
    await this.db
      .delete(customPersonas)
      .where(and(eq(customPersonas.workspaceId, workspaceId), eq(customPersonas.id, id)));
  }

  async saveScenario(spec: ScenarioInput, workspaceId = 'default'): Promise<Scenario> {
    const s = Scenario.parse(spec);
    await this.db
      .insert(scenarios)
      .values({ workspaceId, name: s.name, spec: s })
      .onConflictDoUpdate({
        target: [scenarios.workspaceId, scenarios.name],
        set: { spec: s, updatedAt: new Date() },
      });
    return s;
  }

  async getScenario(name: string, workspaceId = 'default'): Promise<ScenarioRow | undefined> {
    const [row] = await this.db
      .select()
      .from(scenarios)
      .where(and(eq(scenarios.workspaceId, workspaceId), eq(scenarios.name, name)));
    return row ? { ...row, spec: Scenario.parse(row.spec) } : undefined;
  }

  listScenarios(workspaceId = 'default') {
    return this.db
      .select()
      .from(scenarios)
      .where(eq(scenarios.workspaceId, workspaceId))
      .orderBy(asc(scenarios.name));
  }

  /** The run new runs of this scenario are compared against (HW-502). */
  async setScenarioBaseline(name: string, runId: string | null, workspaceId = 'default') {
    await this.db
      .update(scenarios)
      .set({ baselineRunId: runId, updatedAt: new Date() })
      .where(and(eq(scenarios.workspaceId, workspaceId), eq(scenarios.name, name)));
  }

  async addDismissal(d: {
    scenarioName: string;
    title: string;
    category: string;
    route: string;
    reason: 'wont_fix' | 'false_positive';
    note?: string;
    workspaceId?: string;
  }) {
    const [row] = await this.db
      .insert(dismissals)
      .values({ ...d, workspaceId: d.workspaceId ?? 'default' })
      .returning();
    return row!;
  }

  listDismissals(scenarioName: string, workspaceId = 'default') {
    return this.db
      .select()
      .from(dismissals)
      .where(
        and(eq(dismissals.workspaceId, workspaceId), eq(dismissals.scenarioName, scenarioName)),
      )
      .orderBy(asc(dismissals.createdAt));
  }

  /** Creates an API key; the plain key is returned once and never stored. */
  async createApiKey(
    name: string,
    workspaceId = 'default',
  ): Promise<{ key: string; id: string; prefix: string }> {
    const key = `hw_${randomBytes(24).toString('base64url')}`;
    const prefix = key.slice(0, 10);
    const [row] = await this.db
      .insert(apiKeys)
      .values({ name, workspaceId, prefix, hash: hashKey(key) })
      .returning();
    return { key, id: row!.id, prefix };
  }

  /** The key's row if it exists and isn't revoked (looked up by hash). */
  async verifyApiKey(key: string) {
    if (!/^hw_[A-Za-z0-9_-]{20,}$/.test(key)) return undefined;
    const [row] = await this.db
      .select()
      .from(apiKeys)
      .where(and(eq(apiKeys.hash, hashKey(key)), isNull(apiKeys.revokedAt)));
    if (row)
      await this.db.update(apiKeys).set({ lastUsedAt: new Date() }).where(eq(apiKeys.id, row.id));
    return row;
  }

  listApiKeys(workspaceId = 'default') {
    return this.db
      .select({
        id: apiKeys.id,
        name: apiKeys.name,
        prefix: apiKeys.prefix,
        createdAt: apiKeys.createdAt,
        lastUsedAt: apiKeys.lastUsedAt,
        revokedAt: apiKeys.revokedAt,
      })
      .from(apiKeys)
      .where(eq(apiKeys.workspaceId, workspaceId))
      .orderBy(asc(apiKeys.createdAt));
  }

  async revokeApiKey(id: string, workspaceId?: string) {
    await this.db
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(
        workspaceId
          ? and(eq(apiKeys.id, id), eq(apiKeys.workspaceId, workspaceId))
          : eq(apiKeys.id, id),
      );
  }

  async addDomain(workspaceId: string, domain: string): Promise<{ domain: string; token: string }> {
    const d = domain.trim().toLowerCase();
    const token = `hallway-verify-${randomBytes(12).toString('hex')}`;
    await this.db.insert(domains).values({ workspaceId, domain: d, token }).onConflictDoNothing();
    const [row] = await this.db
      .select()
      .from(domains)
      .where(and(eq(domains.workspaceId, workspaceId), eq(domains.domain, d)));
    return { domain: d, token: row!.token };
  }

  listDomains(workspaceId: string) {
    return this.db
      .select()
      .from(domains)
      .where(eq(domains.workspaceId, workspaceId))
      .orderBy(asc(domains.domain));
  }

  async markDomainVerified(workspaceId: string, domain: string, method: 'dns' | 'file' | 'meta') {
    await this.db
      .update(domains)
      .set({ verifiedAt: new Date(), method })
      .where(and(eq(domains.workspaceId, workspaceId), eq(domains.domain, domain)));
  }

  async verifiedDomains(workspaceId: string): Promise<string[]> {
    const rows = await this.db
      .select({ d: domains.domain, v: domains.verifiedAt })
      .from(domains)
      .where(eq(domains.workspaceId, workspaceId));
    return rows.filter((r) => r.v).map((r) => r.d);
  }

  /** Dollars spent by a workspace's runs since `since` (default: start of this UTC month). */
  async spendSince(workspaceId: string, since = monthStart()): Promise<number> {
    const [row] = await this.db
      .select({ total: sql<number>`coalesce(sum(${runs.costUsd}), 0)::float` })
      .from(runs)
      .where(
        and(eq(runs.workspaceId, workspaceId), sql`${runs.createdAt} >= ${since.toISOString()}`),
      );
    return row?.total ?? 0;
  }

  /** Runs, persona-minutes and dollars per UTC day for the last `days` days (HW-603). */
  async usageByDay(
    workspaceId: string,
    days = 30,
  ): Promise<{ day: string; runs: number; personaMinutes: number; costUsd: number }[]> {
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const rows = await this.db.execute(sql`
      select to_char(date_trunc('day', r.created_at at time zone 'UTC'), 'YYYY-MM-DD') as day,
             count(distinct r.id)::int as runs,
             coalesce(sum(extract(epoch from (p.finished_at - p.started_at)) / 60.0), 0)::float as persona_minutes,
             coalesce(sum(p.cost_usd), 0)::float as cost_usd
      from runs r left join personas p on p.run_id = r.id
      where r.workspace_id = ${workspaceId} and r.created_at >= ${since}
      group by 1 order by 1 desc`);
    return rowsOf(rows).map((r) => ({
      day: String(r.day),
      runs: Number(r.runs),
      personaMinutes: Math.round(Number(r.persona_minutes) * 10) / 10,
      costUsd: Math.round(Number(r.cost_usd) * 1e4) / 1e4,
    }));
  }

  async setCaps(workspaceId: string, caps: { monthlyCapUsd?: number; runCapUsd?: number }) {
    await this.db.update(workspaces).set(caps).where(eq(workspaces.id, workspaceId));
  }

  async getWorkspaceCaps(workspaceId: string) {
    const [w] = await this.db
      .select({ monthlyCapUsd: workspaces.monthlyCapUsd, runCapUsd: workspaces.runCapUsd })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    return w ?? { monthlyCapUsd: 50, runCapUsd: 10 };
  }

  async addRunCost(runId: string) {
    await this.db.execute(
      sql`update runs set cost_usd = (select coalesce(sum(cost_usd), 0) from personas where run_id = ${runId}) where id = ${runId}`,
    );
  }

  async getRun(id: string) {
    const [run] = await this.db.select().from(runs).where(eq(runs.id, id));
    if (!run) return undefined;
    const cast = await this.db
      .select()
      .from(personas)
      .where(eq(personas.runId, id))
      .orderBy(asc(personas.personaKey));
    return { run, personas: cast };
  }

  listRuns(limit = 50, workspaceId?: string) {
    const q = this.db.select().from(runs);
    return (workspaceId ? q.where(eq(runs.workspaceId, workspaceId)) : q)
      .orderBy(desc(runs.createdAt))
      .limit(limit);
  }

  /** A run only if it belongs to the workspace: the tenancy check for pages and the API. */
  async getRunIn(workspaceId: string, id: string) {
    const r = await this.getRun(id);
    return r && r.run.workspaceId === workspaceId ? r : undefined;
  }

  /**
   * Admin view (HW-605), across all workspaces: runs that failed, or where a persona crashed or
   * was blocked (budget, error, limits), newest first. Each comes with what's needed to see why:
   * the run's error, each troubled persona's error/outcome, and its last steps.
   */
  async failedRuns(limit = 50) {
    const ids = await this.db.execute(sql`
      select r.id from runs r
      where r.status = 'failed' or exists (
        select 1 from personas p where p.run_id = r.id
          and (p.status = 'failed' or p.outcome_json->>'status' = 'blocked'))
      order by r.created_at desc limit ${limit}`);
    const out = [];
    for (const { id } of rowsOf(ids) as { id: string }[]) {
      const found = await this.getRun(id);
      if (!found) continue;
      const troubled = found.personas.filter(
        (p) => p.status === 'failed' || p.outcome?.status === 'blocked',
      );
      out.push({
        run: found.run,
        personas: await Promise.all(
          troubled.map(async (p) => ({
            personaKey: p.personaKey,
            name: p.name,
            status: p.status,
            error: p.error,
            outcome: p.outcome,
            costUsd: p.costUsd,
            lastSteps: await this.recentSteps(p.id, 3),
          })),
        ),
      });
    }
    return out;
  }

  /**
   * Admin view (HW-605): finished runs from the last `days` days costing at least `factor` times
   * the median run in that window (and at least $0.01), most expensive first.
   */
  async costOutliers(days = 30, factor = 3, limit = 20) {
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const rows = await this.db.execute(sql`
      with recent as (
        select id, workspace_id, url, status, cost_usd, created_at from runs
        where created_at >= ${since} and status in ('succeeded', 'failed')
      ), m as (
        select percentile_cont(0.5) within group (order by cost_usd) as median from recent
      )
      select recent.id, recent.workspace_id, recent.url, recent.status, recent.cost_usd::float as cost_usd,
             m.median::float as median, recent.created_at
      from recent, m
      where recent.cost_usd >= greatest(m.median * ${factor}, 0.01)
      order by recent.cost_usd desc limit ${limit}`);
    return (
      rowsOf(rows) as {
        id: string;
        workspace_id: string;
        url: string;
        status: string;
        cost_usd: number;
        median: number;
        created_at: string | Date;
      }[]
    ).map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      url: r.url,
      status: r.status,
      costUsd: r.cost_usd,
      medianUsd: r.median,
      createdAt: new Date(r.created_at),
    }));
  }

  /** The last `n` steps, oldest first (the live view reads only these). */
  async recentSteps(personaId: string, n: number) {
    const rows = await this.db
      .select()
      .from(steps)
      .where(eq(steps.personaId, personaId))
      .orderBy(desc(steps.idx))
      .limit(n);
    return rows.reverse();
  }

  stepsFor(personaId: string) {
    return this.db
      .select()
      .from(steps)
      .where(eq(steps.personaId, personaId))
      .orderBy(asc(steps.idx));
  }

  issuesFor(runId: string) {
    return this.db
      .select()
      .from(issues)
      .where(eq(issues.runId, runId))
      .orderBy(asc(issues.createdAt), asc(issues.issueKey));
  }
}

export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export function monthStart(now = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}
