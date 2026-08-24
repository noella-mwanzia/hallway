import { readFileSync } from 'node:fs';
import {
  createModelClient,
  DEFAULT_RUNS_DIR,
  explorerScript,
  FakeModel,
  loadPersona,
  runPersonaToDir,
  type ModelClient,
} from '@hallway/agent';
import { defaultAllowlist, RunConfig, type Persona } from '@hallway/shared';
import { c, issueLine, stepLine, summary } from '../output';

export interface RunCommandOptions {
  url: string;
  goal: string;
  persona: string;
  allow?: string[];
  maxSteps?: number;
  maxMinutes?: number;
  maxCost?: number;
  headed?: boolean;
  out?: string;
  runId?: string;
  /** Offline only: a hand-written FakeModel fixture to play instead of the explorer. */
  script?: string;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
  /** Print per-turn token usage, cache reads and cost. */
  verbose?: boolean;
}

export function chooseModel(
  opts: RunCommandOptions,
  persona: Persona,
  env: NodeJS.ProcessEnv = process.env,
): { model: ModelClient; offline: boolean; label: string } {
  if (env.HALLWAY_LIVE === '1') {
    // Throws LiveModelRefusedError (pointing at docs/owner-inbox.md) without a key.
    return { model: createModelClient({ env }), offline: false, label: 'LIVE · claude-opus-5-5' };
  }
  if (opts.script) {
    return {
      model: FakeModel.fromFixture(JSON.parse(readFileSync(opts.script, 'utf8'))),
      offline: true,
      label: `OFFLINE · FakeModel fixture ${opts.script}`,
    };
  }
  const keyboardOnly = persona.constraints.inputMode === 'keyboard_only';
  return {
    model: new FakeModel(explorerScript({ keyboardOnly })),
    offline: true,
    label: 'OFFLINE · explorer (FakeModel, no model calls)',
  };
}

export function buildConfig(opts: RunCommandOptions): RunConfig {
  const allowlist = [...new Set([...defaultAllowlist(opts.url), ...(opts.allow ?? [])])];
  return RunConfig.parse({
    url: opts.url,
    goal: opts.goal,
    allowlist,
    limits: {
      ...(opts.maxSteps !== undefined ? { maxSteps: opts.maxSteps } : {}),
      ...(opts.maxMinutes !== undefined
        ? { maxWallClockMs: Math.round(opts.maxMinutes * 60_000) }
        : {}),
      ...(opts.maxCost !== undefined ? { maxCostUsd: opts.maxCost } : {}),
    },
  });
}

export async function runCommand(
  opts: RunCommandOptions,
  write: (s: string) => void = (s) => process.stdout.write(s),
) {
  const persona = loadPersona(opts.persona);
  const config = buildConfig(opts);
  const { model, offline, label } = chooseModel(opts, persona);
  const out = (s: string) => write(`${s}\n`);

  out(`${c.bold('Hallway')} · ${persona.name} → ${config.url}`);
  out(c.dim(`  goal: ${config.goal}`));
  out(
    c.dim(
      `  allowlist: ${config.allowlist.join(', ')} · max ${config.limits.maxSteps} steps · ${label}`,
    ),
  );
  if (offline)
    out(
      c.magenta('  Offline mode: set HALLWAY_LIVE=1 and ANTHROPIC_API_KEY to run a real persona.'),
    );
  out('');

  const t = Date.now();
  const { result, dir } = await runPersonaToDir({
    config,
    persona,
    model,
    ...(opts.effort ? { effort: opts.effort } : {}),
    ...(opts.headed ? { headed: true } : {}),
    rootDir: opts.out ?? DEFAULT_RUNS_DIR,
    ...(opts.runId ? { runId: opts.runId } : {}),
    observer: {
      onStep: (s) => out(stepLine(s)),
      onIssue: (i) => out(issueLine(i)),
      ...(opts.verbose ? { onLog: (l: string) => out(c.dim(`    · ${l}`)) } : {}),
    },
  });
  out(
    summary({
      outcome: result.outcome,
      issues: result.issues,
      steps: result.steps.length,
      costUsd: result.usage.costUsd,
      durationMs: Date.now() - t,
      dir,
      offline,
    }),
  );
  return { result, dir };
}
