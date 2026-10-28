import { listBuiltinPersonas, newRunId } from '@hallway/agent';
import type { Repo } from '@hallway/db';
import { assertWithinMonthlyCap } from './caps';
import { assertTargetsAllowed } from './domains';
import { defaultAllowlist, renderTemplate, RunConfig, type Persona } from '@hallway/shared';

export class ScenarioError extends Error {}

/** Built-in or custom persona by id. */
export async function resolvePersona(
  repo: Repo,
  id: string,
  workspaceId = 'default',
): Promise<Persona> {
  const p =
    listBuiltinPersonas().find((x) => x.id === id) ??
    (await repo.getCustomPersona(id, workspaceId));
  if (!p) throw new ScenarioError(`Unknown persona "${id}".`);
  return p;
}

/**
 * Creates a run from a saved scenario: fills the URL template (e.g. `{{preview_url}}`), resolves
 * the cast, and links the run to the scenario. The caller starts `run.orchestrate`.
 */
export async function createScenarioRun(
  repo: Repo,
  name: string,
  vars: Readonly<Record<string, string>> = {},
  opts: { runId?: string; workspaceId?: string; allowLocal?: boolean } = {},
): Promise<{ runId: string; config: RunConfig }> {
  const ws = opts.workspaceId ?? 'default';
  const row = await repo.getScenario(name, ws);
  if (!row) throw new ScenarioError(`No scenario named "${name}".`);
  const s = row.spec;
  let url: string;
  try {
    url = renderTemplate(s.url, vars);
  } catch (e) {
    throw new ScenarioError(`Scenario "${name}": ${e instanceof Error ? e.message : String(e)}`);
  }
  const cast = await Promise.all(s.personas.map((id) => resolvePersona(repo, id, ws)));
  const parsed = RunConfig.safeParse({
    url,
    goal: s.goal,
    allowlist: [...new Set([...defaultAllowlist(url), ...s.allowlist])],
    limits: s.limits,
  });
  if (!parsed.success)
    throw new ScenarioError(
      `Scenario "${name}": ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`,
    );
  await assertTargetsAllowed(repo, ws, parsed.data, { allowLocal: opts.allowLocal ?? false });
  await assertWithinMonthlyCap(repo, ws);
  const runId = opts.runId ?? newRunId();
  await repo.createRun({
    id: runId,
    config: parsed.data,
    personas: cast,
    scenarioName: name,
    workspaceId: ws,
  });
  return { runId, config: parsed.data };
}
