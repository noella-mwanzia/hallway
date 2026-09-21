import { describe, expect, it } from 'vitest';
import { issueMarkdown, newIssueUrl } from '../src/lib/export';

describe('export to GitHub Issues (HW-505)', () => {
  const issue = {
    id: 'm1',
    severity: 'blocker' as const,
    category: 'functional' as const,
    title: 'Sign up button needs a double click',
    detail: 'A single click does nothing.',
    personas: ['impatient-mobile', 'keyboard-only'],
    evidence: [
      { personaId: 'impatient-mobile', issueId: 'impatient-mobile-1', stepIdx: 3 },
      { personaId: 'keyboard-only', issueId: 'keyboard-only-1', stepIdx: 2 },
    ],
    score: 16,
  };
  const raw = [
    {
      id: 'impatient-mobile-1',
      personaId: 'impatient-mobile',
      stepIdx: 3,
      severity: 'blocker' as const,
      category: 'functional' as const,
      title: 'Sign up button does nothing',
      detail: 'Tapped twice, nothing.',
      url: 'http://localhost:4100/signup',
    },
    {
      id: 'keyboard-only-1',
      personaId: 'keyboard-only',
      stepIdx: 2,
      severity: 'blocker' as const,
      category: 'accessibility' as const,
      title: "Can't submit with the keyboard",
      detail: 'Enter does nothing.',
    },
  ];
  const steps = [
    {
      personaId: 'impatient-mobile',
      idx: 0,
      tool: 'navigate',
      input: '{"url":"http://localhost:4100/"}',
      summary: 'Went to http://localhost:4100/.',
      url: 'http://localhost:4100/',
    },
    {
      personaId: 'impatient-mobile',
      idx: 1,
      tool: 'click',
      input: '{"ref":"e4"}',
      summary: 'Clicked link "Get started".\nNow on /signup.',
      url: 'http://localhost:4100/signup',
    },
    {
      personaId: 'impatient-mobile',
      idx: 2,
      tool: 'click',
      input: '{"ref":"e7"}',
      summary: 'Clicked button "Sign up".\nNothing visible changed on the page.',
      url: 'http://localhost:4100/signup',
    },
  ];
  const md = issueMarkdown({
    issue,
    raw,
    stepsBefore: steps,
    runUrl: 'http://h/runs/r1/report',
    replayUrl: 'http://h/runs/r1/replay/impatient-mobile?step=3',
    screenshotUrl: 'http://h/shot.png',
    goal: 'Sign up',
    target: 'http://localhost:4100/',
    personas: [],
  });

  it('has what a developer needs to reproduce it without Hallway', () => {
    expect(md.title).toBe('[blocker] Sign up button needs a double click');
    expect(md.body).toContain('**Where:** http://localhost:4100/signup');
    expect(md.body).toContain('### Steps to reproduce');
    expect(md.body).toContain(
      '3. `click` {"ref":"e7"} on http://localhost:4100/signup: Clicked button "Sign up".',
    );
    expect(md.body).toContain(
      '- **keyboard-only** (blocker): "Can\'t submit with the keyboard". Enter does nothing.',
    );
    expect(md.body).toContain('![Screenshot when it was reported](http://h/shot.png)');
    expect(md.body).toContain(
      '[Replay the exact moment](http://h/runs/r1/replay/impatient-mobile?step=3)',
    );
  });

  it('opens GitHub’s prefilled new-issue page and never posts', () => {
    const u = new URL(newIssueUrl('acme/app', md.title, md.body));
    expect(u.origin + u.pathname).toBe('https://github.com/acme/app/issues/new');
    expect(u.searchParams.get('title')).toBe(md.title);
    expect(u.searchParams.get('body')).toBe(md.body);
    expect(
      new URL(newIssueUrl('a/b', 't', 'x'.repeat(9000))).searchParams.get('body')!.length,
    ).toBeLessThan(6100);
  });
});
