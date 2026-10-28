import type { Persona, Report } from '@hallway/shared';
import { eq } from 'drizzle-orm';
import { hashPassword } from './accounts';
import type { Repo } from './repo';
import { memberships, users } from './schema';

export const EXAMPLE_RUN_ID = 'run-example-tasklet';
/** Test credential for the seeded `default` workspace (local development and e2e only). */
export const DEMO_ACCOUNT = {
  email: 'demo@hallway.test',
  password: 'hallway-demo-password',
  name: 'Demo Owner',
};

/** The demo owner of the `default` workspace (which migration 0005 creates). Idempotent. */
export async function seedDemoAccount(repo: Repo): Promise<void> {
  const [u] = await repo.db.select().from(users).where(eq(users.email, DEMO_ACCOUNT.email));
  const id =
    u?.id ??
    (
      await repo.db
        .insert(users)
        .values({
          email: DEMO_ACCOUNT.email,
          name: DEMO_ACCOUNT.name,
          passwordHash: hashPassword(DEMO_ACCOUNT.password),
        })
        .returning()
    )[0]!.id;
  await repo.db
    .insert(memberships)
    .values({ userId: id, workspaceId: 'default', role: 'owner' })
    .onConflictDoNothing();
}

const base = (
  id: string,
  name: string,
  summary: string,
  viewport: { width: number; height: number },
  extra: Partial<Persona['constraints']> = {},
): Persona => ({
  id,
  name,
  summary,
  personality: `${summary} (Example persona for the seeded run.)`,
  constraints: {
    viewport,
    isMobile: false,
    network: 'unthrottled',
    locale: 'en-US',
    timezone: 'UTC',
    inputMode: 'mouse',
    ...extra,
  },
  frustration: { maxRetriesPerAction: 2, giveUpAfterStepsWithoutProgress: 8 },
  expectedBugs: [],
});

