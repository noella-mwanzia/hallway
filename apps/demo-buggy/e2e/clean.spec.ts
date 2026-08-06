import { expect, test } from '@playwright/test';
import { MOBILE, setBugs, signedIn, throttleSlow3g, uniqueEmail } from './helpers';

// Walks the whole app with every bug off (`?clean=1`). This is the false-positive baseline:
// each check here is the "expected" behaviour from bugs.json.
test.describe('clean mode', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/?clean=1');
    await expect(page).toHaveURL(/\/$/); // the param is consumed and the page reloads without it
  });

  test('full flow on desktop: sign up → onboarding → dashboard → task → settings', async ({
    page,
  }) => {
    await page.getByRole('link', { name: /get started/i }).click();
    await expect(page.getByText('At least 8 characters, including a number.')).toBeVisible();
    await page.getByLabel('Your name').fill('Clean Walker');
    await page.getByLabel('Email').fill(uniqueEmail());
    await page.getByLabel('Password').fill('walker1234');
    await page.getByRole('button', { name: 'Sign up' }).click(); // a single click
    await expect(page).toHaveURL(/\/onboarding$/);

    await page.getByLabel('Workspace name').fill('Home');
    await page.getByRole('button', { name: 'Continue to dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
    await expect(page.getByText('No tasks yet')).toBeVisible();

    await page.getByRole('button', { name: '+ New task' }).click();
    await page.getByLabel('Title').fill('Buy milk');
    await page.getByLabel('Due date').fill('31.12.2026');
    await page.getByRole('button', { name: 'Create task' }).click();
    await expect(page.getByRole('main').getByRole('status')).toHaveText('Created "Buy milk".');
    await expect(page.getByText('Due 2026-12-31')).toBeVisible();

    await page.getByRole('button', { name: 'Delete "Buy milk"' }).click();
    await expect(page.getByRole('main').getByRole('status')).toHaveText('Deleted "Buy milk".');

    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByLabel('Display name').fill('Renamed Walker');
    await page.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('main').getByRole('status')).toHaveText('Saved.');
    await page.reload();
    await expect(page.getByLabel('Display name')).toHaveValue('Renamed Walker');
  });

  test('sign up works with the keyboard alone (Enter)', async ({ page }) => {
    await page.goto('/signup');
    await page.getByLabel('Your name').fill('Key Board');
    await page.getByLabel('Email').fill(uniqueEmail());
    await page.getByLabel('Password').fill('keyboard12');
    await page.getByLabel('Password').press('Enter');
    await expect(page).toHaveURL(/\/onboarding$/);
  });

  test('onboarding settings link works', async ({ page }) => {
    await signedIn(page, { onboard: false });
    await page.goto('/onboarding');
    await page.getByRole('link', { name: 'Settings' }).last().click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  });

  test('modal closes with Esc and has a focusable close button', async ({ page }) => {
    await signedIn(page);
    await page.goto('/dashboard');
    await page.getByRole('button', { name: '+ New task' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByRole('button', { name: '+ New task' }).click();
    await page.getByRole('button', { name: 'Close' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('date field explains the formats it accepts', async ({ page }) => {
    await signedIn(page);
    await page.goto('/dashboard');
    await page.getByRole('button', { name: '+ New task' }).click();
    await page.getByLabel('Title').fill('Dentist');
    await page.getByLabel('Due date').fill('tomorrow');
    await page.getByRole('button', { name: 'Create task' }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(
      'Use 2026-12-31, 31.12.2026 or 12/31/2026.',
    );
  });

  test.describe('mobile 375px', () => {
    test.use({ viewport: MOBILE, isMobile: true, hasTouch: true });

    test('create-task CTA is above the fold', async ({ page }) => {
      await signedIn(page);
      await page.goto('/dashboard');
      await expect(page.getByRole('button', { name: '+ New task' })).toBeInViewport();
    });

    test('login error is visible on screen', async ({ page }) => {
      await page.goto('/login');
      await page.getByLabel('Email').fill('nobody@tasklet.test');
      await page.getByLabel('Password').fill('wrong-password-1');
      await page.getByRole('button', { name: 'Log in' }).click();
      await expect(page.getByRole('main').getByRole('alert')).toBeInViewport();
    });
  });

  test('dashboard finishes loading on slow 3G', async ({ page, context }) => {
    test.setTimeout(90_000);
    await signedIn(page);
    await throttleSlow3g(context, page);
    await page.goto('/dashboard', { timeout: 60_000 });
    await expect(page.getByText('No tasks yet')).toBeVisible({ timeout: 30_000 });
  });
});

test('seed user can log in', async ({ page }) => {
  await setBugs(page, 'off');
  await page.goto('/login');
  await page.getByLabel('Email').fill('demo@tasklet.test');
  await page.getByLabel('Password').fill('tasklet-demo-1');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText('Water the plants')).toBeVisible();
});
