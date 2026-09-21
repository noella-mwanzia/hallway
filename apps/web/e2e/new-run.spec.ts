import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const DEMO = 'http://localhost:4110/';
const GOAL = 'Sign up and create your first task';
const CAST = ['impatient-mobile', 'careful-first-timer'];

test('the form pre-fills the allowlist and estimates cost', async ({ page }) => {
  await page.goto('/runs/new');
  await page.getByLabel('Start URL', { exact: true }).fill('https://app.example.com/start');
  await expect(page.getByText('Personas can visit app.example.com')).toBeVisible();
  await expect(
    page.getByText(/Estimated cost: \$\d+\.\d\d–\$\d+\.\d\d for 3 persona/),
  ).toBeVisible();
  await page.getByRole('checkbox', { name: /Keyboard-only user/ }).uncheck();
  await expect(page.getByText(/for 2 persona/)).toBeVisible();
});

test('starting a run from the UI gives the same result as the CLI', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/runs/new');
  await page.getByLabel('Start URL', { exact: true }).fill(DEMO);
  await page.getByLabel('Goal', { exact: true }).fill(GOAL);
  for (const box of await page.getByRole('checkbox').all()) {
    const value = await box.getAttribute('value');
    if (CAST.includes(value!)) await box.check();
    else await box.uncheck();
  }
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page).toHaveURL(/\/runs\/run-/);
  await expect(page.getByText('succeeded', { exact: true }).first()).toBeVisible({
    timeout: 180_000,
  });
  const ui: Record<string, { outcome: string; steps: string }> = {};
  for (const id of CAST) {
    const row = page.getByRole('row').filter({ hasText: id });
    ui[id] = {
      outcome: (await row.locator('.badge').nth(1).textContent())!.trim(),
      steps: (await page.getByTestId(`steps-${id}`).textContent())!.trim(),
    };
  }

  // The same run from the CLI, against its own database.
  const db = mkdtempSync(join(tmpdir(), 'hallway-cli-db-'));
  const out = execFileSync(
    'pnpm',
    [
      '--dir',
      '../..',
      'hallway',
      'run',
      '--remote',
      '--cast',
      CAST.join(','),
      '--url',
      DEMO,
      '--goal',
      GOAL,
    ],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        DATABASE_URL: join(db, 'db'),
        NO_COLOR: '1',
        ARTIFACTS_DIR: join(db, 'artifacts'),
        HALLWAY_RUNS_DIR: join(db, 'runs'),
      },
      timeout: 180_000,
    },
  );
  expect(out).toMatch(/Run run-\S+: succeeded/);
  for (const id of CAST) {
    const line = out
      .split('\n')
      .find((l) => l.trimStart().startsWith(`${id} `) && /gave up|succeeded|blocked/.test(l));
    expect(line, `CLI outcome for ${id}`).toBeDefined();
    const cliOutcome = /succeeded|gave up|blocked/.exec(line!)![0];
    expect(ui[id]!.outcome).toBe(cliOutcome);
    const cliSteps = out.split('\n').filter((l) => new RegExp(`^${id}\\s+\\d+ `).test(l)).length;
    expect(Number(ui[id]!.steps)).toBe(cliSteps);
  }
});