/** One finished example run on demo-buggy, hand-written (not captured from a model). */
export async function seedExample(repo: Repo, opts: { baseUrl?: string } = {}): Promise<string> {
  await seedDemoAccount(repo);
  const url = opts.baseUrl ?? 'http://localhost:4100/';
  if (await repo.getRun(EXAMPLE_RUN_ID)) return EXAMPLE_RUN_ID;
  const app = await repo.createApp({
    name: 'Tasklet (demo-buggy)',
    baseUrl: url,
    allowlist: ['localhost:4100', '127.0.0.1:4100'],
  });
  const cast = [
    base(
      'impatient-mobile',
      'Impatient mobile user',
      'On a phone, skims, taps fast.',
      { width: 375, height: 812 },
      { isMobile: true, inputMode: 'touch', network: '4g' },
    ),
    base(
      'keyboard-only',
      'Keyboard-only user',
      'Never uses a mouse.',
      { width: 1280, height: 800 },
      { inputMode: 'keyboard_only' },
    ),
    base('careful-first-timer', 'Careful first-timer', 'Reads everything.', {
      width: 1366,
      height: 768,
    }),
  ];
  const { personas } = await repo.createRun({
    id: EXAMPLE_RUN_ID,
    appId: app.id,
    config: {
      url,
      goal: 'Sign up and create your first task',
      allowlist: ['localhost:4100', '127.0.0.1:4100'],
      limits: { maxSteps: 40, maxWallClockMs: 600_000, taskBudgetTokens: 400_000, maxCostUsd: 2 },
      blockPaymentUrls: true,
      credentials: [],
    },
    personas: cast,
  });
  await repo.setRunStatus(EXAMPLE_RUN_ID, 'running');
  const t0 = Date.parse('2026-11-26T10:00:00Z');
  const at = (s: number) => new Date(t0 + s * 1000).toISOString();
  const byKey = Object.fromEntries(personas.map((p) => [p.personaKey, p]));
  const script: Record<
    string,
    {
      tool: 'navigate' | 'snapshot' | 'click' | 'type' | 'press' | 'report_issue' | 'finish';
      input: Record<string, unknown>;
      summary: string;
      thought?: string;
      path: string;
    }[]
  > = {
    'impatient-mobile': [
      { tool: 'navigate', input: { url }, summary: `Went to ${url}.`, path: '/' },
      {
        tool: 'click',
        input: { ref: 'e4', text: null },
        summary: 'Clicked link "Get started, it\'s free".\nNow on /signup.',
        thought: 'Big button, tap it.',
        path: '/signup',
      },
      {
        tool: 'click',
        input: { ref: 'e7', text: null },
        summary: 'Clicked button "Sign up".\nNothing visible changed on the page.',
        thought: 'Filled it in. Sign up.',
        path: '/signup',
      },
      {
        tool: 'report_issue',
        input: {
          severity: 'blocker',
          category: 'functional',
          title: 'Sign up button does nothing',
          detail: 'Tapped Sign up twice, nothing happened.',
          ref: 'e7',
        },
        summary: 'Issue recorded: [blocker] Sign up button does nothing',
        path: '/signup',
      },
      {
        tool: 'finish',
        input: { outcome: 'gave_up', reason: 'Could not sign up.' },
        summary: 'Finished: gave_up. Could not sign up.',
        path: '/signup',
      },
    ],
    'keyboard-only': [
      {
        tool: 'navigate',
        input: { url: `${url}signup` },
        summary: `Went to ${url}signup.`,
        path: '/signup',
      },
      {
        tool: 'press',
        input: { key: 'Enter', ref: 'e6' },
        summary: 'Pressed Enter on textbox "Password".\nNothing visible changed on the page.',
        thought: 'Submit with Enter.',
        path: '/signup',
      },
      {
        tool: 'report_issue',
        input: {
          severity: 'blocker',
          category: 'accessibility',
          title: "Can't submit the sign-up form with the keyboard",
          detail: 'Enter and Space on Sign up do nothing.',
          ref: 'e7',
        },
        summary: "Issue recorded: [blocker] Can't submit the sign-up form with the keyboard",
        path: '/signup',
      },
      {
        tool: 'finish',
        input: { outcome: 'blocked', reason: 'No keyboard way to sign up.' },
        summary: 'Finished: blocked.',
        path: '/signup',
      },
    ],
    'careful-first-timer': [
      {
        tool: 'navigate',
        input: { url: `${url}login` },
        summary: `Went to ${url}login.`,
        path: '/login',
      },
      {
        tool: 'click',
        input: { ref: 'e6', text: null },
        summary: 'Clicked button "Log in".\nNow on /dashboard.',
        thought: 'Log in with the demo account.',
        path: '/dashboard',
      },
      {
        tool: 'report_issue',
        input: {
          severity: 'major',
          category: 'accessibility',
          title: 'Delete buttons have no name',
          detail: 'Each task has an icon button announced only as "button".',
          ref: 'e6',
        },
        summary: 'Issue recorded: [major] Delete buttons have no name',
        path: '/dashboard',
      },
      {
        tool: 'report_issue',
        input: {
          severity: 'major',
          category: 'functional',
          title: 'Sign-up needs a double click',
          detail: 'Earlier, a single click on Sign up did nothing.',
          ref: null,
        },
        summary: 'Issue recorded: [major] Sign-up needs a double click',
        path: '/dashboard',
      },
      {
        tool: 'finish',
        input: { outcome: 'succeeded', reason: 'Created a task.' },
        summary: 'Finished: succeeded.',
        path: '/dashboard',
      },
    ],
  };
  for (const [key, steps] of Object.entries(script)) {
    const persona = byKey[key]!;
    await repo.startPersona(persona.id);
    let issueN = 0;
    for (const [idx, s] of steps.entries()) {
      await repo.insertStep(persona.id, {
        idx,
        tool: s.tool,
        input: s.input,
        resultSummary: s.summary,
        isError: false,
        url: `${url.replace(/\/$/, '')}${s.path}`,
        ...(s.thought ? { thought: s.thought } : {}),
        at: at(idx * 6),
        durationMs: 900,
      });
      if (s.tool === 'report_issue') {
        const i = s.input as {
          severity: 'blocker' | 'major';
          category: 'functional' | 'accessibility';
          title: string;
          detail: string;
        };
        issueN += 1;
        await repo.insertIssue(EXAMPLE_RUN_ID, persona.id, {
          id: `${key}-${issueN}`,
          personaId: key,
          stepIdx: idx,
          severity: i.severity,
          category: i.category,
          title: i.title,
          detail: i.detail,
          url: `${url.replace(/\/$/, '')}${s.path}`,
        });
      }
    }
    const last = steps.at(-1)!.input as {
      outcome: 'succeeded' | 'gave_up' | 'blocked';
      reason: string;
    };
    await repo.finishPersona(persona.id, {
      outcome:
        last.outcome === 'blocked'
          ? { status: 'blocked', blockedBy: 'error', reason: last.reason }
          : { status: last.outcome, reason: last.reason },
      usage: {
        model: 'claude-opus-5-5',
        turns: steps.length,
        inputTokens: 3000,
        outputTokens: 1200,
        cacheReadInputTokens: 20000,
        cacheCreationInputTokens: 4000,
        costUsd: 0.06,
      },
    });
  }
  const report: Report = {
    summary:
      'Two of three personas could not sign up: the Sign up button only reacts to a double click, which also locks out keyboard users. The careful first-timer got through and found unnamed delete buttons on the dashboard.',
    issues: [
      {
        id: 'm1',
        severity: 'blocker',
        category: 'functional',
        title: 'Sign up button needs a double click',
        detail: 'A single click or Enter does nothing; keyboard users cannot sign up at all.',
        personas: ['impatient-mobile', 'keyboard-only', 'careful-first-timer'],
        evidence: [
          { personaId: 'impatient-mobile', issueId: 'impatient-mobile-1', stepIdx: 3 },
          { personaId: 'keyboard-only', issueId: 'keyboard-only-1', stepIdx: 2 },
          { personaId: 'careful-first-timer', issueId: 'careful-first-timer-2', stepIdx: 3 },
        ],
        score: 24,
      },
      {
        id: 'm2',
        severity: 'major',
        category: 'accessibility',
        title: 'Delete buttons have no accessible name',
        detail: 'Icon-only buttons on each task row are announced as "button".',
        personas: ['careful-first-timer'],
        evidence: [
          { personaId: 'careful-first-timer', issueId: 'careful-first-timer-1', stepIdx: 2 },
        ],
        score: 4,
      },
    ],
    personaOutcomes: [
      {
        personaId: 'impatient-mobile',
        name: 'Impatient mobile user',
        outcome: { status: 'gave_up', reason: 'Could not sign up.' },
        issueCount: 1,
        steps: 5,
        costUsd: 0.06,
      },
      {
        personaId: 'keyboard-only',
        name: 'Keyboard-only user',
        outcome: { status: 'blocked', blockedBy: 'error', reason: 'No keyboard way to sign up.' },
        issueCount: 1,
        steps: 4,
        costUsd: 0.06,
      },
      {
        personaId: 'careful-first-timer',
        name: 'Careful first-timer',
        outcome: { status: 'succeeded', reason: 'Created a task.' },
        issueCount: 2,
        steps: 5,
        costUsd: 0.06,
      },
    ],
  };
  await repo.setReport(EXAMPLE_RUN_ID, report);
  await repo.addRunCost(EXAMPLE_RUN_ID);
  await repo.setRunStatus(EXAMPLE_RUN_ID, 'succeeded');
  return EXAMPLE_RUN_ID;
}
