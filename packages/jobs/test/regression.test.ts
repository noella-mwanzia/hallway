import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FakeModel, latestSnapshot, refFor, reply, type ScriptFn } from '@hallway/agent';
import { openDb, Repo, type DbHandle } from '@hallway/db';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startDemoBuggy, type DemoBuggy } from '../../agent/test/support/demo-buggy';
import { compareRun, createScenarioRun, JobRunner, registerTasks } from '../src';

/** Reports what it actually sees on demo-buggy, worded one of two ways (like two real runs would). */
const WORDING = {
  signup: [
    [
      'Sign up button does nothing',
      'Filled in the form and clicked Sign up once. Nothing happened.',
    ],
    [
      'Clicking Sign up has no effect',
      'I clicked the Sign up button once and nothing happened, no message.',
    ],
  ],
  unnamed: [
    [
      'Delete buttons have no accessible name',
      'Each task row has a trash icon button announced only as button, with no name.',
    ],
    [
      'Unlabelled icon buttons in the task list',
      'The icon button on each task row has no name; announced only as button.',
    ],
  ],
  save: [
    [
      'Save button discards my changes',
      'Changed my display name and pressed Save; the field went back to the old name.',
    ],
    [
      'Settings changes are lost after pressing Save',
      'After pressing Save the display name field went back to the old name.',
    ],
  ],
} as const;

function detective(variant: 0 | 1): ScriptFn {
  const say = (k: keyof typeof WORDING, sev: string, cat: string) => ({
    name: 'report_issue',
    input: {
      severity: sev,
      category: cat,
      title: WORDING[k][variant][0],
      detail: WORDING[k][variant][1],
      ref: null,
    },
  });
  return (ctx) => {
    const snap = latestSnapshot(ctx.request.messages);
    const path = new URL(/^URL: (.*)$/m.exec(snap)?.[1] ?? 'http://x/').pathname;
    const t = ctx.turn;
    if (t === 0)
      return reply(ctx, 'Sign up.', [
        { name: 'navigate', input: { url: '/signup' } },
        { name: 'snapshot', input: {} },
      ]);
    if (t === 1)
      return reply(ctx, 'Fill it in.', [
        {
          name: 'type',
          input: { ref: refFor(snap, 'textbox', 'Your name'), text: 'Dee Tective', submit: false },
        },
        {
          name: 'type',
          input: {
            ref: refFor(snap, 'textbox', 'Email'),
            text: `det-${Date.now()}-${Math.random()}@tasklet.test`,
            submit: false,
          },
        },
        {
          name: 'type',
          input: { ref: refFor(snap, 'textbox', /^Password/), text: 'detect1234', submit: false },
        },
        { name: 'click', input: { ref: refFor(snap, 'button', 'Sign up'), text: null } },
        { name: 'snapshot', input: {} },
      ]);
    if (t === 2)
      return reply(ctx, 'Next, log in as the demo user.', [
        ...(path === '/signup' ? [say('signup', 'blocker', 'functional')] : []),
        { name: 'navigate', input: { url: '/login' } },
        { name: 'snapshot', input: {} },
      ]);
    if (t === 3)
      return reply(ctx, 'Log in.', [
        {
          name: 'type',
          input: {
            ref: refFor(snap, 'textbox', 'Email'),
            text: 'demo@tasklet.test',
            submit: false,
          },
        },
        {
          name: 'type',
          input: { ref: refFor(snap, 'textbox', 'Password'), text: 'tasklet-demo-1', submit: true },
        },
        { name: 'navigate', input: { url: '/dashboard' } },
        { name: 'snapshot', input: {} },
      ]);
    if (t === 4)
      return reply(ctx, 'Check the task list, then settings.', [
        ...(/- button \[ref=e\d+\]/.test(snap) ? [say('unnamed', 'major', 'accessibility')] : []),
        { name: 'navigate', input: { url: '/settings' } },
        { name: 'snapshot', input: {} },
      ]);
    if (t === 5)
      return reply(ctx, 'Rename and save.', [
        {
          name: 'type',
          input: {
            ref: refFor(snap, 'textbox', 'Display name'),
            text: 'Renamed Person',
            submit: false,
          },
        },
        { name: 'click', input: { ref: refFor(snap, 'button', 'Save'), text: null } },
        { name: 'snapshot', input: {} },
      ]);
    return reply(ctx, 'Done.', [
      ...(/textbox "Display name"[^\n]*value="Dana Demo"/.test(snap)
        ? [say('save', 'major', 'copy')]
        : []),
      { name: 'finish', input: { outcome: 'gave_up', reason: 'Checked what I came to check.' } },
    ]);
  };
}

