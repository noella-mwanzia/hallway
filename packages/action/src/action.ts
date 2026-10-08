import { readFileSync } from 'node:fs';
import { appendFileSync } from 'node:fs';
import { scenarioCommand, type ApiComparison, type ApiRun } from '@hallway/cli/api';

export const MARKER = (scenario: string) => `<!-- hallway:scenario=${scenario} -->`;

export interface ActionEnv {
  [k: string]: string | undefined;
}

const input = (env: ActionEnv, name: string) =>
  env[`INPUT_${name.replace(/ /g, '_').toUpperCase()}`]?.trim() || undefined;

/** The preview URL: the input, or the Vercel/GitHub deployment that triggered this run. */
export function previewUrlFrom(env: ActionEnv, event: Record<string, unknown>): string | undefined {
  const explicit = input(env, 'preview-url');
  if (explicit) return explicit;
  const ds = event.deployment_status as
    | { state?: string; target_url?: string; environment_url?: string }
    | undefined;
  if (ds && ds.state === 'success') return ds.environment_url || ds.target_url;
  return undefined;
}

/** The PR number from a pull_request event, or the PR whose head matches a deployment's sha. */
export async function prNumberFrom(
  event: Record<string, unknown>,
  gh: GitHub,
): Promise<number | undefined> {
  const pr = (event.pull_request as { number?: number } | undefined)?.number;
  if (pr) return pr;
  const sha = (event.deployment as { sha?: string } | undefined)?.sha;
  if (!sha) return undefined;
  const prs = (await gh.request('GET', `/commits/${sha}/pulls`)) as {
    number: number;
    state: string;
  }[];
  return prs.find((p) => p.state === 'open')?.number;
}

export class GitHub {
  constructor(
    private readonly apiUrl: string,
    private readonly repo: string,
    private readonly token: string,
  ) {}
  async request(method: string, path: string, body?: unknown): Promise<unknown> {
    const res = await fetch(`${this.apiUrl}/repos/${this.repo}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!res.ok) throw new Error(`GitHub ${method} ${path}: HTTP ${res.status}`);
    return res.status === 204 ? undefined : res.json();
  }
}

/** The PR comment: only new issues, with screenshots and links. */
export function commentBody(
  scenario: string,
  run: ApiRun,
  cmp: ApiComparison,
  failOn: string,
): string {
  const fresh = cmp.entries.filter((e) => e.status === 'new');
  const lines = [
    MARKER(scenario),
    `### Hallway · \`${scenario}\``,
    '',
    run.status !== 'succeeded'
      ? `The run ended **${run.status}**. [Open it](${run.links.run}).`
      : fresh.length === 0
        ? `No new usability issues${cmp.baselineRunId ? ' compared with the baseline' : ''}. ${cmp.counts.still_present} still present, ${cmp.counts.fixed} fixed.`
        : `**${fresh.length} new issue${fresh.length === 1 ? '' : 's'}**${cmp.baselineRunId ? ' compared with the baseline' : ' (no baseline yet, so everything counts as new)'} · ${cmp.counts.still_present} still present · ${cmp.counts.fixed} fixed`,
    '',
  ];
  for (const e of fresh) {
    lines.push(
      `<details><summary><b>${e.severity}</b> · ${e.title} <code>${e.route}</code></summary>`,
      '',
      e.detail,
      '',
    );
    if (e.screenshotUrl)
      lines.push(`<img src="${e.screenshotUrl}" width="480" alt="Screenshot">`, '');
    if (e.replayUrl) lines.push(`[Replay the moment](${e.replayUrl})`, '');
    lines.push('</details>', '');
  }
  lines.push(
    `[Full report](${run.links.report}) · personas: ${run.personas.map((p) => `${p.id} (${p.outcome?.status ?? p.status})`).join(', ')}${failOn !== 'none' ? ` · fails on new **${failOn}** or worse` : ''}`,
  );
  return lines.join('\n');
}

/** Posts one comment per scenario on the PR, or updates the one it posted before. */
export async function upsertComment(
  gh: GitHub,
  pr: number,
  scenario: string,
  body: string,
): Promise<'created' | 'updated'> {
  const comments = (await gh.request('GET', `/issues/${pr}/comments?per_page=100`)) as {
    id: number;
    body: string;
  }[];
  const mine = comments.find((c) => c.body.includes(MARKER(scenario)));
  if (mine) {
    await gh.request('PATCH', `/issues/comments/${mine.id}`, { body });
    return 'updated';
  }
  await gh.request('POST', `/issues/${pr}/comments`, { body });
  return 'created';
}

export interface ActionResult {
  runId: string;
  newIssues: number;
  comment: 'created' | 'updated' | 'skipped';
  failed: boolean;
}

/** Everything the action does, driven by the GitHub Actions environment. */
export async function runAction(
  env: ActionEnv,
  log: (s: string) => void = console.log,
): Promise<ActionResult> {
  const scenario = input(env, 'scenario');
  const apiUrl = input(env, 'api-url');
  const apiKey = input(env, 'api-key');
  const failOn = input(env, 'fail-on') ?? 'none';
  if (!scenario || !apiUrl || !apiKey)
    throw new Error('Inputs scenario, api-url and api-key are required.');
  const event = env.GITHUB_EVENT_PATH
    ? (JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')) as Record<string, unknown>)
    : {};
  const preview = previewUrlFrom(env, event);
  if (!preview)
    throw new Error(
      'No preview URL: set the preview-url input, or run on a successful deployment_status event (Vercel).',
    );
  const { run, comparison, failed } = await scenarioCommand(
    { scenario, vars: { preview_url: preview.replace(/\/$/, '') }, apiUrl, apiKey, failOn },
    log,
  );
  let comment: ActionResult['comment'] = 'skipped';
  const token = input(env, 'github-token');
  if (token && env.GITHUB_REPOSITORY) {
    const gh = new GitHub(
      env.GITHUB_API_URL ?? 'https://api.github.com',
      env.GITHUB_REPOSITORY,
      token,
    );
    const pr = await prNumberFrom(event, gh);
    if (pr)
      comment = await upsertComment(
        gh,
        pr,
        scenario,
        commentBody(scenario, run, comparison, failOn),
      );
    else log('Not a pull request (and no open PR for this deployment): skipping the comment.');
  }
  const newIssues = comparison.entries.filter((e) => e.status === 'new').length;
  if (env.GITHUB_OUTPUT)
    appendFileSync(env.GITHUB_OUTPUT, `run-id=${run.id}\nnew-issues=${newIssues}\n`);
  return { runId: run.id, newIssues, comment, failed };
}
