'use server';

import { revalidatePath } from 'next/cache';
import { hallway } from '@/lib/hallway';
import { requireSession } from '@/lib/session';

export async function useAsBaseline(form: FormData): Promise<void> {
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  const runId = String(form.get('runId'));
  const run = await repo.getRunIn(workspace.id, runId);
  if (run?.run.scenarioName)
    await repo.setScenarioBaseline(run.run.scenarioName, runId, workspace.id);
  revalidatePath(`/runs/${runId}`);
}

export async function dismissIssue(form: FormData): Promise<void> {
  const { repo } = await hallway();
  const { workspace } = await requireSession();
  const reason = String(form.get('reason')) === 'false_positive' ? 'false_positive' : 'wont_fix';
  await repo.addDismissal({
    workspaceId: workspace.id,
    scenarioName: String(form.get('scenario')),
    title: String(form.get('title')),
    category: String(form.get('category')),
    route: String(form.get('route')),
    reason,
  });
  revalidatePath(`/runs/${String(form.get('runId'))}`);
}
