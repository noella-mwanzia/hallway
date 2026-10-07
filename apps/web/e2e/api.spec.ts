import { expect, test } from '@playwright/test';

test('create an API key in the UI and use the public API with it', async ({ page, request }) => {
  await page.goto('/settings/api-keys');
  await page.getByLabel('Name', { exact: true }).fill('e2e');
  await page.getByRole('button', { name: 'Create key' }).click();
  const key = (await page.getByLabel('New API key value').textContent())!.trim();
  expect(key).toMatch(/^hw_/);
  const headers = { authorization: `Bearer ${key}` };
  const run = await request.get('/api/v1/runs/run-example-tasklet', { headers });
  expect(run.status()).toBe(200);
  expect(await run.json()).toMatchObject({
    id: 'run-example-tasklet',
    status: 'succeeded',
    report: { issues: 2 },
  });
  expect((await request.get('/api/v1/runs/run-example-tasklet')).status()).toBe(401);
  await page.reload();
  await expect(page.getByRole('row').filter({ hasText: 'e2e' })).toContainText(key.slice(0, 10));
  await expect(page.getByText(key)).toHaveCount(0); // never shown again
});
