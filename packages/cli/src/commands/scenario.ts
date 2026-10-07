import { failsThreshold, HallwayApi, type ApiComparison, type ApiRun } from '../api-client';
import { c } from '../output';

export interface ScenarioCommandOptions {
  scenario: string;
  vars: Record<string, string>;
  apiUrl: string;
  apiKey: string;
  failOn?: string;
  pollMs?: number;
  timeoutMs?: number;
}

/** Runs a saved scenario through the public API, follows it, prints the comparison with the baseline. */
export async function scenarioCommand(
  opts: ScenarioCommandOptions,
  write: (s: string) => void = (s) => process.stdout.write(`${s}\n`),
): Promise<{ run: ApiRun; comparison: ApiComparison; failed: boolean }> {
  const api = new HallwayApi(opts.apiUrl, opts.apiKey);
  const { runId, links } = await api.startScenario(opts.scenario, opts.vars);
  write(`${c.bold('Hallway')} · scenario ${opts.scenario} · run ${runId}`);
  write(c.dim(`  ${links.run}`));
  const seen = new Map<string, string>();
  const deadline = Date.now() + (opts.timeoutMs ?? 30 * 60_000);
  let run: ApiRun;
  for (;;) {
    run = await api.getRun(runId);
    for (const p of run.personas) {
      const line = `${p.status}${p.outcome ? ` (${p.outcome.status})` : ''} · ${p.steps} steps · ${p.issues} issues`;
      if (seen.get(p.id) !== line) write(`  ${p.id.padEnd(22)} ${line}`);
      seen.set(p.id, line);
    }
    if (['succeeded', 'failed', 'cancelled'].includes(run.status)) break;
    if (Date.now() > deadline) throw new Error(`Run ${runId} did not finish in time.`);
    await new Promise((r) => setTimeout(r, opts.pollMs ?? 2000));
  }
  write(`Run ${runId}: ${run.status}`);
  if (run.status !== 'succeeded')
    return {
      run,
      comparison: {
        runId,
        scenario: opts.scenario,
        baselineRunId: null,
        counts: { new: 0, still_present: 0, fixed: 0, dismissed: 0 },
        entries: [],
        links,
      },
      failed: true,
    };
  const comparison = await api.getComparison(runId);
  write(
    comparison.baselineRunId
      ? `Compared with ${comparison.baselineRunId}: ${comparison.counts.new} new, ${comparison.counts.still_present} still present, ${comparison.counts.fixed} fixed, ${comparison.counts.dismissed} dismissed`
      : 'No baseline yet: every issue counts as new.',
  );
  for (const e of comparison.entries.filter((x) => x.status === 'new'))
    write(`  ${c.red('NEW')} [${e.severity}] ${e.title} (${e.route})`);
  const failed = opts.failOn ? failsThreshold(comparison, opts.failOn) : false;
  if (failed) write(c.red(`New issues at or above "${opts.failOn}".`));
  return { run, comparison, failed };
}
