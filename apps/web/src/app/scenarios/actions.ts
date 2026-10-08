'use server';

import { redirect } from 'next/navigation';
import { createScenarioRun } from '@hallway/jobs';
import { Scenario } from '@hallway/shared';
import { hallway } from '@/lib/hallway';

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
  await repo.saveScenario(r.data);
  redirect('/scenarios');
}

/** One click: create a run from the scenario and start it. */
export async function runScenario(form: FormData): Promise<void> {
  const { repo, runner } = await hallway();
  const vars: Record<string, string> = {};
  const preview = String(form.get('preview_url') ?? '').trim();
  if (preview) vars.preview_url = preview.replace(/\/$/, '');
  const { runId } = await createScenarioRun(repo, String(form.get('name')), vars);
  void runner.trigger('run.orchestrate', { runId }).catch(() => undefined);
  redirect(`/runs/${runId}`);
}
