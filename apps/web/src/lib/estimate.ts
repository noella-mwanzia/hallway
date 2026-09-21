/**
 * Rough cost range for a run, shown before starting it. Assumes Opus 5.5 with prompt caching:
 * about one model turn per 1.5 steps, $0.015–$0.05 per turn (cached prefix, short outputs).
 * Real numbers come from the eval (HW-202); this is a planning figure.
 */
export function estimateRunCost(
  personas: number,
  maxSteps: number,
  maxCostPerPersona: number,
): { low: number; high: number } {
  const turns = Math.ceil(maxSteps / 1.5);
  const low = personas * Math.min(maxCostPerPersona, Math.ceil(turns * 0.5) * 0.015);
  const high = personas * Math.min(maxCostPerPersona, turns * 0.05);
  return { low: Math.round(low * 100) / 100, high: Math.round(high * 100) / 100 };
}

export function hostOf(url: string): string | undefined {
  try {
    const u = new URL(url);
    return u.port ? `${u.hostname}:${u.port}` : u.hostname;
  } catch {
    return undefined;
  }
}
