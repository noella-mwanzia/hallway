import { Command, InvalidArgumentError } from 'commander';
import { HALLWAY_VERSION } from '@hallway/shared';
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

  return program;
}
