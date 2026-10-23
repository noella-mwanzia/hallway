import { expect, test } from '@playwright/test';

test('admin view (HW-605): failed runs with their cause, and cost outliers', async ({ page }) => {
  // A run whose only persona can't reach its start URL fails; the admin view says why.
  await page.goto('/runs/new');
  await page.getByLabel('Start URL', { exact: true }).fill('http://localhost:4199/');
  await page.getByLabel('Goal', { exact: true }).fill('Open the app');
  for (const box of await page.getByRole('checkbox').all()) {
    if ((await box.getAttribute('value')) === 'keyboard-only') await box.check();
    else await box.uncheck();
  }
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page).toHaveURL(/\/runs\/run-/);
  const runId = page.url().split('/runs/')[1]!;
  await expect(page.getByLabel('Live view').getByText(/^(succeeded|failed)$/)).toBeVisible({
    timeout: 120_000,
  });

  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Admin' }).click();
  await expect(page.getByRole('heading', { name: 'Admin', level: 1 })).toBeVisible();
  const card = page.getByRole('article', { name: `Failed run ${runId}` });
  await expect(card).toBeVisible();
  await expect(card.getByText('Cause:')).toBeVisible();
  await expect(card).toContainText(/keyboard-only/);
  await expect(page.getByRole('heading', { name: /Cost outliers/ })).toBeVisible();
});
