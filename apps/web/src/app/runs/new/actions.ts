'use server';

import { redirect } from 'next/navigation';
import { listBuiltinPersonas, newRunId } from '@hallway/agent';
import { defaultAllowlist, RunConfig } from '@hallway/shared';
import { assertTargetsAllowed, assertWithinMonthlyCap, CapError, DomainError } from '@hallway/jobs';
import { hallway } from '@/lib/hallway';
import { requireSession } from '@/lib/session';

export interface StartRunState {
  error?: string;
}

/** Creates the run and starts run.orchestrate: the same path as `hallway run --remote`. */
export async function startRun(_prev: StartRunState, form: FormData): Promise<StartRunState> {
  const url = String(form.get('url') ?? '').trim();
  const goal = String(form.get('goal') ?? '').trim();
  const ids = form.getAll('persona').map(String);
  const extra = String(form.get('allowlist') ?? '')
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const { repo, runner } = await hallway();
  const { workspace } = await requireSession();
  const cast = [...listBuiltinPersonas(), ...(await repo.listCustomPersonas(workspace.id))].filter(
    (p) => ids.includes(p.id),
  );
  if (cast.length === 0) return { error: 'Pick at least one persona.' };
  let base: string[];
  try {
    base = defaultAllowlist(url);
  } catch {
    return { error: 'Enter a full URL, like https://app.example.com/.' };
  }
  const parsed = RunConfig.safeParse({
    url,
    goal,
    allowlist: [...new Set([...base, ...extra])],
    limits: {
      maxSteps: Number(form.get('maxSteps') ?? 40),
      maxWallClockMs: Math.round(Number(form.get('maxMinutes') ?? 10) * 60_000),
      taskBudgetTokens: 400_000,
      maxCostUsd: Number(form.get('maxCost') ?? 2),
    },
  });
  if (!parsed.success)
    return {
      error: parsed.error.issues
        .map((i) => `${i.path.join('.') || 'form'}: ${i.message}`)
        .join('; '),
    };
  const runId = newRunId();
  try {
    await assertWithinMonthlyCap(repo, workspace.id);
    await assertTargetsAllowed(repo, workspace.id, parsed.data, {
      allowLocal: process.env.HALLWAY_ALLOW_LOCAL_TARGETS === '1',
    });
  } catch (e) {
    if (e instanceof DomainError || e instanceof CapError) return { error: e.message };
    throw e;
  }
  await repo.createRun({
    workspaceId: workspace.id,
    id: runId,
    config: parsed.data,
    personas: cast,
  });
  // Runs in the background on the server's job runner; the run page follows it.
  void runner.trigger('run.orchestrate', { runId }).catch(() => undefined);
  redirect(`/runs/${runId}`);
}
