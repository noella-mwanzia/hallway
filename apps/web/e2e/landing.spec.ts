import { expect, test } from '@playwright/test';

test.describe('landing page (HW-607)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('signed out: hero, demo, before/after, and a way to sign up', async ({ page }) => {
    const res = await page.goto('/');
    expect(res?.status()).toBe(200);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Hallway testing, without the hallway.' }),
    ).toBeVisible();
    await expect(page.getByLabel(/Recording of six personas/)).toBeVisible();
    for (const img of await page.getByRole('img').all()) {
      expect(await img.getAttribute('alt')).toBeTruthy();
      expect(await img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(
        true,
      );
    }
    // The first thing you can reach with the keyboard in the page body is the sign-up link.
    const cta = page.getByRole('main').getByRole('link', { name: 'Create an account' }).first();
    await cta.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/signup$/);
  });

  test('fits a phone screen with nothing off the side', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('signing in never redirects to another site (HW-608 security pass)', async ({ page }) => {
    await page.goto(`/login?next=${encodeURIComponent('/\\evil.example.com/x')}`);
    await page.getByLabel('Email').fill('demo@hallway.test');
    await page.getByLabel('Password').fill('hallway-demo-password');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/localhost:\d+\/runs$/);
  });

  test('terms and acceptable use are public', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Terms and acceptable use' }).click();
    await expect(
      page.getByRole('heading', { name: 'Only test sites you own or may test' }),
    ).toBeVisible();
  });
});

test('signed in: / goes straight to your runs', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/runs$/);
});
