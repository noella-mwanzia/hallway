import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeModel, reply } from '@hallway/agent';
import { openDb, Repo, type DbHandle } from '@hallway/db';
import { JobRunner, registerTasks, serveApi } from '@hallway/jobs';
import { LocalFsArtifactStore } from '@hallway/storage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import { commentBody, MARKER, previewUrlFrom, runAction } from '../src/action';

/** A local stand-in for the bits of GitHub's REST API the action uses. */
function fakeGitHub() {
  const comments: { id: number; body: string }[] = [];
  const calls: string[] = [];
  const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = chunks.length
      ? (JSON.parse(Buffer.concat(chunks).toString()) as { body: string })
      : undefined;
    calls.push(`${req.method} ${req.url} ${req.headers.authorization}`);
    const u = new URL(req.url!, 'http://x');
    res.setHeader('content-type', 'application/json');
    if (req.method === 'GET' && u.pathname === '/repos/acme/tasklet/issues/7/comments')
      return res.end(JSON.stringify(comments));
    if (req.method === 'POST' && u.pathname === '/repos/acme/tasklet/issues/7/comments') {
      comments.push({ id: comments.length + 1, body: body!.body });
      res.statusCode = 201;
      return res.end('{}');
    }
    const m = /^\/repos\/acme\/tasklet\/issues\/comments\/(\d+)$/.exec(u.pathname);
    if (req.method === 'PATCH' && m) {
      comments.find((c) => c.id === Number(m[1]))!.body = body!.body;
      return res.end('{}');
    }
    if (req.method === 'GET' && u.pathname === '/repos/acme/tasklet/commits/abc123/pulls')
      return res.end(JSON.stringify([{ number: 7, state: 'open' }]));
    res.statusCode = 404;
    res.end('{}');
  });
  return { server, comments, calls };
}

let app: DemoBuggy;
let h: DbHandle;
let api: Awaited<ReturnType<typeof serveApi>>;
let key: string;
let gh: ReturnType<typeof fakeGitHub>;
let ghUrl: string;
beforeAll(async () => {
  app = await startDemoBuggy();
  h = await openDb({ url: 'memory://' });
  await h.migrate();
  const repo = new Repo(h.db);
  await repo.saveScenario({
    name: 'pr-check',
    url: '{{preview_url}}/',
    goal: 'Look at the landing page',
    personas: ['careful-first-timer'],
  });
  const reporter = () =>
    new FakeModel([
      reply({ turn: 0 }, 'Look.', [{ name: 'screenshot', input: {} }]),
      reply({ turn: 1 }, 'Hmm.', [
        {
          name: 'report_issue',
          input: {
            severity: 'major',
            category: 'copy',
            title: 'Landing page says almost nothing',
            detail: 'One sentence about the product; nothing about price or how it works.',
            ref: null,
          },
        },
        { name: 'finish', input: { outcome: 'gave_up', reason: 'Not convinced.' } },
      ]),
    ]);
  const store = new LocalFsArtifactStore(
    await mkdtemp(join(tmpdir(), 'hallway-action-art-')),
    'secret',
    'http://hallway.local',
  );
  const runner = registerTasks(new JobRunner(), {
    repo,
    store,
    rootDir: await mkdtemp(join(tmpdir(), 'hallway-action-')),
    modelFor: reporter,
  });
  api = await serveApi({ repo, runner, store, allowLocalTargets: true });
  key = (await repo.createApiKey('gh')).key;
  gh = fakeGitHub();
  await new Promise<void>((r) => gh.server.listen(0, '127.0.0.1', r));
  ghUrl = `http://127.0.0.1:${(gh.server.address() as AddressInfo).port}`;
}, 60_000);
afterAll(async () => {
  await api?.close();
  await h?.close();
  await new Promise<void>((r) => gh.server.close(() => r()));
  await app?.stop();
});

