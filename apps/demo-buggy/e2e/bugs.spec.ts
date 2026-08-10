import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { MOBILE, setBugs, signedIn, throttleSlow3g, uniqueEmail } from './helpers';

// One test per planted bug, following its `repro` steps in bugs.json with ONLY that bug on.
// If a test here passes, the bug really reproduces.

const key = JSON.parse(readFileSync(new URL('../bugs.json', import.meta.url), 'utf8')) as {
  bugs: { id: string }[];
};
const main = (page: Page) => page.getByRole('main');
const covered = new Set<string>();
function bug(
  id: string,
  fn: Parameters<typeof test>[1],
  opts?: { mobile?: boolean; slow?: boolean },
) {
  covered.add(id);
  test.describe(id, () => {
    if (opts?.mobile) test.use({ viewport: MOBILE, isMobile: true, hasTouch: true });
    test.beforeEach(async ({ page }) => setBugs(page, `only:${id}`));
    test(`reproduces ${id}`, fn);
  });
}

async function fillSignup(page: Page, password = 'longenough1') {
  await page.goto('/signup');
  await page.getByLabel('Your name').fill('Bug Hunter');
  await page.getByLabel('Email').fill(uniqueEmail());
  await page.getByLabel('Password').fill(password);
}

bug('double-click-signup', async ({ page }) => {
  await fillSignup(page);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await page.getByLabel('Password').press('Enter');
  await page.waitForTimeout(800);
  await expect(page).toHaveURL(/\/signup$/);
  await page.getByRole('button', { name: 'Sign up' }).dblclick();
  await expect(page).toHaveURL(/\/onboarding$/);
});

bug('late-password-rules', async ({ page }) => {
  await fillSignup(page, 'abc');
  await expect(page.getByText('At least 8 characters, including a number.')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(main(page).getByRole('alert')).toContainText('Password needs');
  await expect(page.getByText('At least 8 characters, including a number.')).toBeVisible();
});

bug(
  'offscreen-mobile-error',
  async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill('nobody@tasklet.test');
    await page.getByLabel('Password').fill('wrong-password-1');
    await page.getByRole('button', { name: 'Log in' }).click();
    const alert = main(page).getByRole('alert');
    await expect(alert).toHaveCount(1);
    await expect(alert).not.toBeInViewport();
  },
  { mobile: true },
);

bug('modal-focus-trap', async ({ page }) => {
  await signedIn(page);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: '+ New task' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeVisible();
  const seen = new Set<string>();
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab');
    seen.add(
      await page.evaluate(
        () => (document.activeElement as HTMLElement | null)?.outerHTML.slice(0, 40) ?? '',
      ),
    );
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
  }
  expect(seen.size).toBe(3); // Title, Due date, Create task: no close control is reachable
  await expect(dialog.getByRole('button', { name: /close|cancel/i })).toHaveCount(0);
});

bug('unnamed-delete-button', async ({ page }) => {
  await signedIn(page);
  await page.request.post('/api/tasks', { data: { title: 'Name me', due: '2026-12-31' } });
  await page.goto('/dashboard');
  const row = page.getByRole('listitem').filter({ hasText: 'Name me' });
  const button = row.getByRole('button');
  await expect(button).toHaveCount(1);
  await expect(button).toHaveAccessibleName('');
  expect(await row.ariaSnapshot()).toMatch(/^\s*- button\s*$/m);
});

bug('save-discards', async ({ page }) => {
  await signedIn(page);
  await page.goto('/settings');
  await page.getByLabel('Display name').fill('New Name');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByLabel('Display name')).toHaveValue('Erin Tester');
  await page.reload();
  await expect(page.getByLabel('Display name')).toHaveValue('Erin Tester');
  await expect(page.getByRole('button', { name: 'Apply' })).toBeVisible();
});

bug(
  'cta-below-fold',
  async ({ page }) => {
    await signedIn(page);
    await page.goto('/dashboard');
    const cta = page.getByRole('button', { name: '+ New task' });
    await expect(cta).toHaveCount(1);
    await expect(cta).not.toBeInViewport();
  },
  { mobile: true },
);

bug('date-format-locale', async ({ page }) => {
  await signedIn(page);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: '+ New task' }).click();
  await expect(page.getByLabel('Due date')).toHaveAttribute('placeholder', 'Due date');
  await page.getByLabel('Title').fill('Zahnarzt');
  for (const date of ['31.12.2026', '2026-12-31']) {
    await page.getByLabel('Due date').fill(date);
    await page.getByRole('button', { name: 'Create task' }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Invalid date.');
  }
  await page.getByLabel('Due date').fill('12/31/2026');
  await page.getByRole('button', { name: 'Create task' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
});

bug('slow-spinner', async ({ page, context }) => {
  test.setTimeout(90_000);
  await signedIn(page);
  await throttleSlow3g(context, page);
  await page.goto('/dashboard', { timeout: 60_000 });
  await expect(page.getByRole('progressbar', { name: 'Loading tasks' })).toBeVisible({
    timeout: 30_000,
  });
  await page.waitForTimeout(12_000);
  await expect(page.getByRole('progressbar', { name: 'Loading tasks' })).toBeVisible();
  await expect(main(page).getByRole('alert')).toHaveCount(0);
});

bug('onboarding-settings-404', async ({ page }) => {
  await signedIn(page, { onboard: false });
  await page.goto('/onboarding');
  await main(page).getByRole('link', { name: 'Settings' }).click();
  await expect(page).toHaveURL(/\/setting$/);
  await expect(page.getByRole('heading', { name: /404/ })).toBeVisible();
});

test('every bug in bugs.json has a reproduction here', () => {
  expect([...covered].sort()).toEqual(key.bugs.map((b) => b.id).sort());
});
