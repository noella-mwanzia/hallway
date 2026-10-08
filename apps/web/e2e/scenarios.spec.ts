import { expect, test } from '@playwright/test';

test('a scenario saved in the UI re-runs with one click (with a preview URL)', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/scenarios');
  const form = page.getByRole('form', { name: 'New scenario' });
  await form.getByLabel('Name', { exact: true }).fill('demo-signup-ui');
  await form.getByLabel(/^URL/).fill('{{preview_url}}/');
  await form.getByLabel('Goal', { exact: true }).fill('Sign up and create your first task');
  await form.getByRole('checkbox', { name: /Careful first-timer/ }).check();
  await form.getByRole('button', { name: 'Save scenario' }).click();
  const card = page.getByRole('article', { name: 'demo-signup-ui' });
  await expect(card).toContainText('{{preview_url}}/');
  await card.getByLabel('Preview URL for demo-signup-ui').fill('http://localhost:4110');
  await card.getByRole('button', { name: 'Run now' }).click();
  await expect(page).toHaveURL(/\/runs\/run-/);
  await expect(page.getByLabel('Live view').getByText('succeeded', { exact: true })).toBeVisible({
    timeout: 200_000,
  });
  await expect(page.getByRole('link', { name: 'http://localhost:4110/' })).toBeVisible();
  // Make it the baseline the next runs are compared with (HW-502).
  await page.reload();
  const cmp = page.getByRole('region', { name: 'Comparison' });
  await cmp.getByRole('button', { name: 'Use this run as the baseline' }).click();
  await expect(cmp.getByText('This run is the baseline.')).toBeVisible();
});
