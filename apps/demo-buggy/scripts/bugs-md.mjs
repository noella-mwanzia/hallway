// Regenerates BUGS.md from bugs.json: `node scripts/bugs-md.mjs`.
import { readFileSync, writeFileSync } from 'node:fs';

const key = JSON.parse(readFileSync(new URL('../bugs.json', import.meta.url), 'utf8'));
const lines = [
  '# demo-buggy: planted bugs',
  '',
  'Tasklet has these bugs on purpose. They are the answer key Hallway is scored against (`bugs.json` is the machine-readable copy; this file is generated from it with `node scripts/bugs-md.mjs`).',
  '',
  '## Switching bugs on and off',
  '',
  '- Every bug is on by default.',
  '- `?clean=1` on any URL turns every bug off for that browser (cookie `tasklet_bugs`). Used to measure false positives.',
  '- `?bugs=<spec>` sets the spec: `on`, `off`, `-a,-b` (all except a and b), `only:a,b`.',
  '- `BUGS=<spec>` in the environment sets the default for the server, e.g. `BUGS=off pnpm --filter demo-buggy start`.',
  '- Seed account: `demo@tasklet.test` / `tasklet-demo-1` (a test credential, onboarding done, three tasks).',
  '',
  'Each bug is reproduced automatically by `e2e/bugs.spec.ts`, and shown absent in clean mode by `e2e/clean.spec.ts`.',
  '',
  '| # | Id | Category | Severity | Route | Personas |',
  '|---|---|---|---|---|---|',
  ...key.bugs.map(
    (b, i) =>
      `| ${i + 1} | \`${b.id}\` | ${b.category} | ${b.severity} | \`${b.route}\`${b.mobileOnly ? ' (mobile)' : ''} | ${b.personas.join(', ')} |`,
  ),
  '',
];
for (const [i, b] of key.bugs.entries()) {
  lines.push(
    `## ${i + 1}. ${b.title}`,
    '',
    `\`${b.id}\` · ${b.category} · ${b.severity} · \`${b.route}\`${b.mobileOnly ? ' · mobile only' : ''}`,
    '',
    '**Reproduce**',
    '',
  );
  b.repro.forEach((step, j) => lines.push(`${j + 1}. ${step}`));
  lines.push(
    '',
    `**Expected:** ${b.expected}`,
    '',
    `**Actual:** ${b.actual}`,
    '',
    `**Should be hit by:** ${b.personas.join(', ')}`,
    '',
  );
}
writeFileSync(new URL('../BUGS.md', import.meta.url), lines.join('\n'));