let app: DemoBuggy;
let h: DbHandle;
let repo: Repo;
beforeAll(async () => {
  app = await startDemoBuggy();
}, 60_000);
afterAll(() => app?.stop());
beforeEach(async () => {
  h = await openDb({ url: 'memory://' });
  await h.migrate();
  repo = new Repo(h.db);
});
afterEach(() => h.close());

async function run(variant: 0 | 1, bugs: string): Promise<string> {
  const runner = registerTasks(new JobRunner(), {
    repo,
    rootDir: await mkdtemp(join(tmpdir(), 'hallway-reg-')),
    modelFor: () => new FakeModel(detective(variant)),
  });
  const { runId } = await createScenarioRun(
    repo,
    'tasklet',
    { preview_url: app.url, bugs },
    { allowLocal: true },
  );
  await runner.trigger('run.orchestrate', { runId });
  return runId;
}

describe('regression diff on demo-buggy (HW-502)', () => {
  beforeEach(async () => {
    await repo.saveScenario({
      name: 'tasklet',
      url: '{{preview_url}}/?bugs={{bugs}}',
      goal: 'Sign up, then check tasks and settings',
      personas: ['careful-first-timer'],
    });
  });

  it('two buggy runs back to back, worded differently: at most one issue falsely new', async () => {
    const a = await run(0, 'on');
    await repo.setScenarioBaseline('tasklet', a);
    const b = await run(1, 'on');
    const cmp = await compareRun(repo, b);
    expect(cmp.baselineRunId).toBe(a);
    expect(cmp.counts.still_present + cmp.counts.new).toBe(3);
    expect(cmp.counts.new).toBeLessThanOrEqual(1);
    expect(cmp.counts.fixed).toBe(cmp.counts.new); // anything falsely new also shows up as falsely fixed
    if (process.env.SHOW_DIFF)
      console.log(
        cmp.entries.map(
          (e) => `${e.status} ${e.how ?? ''} ${e.current?.title ?? e.baseline?.title}`,
        ),
      );
  }, 240_000);

  it('turning one bug off shows exactly that bug as fixed', async () => {
    const a = await run(0, 'on');
    await repo.setScenarioBaseline('tasklet', a);
    const c = await run(0, '-double-click-signup');
    const cmp = await compareRun(repo, c);
    expect(cmp.counts).toEqual({ new: 0, still_present: 2, fixed: 1, dismissed: 0 });
    expect(cmp.entries.find((e) => e.status === 'fixed')?.baseline?.title).toBe(
      'Sign up button does nothing',
    );
  }, 240_000);

  it('a dismissed issue stays dismissed in later runs', async () => {
    const a = await run(0, 'on');
    await repo.addDismissal({
      scenarioName: 'tasklet',
      title: 'Delete buttons have no accessible name',
      category: 'accessibility',
      route: '/dashboard',
      reason: 'wont_fix',
    });
    const cmp = await compareRun(repo, a); // no baseline: everything new, except the dismissed one
    expect(cmp.counts).toEqual({ new: 2, still_present: 0, fixed: 0, dismissed: 1 });
    expect(cmp.entries.find((e) => e.status === 'dismissed')).toMatchObject({
      dismissal: 'wont_fix',
    });
  }, 240_000);
});
