import { join } from 'node:path';
import { expect, test as setup } from '@playwright/test';

// Demo owner of the seeded `default` workspace (a test credential from packages/db/src/seed.ts).
setup('sign in as the demo owner', async ({ page }) => {
  await page.goto('/runs');
  await expect(page).toHaveURL(/\/login\?next=%2Fruns/);
  await page.getByLabel('Email').fill('demo@hallway.test');
  await page.getByLabel('Password').fill('hallway-demo-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/runs$/);
  await page.context().storageState({ path: join(process.env.HALLWAY_E2E_DIR!, 'auth.json') });
});
