import type { Issue, PersonaOutcome, Severity, Step } from '@hallway/shared';

const useColor = () => Boolean(process.stdout.isTTY) && !process.env.NO_COLOR;
const paint = (code: string) => (s: string) => (useColor() ? `\x1b[${code}m${s}\x1b[0m` : s);
export const c = {
  dim: paint('2'),
  bold: paint('1'),
  red: paint('31'),
  yellow: paint('33'),
  green: paint('32'),
  cyan: paint('36'),
  magenta: paint('35'),
};

const SEVERITY_COLOR: Record<Severity, (s: string) => string> = {
  blocker: c.red,
  major: c.red,
  minor: c.yellow,
  nit: c.dim,
};

function short(s: string, n: number): string {
  const one = s.replace(/\s+/g, ' ').trim();
  return one.length > n ? `${one.slice(0, n - 1)}…` : one;
}

function describeInput(step: Step): string {
  const i = step.input as Record<string, unknown>;
  switch (step.tool) {
    case 'navigate':
      return String(i.url ?? '');
    case 'click':
      return i.ref ? String(i.ref) : `"${String(i.text ?? '')}"`;
    case 'type':
      return `${String(i.ref)} "${short(String(i.text ?? ''), 30)}"${i.submit ? ' ⏎' : ''}`;
    case 'fill_credential':
      return `${String(i.ref)} ‹${String(i.field)}›`;
    case 'press':
      return `${String(i.key)}${i.ref ? ` on ${String(i.ref)}` : ''}`;
    case 'select':
      return `${String(i.ref)} "${String(i.value)}"`;
    case 'scroll':
      return String(i.direction);
    case 'report_issue':
      return '';
    case 'finish':
      return String(i.outcome ?? '');
    default:
      return '';
  }
}

/** One line per step. */
export function stepLine(step: Step): string {
  const idx = c.dim(String(step.idx).padStart(3));
  const tool = step.tool.padEnd(15);
  const input = short(describeInput(step), 40);
  if (step.tool === 'snapshot') return `${idx} ${c.dim(tool)}`;
  const firstResult =
    step.resultSummary
      .split('\n')
      .find(
        (l) => !l.startsWith('Clicked') && !l.startsWith('Typed') && !l.startsWith('Pressed'),
      ) ?? '';
  const result = step.isError
    ? c.red(`✗ ${short(step.resultSummary, 70)}`)
    : c.dim(short(firstResult, 70));
  const thought = step.thought ? `\n    ${c.cyan(`“${short(step.thought, 110)}”`)}` : '';
  return `${thought}${thought ? '\n' : ''}${idx} ${tool} ${input.padEnd(40)} ${result}`;
}

export function issueLine(issue: Issue): string {
  const color = SEVERITY_COLOR[issue.severity];
  return `    ${color(c.bold(`⚑ ${issue.severity.toUpperCase()}`))} ${color(`[${issue.category}] ${issue.title}`)}`;
}

export function outcomeText(o: PersonaOutcome): string {
  const label =
    o.status === 'succeeded'
      ? c.green('succeeded')
      : o.status === 'gave_up'
        ? c.yellow('gave up')
        : c.red(`blocked (${o.blockedBy})`);
  return `${label}: ${o.reason}`;
}

export function summary(args: {
  outcome: PersonaOutcome;
  issues: Issue[];
  steps: number;
  costUsd: number;
  durationMs: number;
  dir: string;
  offline: boolean;
}): string {
  const bySeverity = (['blocker', 'major', 'minor', 'nit'] as const)
    .map((s) => `${args.issues.filter((i) => i.severity === s).length} ${s}`)
    .join(', ');
  return [
    '',
    c.bold('Summary'),
    `  Outcome   ${outcomeText(args.outcome)}`,
    `  Issues    ${args.issues.length} (${bySeverity})`,
    `  Steps     ${args.steps}`,
    `  Cost      $${args.costUsd.toFixed(4)}${args.offline ? c.dim(' (simulated: offline FakeModel, nothing was spent)') : ''}`,
    `  Time      ${(args.durationMs / 1000).toFixed(1)} s`,
    `  Files     ${args.dir}`,
    `  Trace     npx playwright show-trace ${args.dir}/trace.zip`,
    '',
  ].join('\n');
}
