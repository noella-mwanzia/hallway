/** Client for Hallway's public REST API (HW-503). The CLI and the GitHub Action use only this. */
export interface ApiRun {
  id: string;
  status: string;
  scenario: string | null;
  url: string;
  goal: string;
  costUsd: number;
  personas: {
    id: string;
    name: string;
    status: string;
    outcome: { status: string; reason: string } | null;
    steps: number;
    issues: number;
  }[];
  report: { summary: string; issues: number } | null;
  links: { status: string; comparison: string; report: string; run: string };
}

export interface ApiComparison {
  runId: string;
  scenario: string | null;
  baselineRunId: string | null;
  counts: { new: number; still_present: number; fixed: number; dismissed: number };
  entries: {
    status: string;
    title: string;
    detail: string;
    severity: string;
    category: string;
    route: string;
    replayUrl?: string;
    screenshotUrl?: string;
    dismissal?: string;
  }[];
  links: ApiRun['links'];
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export class HallwayApi {
  constructor(
    private readonly baseUrl: string,
    private readonly key: string,
  ) {}

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, '')}/api/v1${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.key}`,
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new ApiError(res.status, data.error ?? `HTTP ${res.status}`);
    return data as T;
  }

  startScenario(name: string, vars: Record<string, string> = {}) {
    return this.call<{ runId: string; links: ApiRun['links'] }>(
      'POST',
      `/scenarios/${encodeURIComponent(name)}/runs`,
      { vars },
    );
  }
  getRun(id: string) {
    return this.call<ApiRun>('GET', `/runs/${encodeURIComponent(id)}`);
  }
  getComparison(id: string) {
    return this.call<ApiComparison>('GET', `/runs/${encodeURIComponent(id)}/comparison`);
  }
}

const SEVERITIES = ['nit', 'minor', 'major', 'blocker'];
/** True when any `new` issue is at or above the threshold (`none` never fails). */
export function failsThreshold(cmp: ApiComparison, failOn: string): boolean {
  if (failOn === 'none') return false;
  const min = SEVERITIES.indexOf(failOn);
  if (min < 0) throw new Error(`--fail-on must be one of none, ${SEVERITIES.join(', ')}.`);
  return cmp.entries.some((e) => e.status === 'new' && SEVERITIES.indexOf(e.severity) >= min);
}
