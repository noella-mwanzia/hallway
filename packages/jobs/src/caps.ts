import { monthStart, type Repo } from '@hallway/db';

/** Spending caps (HW-603): a monthly cap per workspace and a cap per run, enforced in the jobs. */
export class CapError extends Error {}

const usd = (n: number) => `$${n.toFixed(2)}`;

/** Refuses to start new work once this month's spend has reached the workspace's cap. */
export async function assertWithinMonthlyCap(
  repo: Repo,
  workspaceId: string,
  now = new Date(),
): Promise<{ remaining: number; runCap: number }> {
  const caps = await repo.getWorkspaceCaps(workspaceId);
  const spent = await repo.spendSince(workspaceId, monthStart(now));
  if (spent >= caps.monthlyCapUsd) {
    const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    throw new CapError(
      `This workspace has reached its monthly spending cap: ${usd(spent)} of ${usd(caps.monthlyCapUsd)} spent this month. New runs are paused until ${next.toISOString().slice(0, 10)}, or an owner can raise the cap under Settings → Usage.`,
    );
  }
  return { remaining: caps.monthlyCapUsd - spent, runCap: caps.runCapUsd };
}

/**
 * Each persona's dollar cap for a run: its own limit, but never more than its share of the run
 * cap or of what's left of the month. Personas run in parallel, so shares keep the total in bounds.
 */
export function personaCap(
  own: number,
  castSize: number,
  runCap: number,
  monthRemaining: number,
): number {
  const share = Math.min(runCap, monthRemaining) / Math.max(1, castSize);
  return Math.max(0.01, Math.min(own, share));
}
