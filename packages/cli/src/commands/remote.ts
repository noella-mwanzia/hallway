import { DEFAULT_RUNS_DIR, listBuiltinPersonas, loadPersona, newRunId } from '@hallway/agent';
import { openDb, Repo, type DbHandle } from '@hallway/db';
import { createScenarioRun, JobRunner, registerTasks } from '@hallway/jobs';
import { Report, Step, type Issue, type Persona } from '@hallway/shared';
import { artifactStoreFromEnv } from '@hallway/storage';
import { c, issueLine, outcomeText, stepLine } from '../output';
import { evalModelFor } from './eval';
import { buildConfig, type RunCommandOptions } from './run';

export interface RemoteRunOptions extends Omit<RunCommandOptions, 'persona' | 'url' | 'goal'> {
  url?: string;
  goal?: string;
  /** `default` (all built-in personas) or comma-separated ids/files. Ignored with `scenario`. */
  cast: string;
  /** Run a saved scenario by name instead (HW-501), with template values such as preview_url. */
  scenario?: string;
  vars?: Record<string, string>;
  /** Database URL; defaults to DATABASE_URL or the local PGlite folder. */
  db?: string;
  pollMs?: number;
}

export function resolveCast(cast: string): Persona[] {
  return cast === 'default'
    ? listBuiltinPersonas()
    : cast.split(',').map((id) => loadPersona(id.trim()));
}

/**
 * Starts an orchestrated run and follows it from the database, printing the same step and issue
 * lines as a local run. The job host is the in-process runner (decision 011); with
 * JOB_RUNNER=trigger the deployed Trigger.dev task would be triggered instead (owner-only).
 */
export async function remoteRunCommand(
  opts: RemoteRunOptions,
  write: (s: string) => void = (s) => process.stdout.write(`${s}\n`),
  handle?: DbHandle,
) {
  const out = (s: string) => write(s);
  const h = handle ?? (await openDb(opts.db ? { url: opts.db } : {}));
  await h.migrate();
  const repo = new Repo(h.db);
  let runId: string;
  let config;
  let cast: { id: string }[];
  if (opts.scenario) {
    const created = await createScenarioRun(
      repo,
      opts.scenario,
      opts.vars ?? {},
      // CLI runs on this machine may target localhost (HW-602).
      { ...(opts.runId ? { runId: opts.runId } : {}), allowLocal: true },
    );
    runId = created.runId;
    config = created.config;
    cast = (await repo.getRun(runId))!.personas.map((p) => ({ id: p.personaKey }));
  } else {
    const personas = resolveCast(opts.cast);
    cast = personas;
    if (!opts.url || !opts.goal)
      throw new Error('--url and --goal are required without --scenario.');
    config = buildConfig({ ...opts, url: opts.url, goal: opts.goal, persona: personas[0]!.id });
    runId = opts.runId ?? newRunId();
    await repo.createRun({ id: runId, config, personas });
  }
  const { modelFor, offline, label } = evalModelFor();
  out(`${c.bold('Hallway')} · ${cast.length} personas → ${config.url} · run ${runId}`);
  out(
    c.dim(
      `  goal: ${config.goal} · ${label} · jobs: ${process.env.JOB_RUNNER === 'trigger' ? 'Trigger.dev' : 'in-process'}`,
    ),
  );
  if (offline)
    out(
      c.magenta('  Offline mode: set HALLWAY_LIVE=1 and ANTHROPIC_API_KEY to run real personas.'),
    );
  out('');

  let done: Promise<unknown>;
  if (process.env.JOB_RUNNER === 'trigger') {
    const { tasks } = await import('@trigger.dev/sdk');
    done = tasks.trigger('run.orchestrate', { runId });
  } else {
    const runner = registerTasks(new JobRunner(), {
      repo,
      store: artifactStoreFromEnv(),
      rootDir: opts.out ?? DEFAULT_RUNS_DIR,
      modelFor,
    });
    done = runner.trigger('run.orchestrate', { runId });
  }
  let finished = false;
  void done.then(
    () => (finished = true),
    () => (finished = true),
  );

  const seenSteps = new Map<string, number>();
  const seenIssues = new Set<string>();
  const pad = Math.max(...cast.map((p) => p.id.length));
  const follow = async () => {
    const r = await repo.getRun(runId);
    if (!r) return undefined;
    for (const p of r.personas) {
      const steps = await repo.stepsFor(p.id);
      for (const s of steps.slice(seenSteps.get(p.id) ?? 0)) {
        const step = Step.parse({
          idx: s.idx,
          tool: s.tool,
          input: s.input,
          resultSummary: s.resultSummary,
          isError: s.isError,
          at: s.at.toISOString(),
          ...(s.thought ? { thought: s.thought } : {}),
        });
        const lines = stepLine(step)
          .split('\n')
          .filter((l) => l !== '');
        const last = lines.pop()!;
        for (const l of lines) out(`${' '.repeat(pad)} ${l}`);
        out(`${c.cyan(p.personaKey.padEnd(pad))} ${last}`);
      }
      seenSteps.set(p.id, steps.length);
    }
    for (const i of await repo.runIssues(runId)) {
      if (seenIssues.has(i.id)) continue;
      seenIssues.add(i.id);
      out(`${c.cyan(i.personaId.padEnd(pad))} ${issueLine(i as Issue).trimStart()}`);
    }
    return r;
  };
  let r = await follow();
  while (!finished || !['succeeded', 'failed', 'cancelled'].includes(r?.run.status ?? '')) {
    await new Promise((res) => setTimeout(res, opts.pollMs ?? 500));
    r = await follow();
    if (finished && r && !['succeeded', 'failed', 'cancelled'].includes(r.run.status)) break;
  }
  r = await follow();
  out('');
  out(c.bold(`Run ${runId}: ${r?.run.status}`));
  for (const p of r?.personas ?? [])
    out(`  ${p.personaKey.padEnd(pad)} ${p.outcome ? outcomeText(p.outcome) : p.status}`);
  const report = r?.run.report ? Report.parse(r.run.report) : undefined;
  if (report) {
    out('');
    out(c.bold('Report'));
    out(`  ${report.summary}`);
    for (const m of report.issues.slice(0, 10))
      out(
        `  ${m.id} [${m.severity}] ${m.title} · ${m.personas.length} persona(s), ${m.evidence.length} report(s)`,
      );
  }
  out(`  Cost      $${(r?.run.costUsd ?? 0).toFixed(4)}${offline ? c.dim(' (simulated)') : ''}`);
  if (!handle) await h.close();
  return { runId, status: r?.run.status, report };
}