async function envFor(event: object) {
  const dir = await mkdtemp(join(tmpdir(), 'hallway-gh-'));
  await writeFile(join(dir, 'event.json'), JSON.stringify(event));
  await writeFile(join(dir, 'output'), '');
  return {
    INPUT_SCENARIO: 'pr-check',
    'INPUT_API-URL': api.url,
    'INPUT_API-KEY': key,
    'INPUT_FAIL-ON': 'major',
    'INPUT_GITHUB-TOKEN': 'gh-test-token',
    GITHUB_REPOSITORY: 'acme/tasklet',
    GITHUB_API_URL: ghUrl,
    GITHUB_EVENT_PATH: join(dir, 'event.json'),
    GITHUB_OUTPUT: join(dir, 'output'),
  } as Record<string, string>;
}

describe('GitHub Action (HW-504), against a local GitHub API stand-in', () => {
  it('runs the scenario on the PR preview, posts one comment with only new issues, and updates it next time', async () => {
    const env: Record<string, string> = {
      ...(await envFor({ pull_request: { number: 7 } })),
      'INPUT_PREVIEW-URL': app.url,
    };
    const first = await runAction(env, () => undefined);
    expect(first).toMatchObject({ comment: 'created', newIssues: 1, failed: true });
    expect(gh.comments).toHaveLength(1);
    const body = gh.comments[0]!.body;
    expect(body).toContain(MARKER('pr-check'));
    expect(body).toContain('**1 new issue** (no baseline yet');
    expect(body).toContain('Landing page says almost nothing');
    expect(body).toMatch(/<img src="http:\/\/[^"]+screenshots\/[^"]+" width="480"/);
    expect(body).toContain('[Replay the moment](');
    expect(await readFile(env.GITHUB_OUTPUT!, 'utf8')).toContain(`run-id=${first.runId}`);
    expect(gh.calls.every((c) => c.endsWith('Bearer gh-test-token'))).toBe(true);

    const second = await runAction(env, () => undefined);
    expect(second.comment).toBe('updated');
    expect(gh.comments).toHaveLength(1); // still one comment
    expect(gh.comments[0]!.body).toContain(second.runId);
  }, 240_000);

  it('works with Vercel: preview URL and PR come from the deployment_status event', async () => {
    const env = await envFor({
      deployment_status: { state: 'success', environment_url: app.url },
      deployment: { sha: 'abc123' },
    });
    const r = await runAction(env, () => undefined);
    expect(r.comment).toBe('updated');
    expect(gh.calls.some((c) => c.startsWith('GET /repos/acme/tasklet/commits/abc123/pulls'))).toBe(
      true,
    );
  }, 240_000);
});

describe('pieces', () => {
  it('picks the preview URL', () => {
    expect(previewUrlFrom({ 'INPUT_PREVIEW-URL': 'https://x.app' }, {})).toBe('https://x.app');
    expect(
      previewUrlFrom({}, { deployment_status: { state: 'success', target_url: 'https://t.app' } }),
    ).toBe('https://t.app');
    expect(
      previewUrlFrom({}, { deployment_status: { state: 'pending', target_url: 'https://t.app' } }),
    ).toBeUndefined();
  });
  it('comment lists only new issues', () => {
    const run = { status: 'succeeded', personas: [], links: { report: 'R', run: 'U' } } as never;
    const cmp = {
      baselineRunId: 'b',
      counts: { new: 1, still_present: 1, fixed: 2, dismissed: 0 },
      entries: [
        { status: 'new', severity: 'minor', title: 'Fresh', detail: 'd', route: '/' },
        { status: 'still_present', severity: 'major', title: 'Old', detail: 'd', route: '/' },
      ],
    } as never;
    const body = commentBody('s', run, cmp, 'none');
    expect(body).toContain('Fresh');
    expect(body).not.toContain('Old');
    expect(body).toContain('1 still present · 2 fixed');
  });
});
