'use server';

import { redirect } from 'next/navigation';
import { createScenarioRun } from '@hallway/jobs';
import { Scenario } from '@hallway/shared';
import { hallway } from '@/lib/hallway';
import { requireSession } from '@/lib/session';

export interface ScenarioState {
  error?: string;
}

export async function saveScenario(_prev: ScenarioState, form: FormData): Promise<ScenarioState> {
  const r = Scenario.safeParse({
    name: String(form.get('name') ?? '').trim(),
    url: String(form.get('url') ?? '').trim(),
    goal: String(form.get('goal') ?? '').trim(),
    personas: form.getAll('persona').map(String),
    allowlist: String(form.get('allowlist') ?? '')
      .split(/[\s,]+/)
      .filter(Boolean),
    limits: { maxSteps: Number(form.get('maxSteps') ?? 40) },
  });
  if (!r.success)
    return {
      error: r.error.issues
        .map((i) => `${i.path.join('.') || 'scenario'}: ${i.message}`)
        .join('; '),
    };
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  await repo.saveScenario(r.data, workspace.id);
  redirect('/scenarios');
}

/** One click: create a run from the scenario and start it. */
export async function runScenario(form: FormData): Promise<void> {
  const { repo, runner } = await hallway();
  const { workspace } = await requireSession();
  const vars: Record<string, string> = {};
  const preview = String(form.get('preview_url') ?? '').trim();
  if (preview) vars.preview_url = preview.replace(/\/$/, '');
  const { runId } = await createScenarioRun(repo, String(form.get('name')), vars, {
    workspaceId: workspace.id,
    allowLocal: process.env.HALLWAY_ALLOW_LOCAL_TARGETS === '1',
  });
  void runner.trigger('run.orchestrate', { runId }).catch(() => undefined);
  redirect(`/runs/${runId}`);
}
