import { Command, InvalidArgumentError } from 'commander';
import { HALLWAY_VERSION } from '@hallway/shared';
import { baselineCommand } from './commands/baseline';
import { judgeCheckCommand } from './commands/judge-check';
import { runCommand } from './commands/run';

const int = (v: string) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1)
    throw new InvalidArgumentError('must be a positive whole number');
  return n;
};
const num = (v: string) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) throw new InvalidArgumentError('must be a positive number');
  return n;
};
const collect = (v: string, prev: string[] = []) => [...prev, v];

export function buildProgram(): Command {
  const program = new Command('hallway')
    .description('AI personas that use your web app and report what got in their way.')
    .version(HALLWAY_VERSION);

  program
    .command('run')
    .description('Run one persona against a URL and write issues, steps, screenshots and a trace.')
    .requiredOption('--url <url>', 'where the persona starts')
    .requiredOption('--goal <goal>', 'what the persona is trying to do')
    .requiredOption('--persona <id|file>', 'built-in persona id or a persona .yaml file')
    .option(
      '--allow <domain>',
      'extra allowed domain (repeatable); the start URL’s host is always allowed',
      collect,
    )
    .option('--max-steps <n>', 'step limit', int)
    .option('--max-minutes <n>', 'wall-clock limit', num)
    .option('--max-cost <usd>', 'dollar cap for this persona', num)
    .option('--effort <level>', 'model effort: low, medium, high, xhigh, max')
    .option('--headed', 'show the browser while it runs')
    .option('--verbose', 'print per-turn tokens, cache reads and cost')
    .option('--out <dir>', 'where runs are written', '.hallway/runs')
    .option('--run-id <id>', 'name the run folder')
    .option('--script <fixture.json>', 'offline only: play a hand-written FakeModel fixture')
    .action(async (opts) => {
      await runCommand(opts);
    });

  program
    .command('baseline')
    .description(
      'Run personas K times each against a URL and write evals/<date>-<label>.md and .json.',
    )
    .requiredOption('--url <url>', 'where the personas start')
    .option('--goal <goal>', 'what they try to do', 'Sign up and create your first task')
    .option(
      '--personas <ids>',
      'comma-separated persona ids',
      'impatient-mobile,keyboard-only,careful-first-timer',
    )
    .option('--repeats <n>', 'runs per persona', int, 3)
    .option('--label <label>', 'name for the eval file', 'baseline')
    .option('--evals <dir>', 'where eval files go', 'evals')
    .option('--max-steps <n>', 'step limit per run', int)
    .action(
      async (o: {
        url: string;
        goal: string;
        personas: string;
        repeats: number;
        label: string;
        evals: string;
        maxSteps?: number;
      }) => {
        const { files } = await baselineCommand({
          url: o.url,
          goal: o.goal,
          personas: o.personas.split(','),
          repeats: o.repeats,
          label: o.label,
          evalsDir: o.evals,
          ...(o.maxSteps ? { maxSteps: o.maxSteps } : {}),
        });
        process.stdout.write(`Wrote ${files.join(' and ')}\n`);
      },
    );

  program
    .command('judge-check')
    .description(
      'Check the issue matcher against the hand-labelled pairs (HW-201). LLM judge with HALLWAY_LIVE=1, heuristic otherwise.',
    )
    .option('--key <bugs.json>', 'answer key', 'apps/demo-buggy/bugs.json')
    .action(async (o: { key: string }) => {
      await judgeCheckCommand(o);
    });

  return program;
}
