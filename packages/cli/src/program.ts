import { Command, InvalidArgumentError } from 'commander';
import { HALLWAY_VERSION } from '@hallway/shared';
import { baselineCommand } from './commands/baseline';
import { evalCommand } from './commands/eval';
import { experimentCommand } from './commands/experiment';
import { judgeCheckCommand } from './commands/judge-check';
import { remoteRunCommand } from './commands/remote';
import { scenarioCommand } from './commands/scenario';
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
    .option('--url <url>', 'where the persona starts')
    .option('--goal <goal>', 'what the persona is trying to do')
    .option('--persona <id|file>', 'built-in persona id or a persona .yaml file')
    .option(
      '--cast <ids>',
      '"default" (all built-in personas) or comma-separated ids; runs as an orchestrated job',
    )
    .option('--remote', 'start the run on the job runner and follow it from the database')
    .option(
      '--scenario <name>',
      'run a saved scenario by name, through the API (needs HALLWAY_API_KEY)',
    )
    .option(
      '--api-url <url>',
      'Hallway API base URL (default HALLWAY_API_URL or http://localhost:3000)',
    )
    .option(
      '--fail-on <severity>',
      'with --scenario: exit 1 if a new issue is at least this severe (none, nit, minor, major, blocker)',
    )
    .option(
      '--var <key=value>',
      'scenario template value, e.g. preview_url=https://… (repeatable)',
      collect,
    )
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
      if (opts.scenario) {
        const vars = Object.fromEntries(
          (opts.var ?? []).map((kv: string) => [
            kv.slice(0, kv.indexOf('=')),
            kv.slice(kv.indexOf('=') + 1),
          ]),
        );
        // Saved scenarios go through the public API only (HW-503).
        const apiKey = process.env.HALLWAY_API_KEY;
        if (!apiKey)
          throw new Error(
            'Set HALLWAY_API_KEY (create one under Settings → API keys in the dashboard).',
          );
        const { failed } = await scenarioCommand({
          scenario: opts.scenario,
          vars,
          apiUrl: opts.apiUrl ?? process.env.HALLWAY_API_URL ?? 'http://localhost:3000',
          apiKey,
          ...(opts.failOn ? { failOn: opts.failOn } : {}),
        });
        if (failed) process.exitCode = 1;
        return;
      }
      if (!opts.url || !opts.goal)
        throw new Error(
          '--url and --goal are required (or run a saved scenario with --scenario <name>).',
        );
      if (opts.remote || opts.cast) {
        await remoteRunCommand({ ...opts, cast: opts.cast ?? opts.persona ?? 'default' });
        return;
      }
      if (!opts.persona) throw new Error('Pass --persona <id>, or --cast <ids|default> --remote.');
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
    .command('eval')
    .description(
      'Score the cast against an answer key: K runs in buggy and clean mode, recall, precision, cost. Writes evals/<date>-<label>.md and .json.',
    )
    .requiredOption('--url <url>', 'start URL of the app under test')
    .option('--goal <goal>', 'what the personas try to do', 'Sign up and create your first task')
    .option('--personas <ids>', 'comma-separated persona ids (default: all built-in)')
    .option('--repeats <n>', 'runs per persona and mode', int, 3)
    .option('--label <label>', 'name for the eval file', 'eval')
    .option('--key <bugs.json>', 'answer key', 'apps/demo-buggy/bugs.json')
    .option('--evals <dir>', 'where eval files go', 'evals')
    .option('--clean-url <url>', 'bug-free version of the app (demo-buggy: automatic)')
    .option('--allow <domain>', 'extra allowed domain (repeatable)', collect)
    .option('--max-steps <n>', 'step limit per persona run', int)
    .option('--max-run-cost <usd>', 'dollar cap for each cast run', num)
    .option(
      '--persona-model <id>',
      'model for the personas, e.g. claude-sonnet-5-5 (the judge keeps the default model)',
    )
    .action(async (o) => {
      await evalCommand(o);
    });

  program
    .command('experiment')
    .description(
      'Eval the baseline and each variant in experiments/ (HW-204), then write a comparison table.',
    )
    .requiredOption('--url <url>', 'start URL of the app under test')
    .option('--goal <goal>', 'what the personas try to do', 'Sign up and create your first task')
    .option('--variants <dir>', 'folder of variant .yaml files', 'experiments')
    .option('--only <names>', 'comma-separated variant names to run')
    .option('--personas <ids>', 'comma-separated persona ids (default: all built-in)')
    .option('--repeats <n>', 'runs per persona and mode', int, 3)
    .option('--label <label>', 'name prefix for the files', 'exp')
    .option('--key <bugs.json>', 'answer key', 'apps/demo-buggy/bugs.json')
    .option('--evals <dir>', 'where files go', 'evals')
    .option('--max-steps <n>', 'step limit per persona run', int)
    .action(async (o) => {
      await experimentCommand(o);
    });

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
