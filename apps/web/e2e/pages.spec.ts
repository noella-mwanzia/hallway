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
  await expect(page.getByRole('article')).toHaveCount(6);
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
