import type { Issue, MergedIssue, PersonaOutcomeRow } from '@hallway/shared';

export interface ExportStep {
  personaId: string;
  idx: number;
  tool: string;
  input: string;
  summary: string;
  url: string | null;
}

/**
 * A GitHub issue for one merged issue: enough to reproduce it without opening Hallway
 * (where, steps leading up to it, expected vs what happened, who hit it), plus links back.
 */
export function issueMarkdown(args: {
  issue: MergedIssue;
  raw: Issue[];
  stepsBefore: ExportStep[];
  runUrl: string;
  replayUrl: string;
  screenshotUrl?: string;
  goal: string;
  target: string;
  personas: PersonaOutcomeRow[];
}): { title: string; body: string } {
  const { issue, raw } = args;
  const quotes = issue.evidence
    .map((e) => raw.find((r) => r.id === e.issueId))
    .filter((r): r is Issue => !!r);
  const page = quotes.find((q) => q.url)?.url ?? args.target;
  const lines = [
    `**Severity:** ${issue.severity} · **Category:** ${issue.category} · **Hit by:** ${issue.personas.join(', ')}`,
    '',
    issue.detail,
    '',
    `**Where:** ${page}`,
    '',
    '### Steps to reproduce',
    '',
    `Goal of the test: _${args.goal}_ (start at ${args.target}).`,
    '',
    ...args.stepsBefore.map(
      (s, i) =>
        `${i + 1}. \`${s.tool}\` ${s.input}${s.url ? ` on ${s.url}` : ''}: ${s.summary.split('\n')[0]}`,
    ),
    '',
    '### What the testers reported',
    '',
    ...quotes.map((q) => `- **${q.personaId}** (${q.severity}): "${q.title}". ${q.detail}`),
    '',
    ...(args.screenshotUrl
      ? [
          '### Screenshot',
          '',
          `![Screenshot when it was reported](${args.screenshotUrl})`,
          '',
          '_Signed link; expires in 7 days._',
          '',
        ]
      : []),
    `[Replay the exact moment](${args.replayUrl}) · [Full report](${args.runUrl})`,
    '',
    '_Found by Hallway._',
  ];
  return { title: `[${issue.severity}] ${issue.title}`, body: lines.join('\n') };
}

/** GitHub's own "new issue" page, prefilled. The person reviews and files it; Hallway never creates issues. */
export function newIssueUrl(repo: string, title: string, body: string): string {
  const u = new URL(`https://github.com/${repo}/issues/new`);
  u.searchParams.set('title', title);
  // Keep the URL under GitHub's limit; the full text is always available to copy.
  u.searchParams.set(
    'body',
    body.length > 6000
      ? `${body.slice(0, 6000)}\n\n…(truncated; copy the full text from Hallway)`
      : body,
  );
  return u.href;
}
