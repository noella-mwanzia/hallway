import { expect, test } from '@playwright/test';

test('a custom persona created in the UI can be used in a run', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/personas');
  await page
    .getByRole('article', { name: 'Impatient mobile user' })
    .getByRole('link', { name: 'Copy and edit' })
    .click();
  await expect(page.getByText('Valid persona.')).toBeVisible();

  // Live checks against the shared schema.
  const id = page.getByLabel('Id', { exact: true });
  await id.fill('Bad Id!');
  await expect(page.getByRole('list', { name: 'Problems' })).toContainText(
    'id: must be a lower-case slug',
  );
  await expect(page.getByRole('button', { name: 'Save persona' })).toBeDisabled();
  await id.fill('hurried-commuter');
  await page.getByLabel('Width', { exact: true }).fill('100');
  await expect(page.getByRole('list', { name: 'Problems' })).toContainText(
    'constraints.viewport.width',
  );
  await page.getByLabel('Width', { exact: true }).fill('390');
  await page.getByLabel('Name', { exact: true }).fill('Hurried commuter');
  await expect(page.getByText('Valid persona.')).toBeVisible();
  await page.getByRole('button', { name: 'Save persona' }).click();
  await expect(page).toHaveURL(/\/personas$/);
  await expect(page.getByRole('article', { name: 'Hurried commuter' })).toContainText('390×812');

  // Use it in a run.
  await page.goto('/runs/new');
  await page.getByLabel('Start URL', { exact: true }).fill('http://localhost:4110/');
  await page.getByLabel('Goal', { exact: true }).fill('Sign up');
  for (const box of await page.getByRole('checkbox').all()) {
    if ((await box.getAttribute('value')) === 'hurried-commuter') await box.check();
    else await box.uncheck();
  }
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.getByLabel('Live view').getByText('succeeded', { exact: true })).toBeVisible({
    timeout: 180_000,
  });
  await expect(page.getByTestId('tile-hurried-commuter')).toBeVisible();
});
