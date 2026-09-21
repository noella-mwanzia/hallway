import { expect, test } from '@playwright/test';

const RUN = 'run-example-tasklet';

test('runs list shows the seeded run', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/runs$/);
  const row = page.getByRole('row').filter({ hasText: RUN });
  await expect(row).toContainText('Sign up and create your first task');
  await expect(row).toContainText('succeeded');
});

test('run detail shows summary, ranked issues and personas', async ({ page }) => {
  await page.goto(`/runs/${RUN}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Sign up and create your first task',
  );
  await expect(page.getByText('Two of three personas could not sign up')).toBeVisible();
  const issues = page.getByRole('table').first();
  await expect(issues.getByRole('row').nth(1)).toContainText('Sign up button needs a double click');
  await expect(issues.getByRole('row').nth(1)).toContainText('blocker');
  for (const name of ['Impatient mobile user', 'Keyboard-only user', 'Careful first-timer'])
    await expect(page.getByRole('cell', { name: new RegExp(name) })).toBeVisible();
});

test('issue detail shows every piece of evidence', async ({ page }) => {
  await page.goto(`/runs/${RUN}`);
  await page.getByRole('link', { name: 'Sign up button needs a double click' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    'Sign up button needs a double click',
  );
  await expect(page.getByRole('link', { name: /Replay from step/ })).toHaveCount(3);
  await expect(page.getByText("Can't submit the sign-up form with the keyboard")).toBeVisible();
});

test('personas page lists the built-in cast', async ({ page }) => {
  await page.goto('/personas');
  await expect(page.getByRole('heading', { name: 'Built-in' })).toBeVisible();
  await expect(page.locator('h2:has-text("Built-in") + .grid').getByRole('article')).toHaveCount(6);
  await expect(page.getByRole('article', { name: 'Keyboard-only user' })).toContainText(
    'keyboard only',
  );
});

test('light/dark theme toggle', async ({ page }) => {
  await page.goto('/runs');
  await page.getByLabel('Theme').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('report page: ranked issues, filters, outcomes, and every issue links to a step', async ({
  page,
}) => {
  await page.goto(`/runs/${RUN}`);
  await page.getByRole('link', { name: 'Open the full report →' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Report');
  await expect(page.getByRole('heading', { name: 'Issues (2)' })).toBeVisible();
  const articles = page.getByRole('article');
  await expect(articles.first()).toContainText('blocker');
  for (const a of await articles.all())
    expect(await a.getByRole('link', { name: /^Step \d+ →$/ }).count()).toBeGreaterThan(0);
  await expect(articles.first()).toContainText('“Sign up button does nothing”');
  await expect(page.getByRole('row').filter({ hasText: 'Keyboard-only user' })).toContainText(
    'blocked',
  );
  await page.getByLabel('Severity').selectOption('major');
  await page.getByRole('button', { name: 'Filter' }).click();
  await expect(page.getByRole('heading', { name: 'Issues (1 of 2)' })).toBeVisible();
  await expect(articles).toHaveCount(1);
  await expect(articles.first()).toContainText('Delete buttons have no accessible name');
  await page.goto(`/runs/${RUN}/report?persona=keyboard-only`);
  await expect(articles).toHaveCount(1);
  await expect(articles.first()).toContainText('Sign up button needs a double click');
});

test('replay: two clicks from an issue to the exact step, and ←/→ to step through', async ({
  page,
}) => {
  await page.goto(`/runs/${RUN}`);
  await page.getByRole('link', { name: 'Sign up button needs a double click' }).click(); // click 1
  await page.getByRole('link', { name: 'Replay from step 2' }).click(); // click 2: keyboard-only's report
  await expect(page).toHaveURL(/\/replay\/keyboard-only\?step=2$/);
  await expect(page.getByRole('heading', { name: /Step 2: report_issue/ })).toBeVisible();
  await expect(page.getByRole('note')).toContainText(
    "Can't submit the sign-up form with the keyboard",
  );
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('heading', { name: /Step 1: press/ })).toBeVisible();
  await expect(page).toHaveURL(/step=1$/);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('heading', { name: /Step 3: finish/ })).toBeVisible();
});

test('export to GitHub: one issue or a selection, as prefilled new-issue links', async ({
  page,
}) => {
  await page.goto(`/runs/${RUN}/report`);
  await page.getByRole('link', { name: 'Create GitHub issue' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Export 1 issue(s) to GitHub');
  await page.getByLabel('Repository (owner/name)').fill('acme/tasklet');
  await page.getByRole('button', { name: 'Use this repository' }).click();
  const link = page.getByRole('link', { name: 'Open in GitHub' });
  const href = new URL((await link.getAttribute('href'))!);
  expect(href.origin + href.pathname).toBe('https://github.com/acme/tasklet/issues/new');
  expect(href.searchParams.get('title')).toBe('[blocker] Sign up button needs a double click');
  const body = href.searchParams.get('body')!;
  expect(body).toContain('### Steps to reproduce');
  expect(body).toContain('**Where:** http://localhost:4100/signup');
  expect(body).toContain('/replay/impatient-mobile?step=3');

  await page.goto(`/runs/${RUN}/report`);
  for (const box of await page.getByRole('checkbox', { name: /^Select / }).all()) await box.check();
  await page.getByRole('button', { name: 'Export selected to GitHub' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Export 2 issue(s) to GitHub');
});
