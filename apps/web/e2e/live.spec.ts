import { expect, test } from '@playwright/test';

test('live view: every tile updates within 2 seconds of each step, with the live screen', async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.goto('/runs/new');
  await page.getByLabel('Start URL', { exact: true }).fill('http://localhost:4110/');
  await page.getByLabel('Goal', { exact: true }).fill('Sign up and create your first task');
  const cast = [
    'impatient-mobile',
    'careful-first-timer',
    'power-user',
    'non-native-speaker',
    'keyboard-only',
  ];
  for (const box of await page.getByRole('checkbox').all()) {
    if (cast.includes((await box.getAttribute('value'))!)) await box.check();
    else await box.uncheck();
  }
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page).toHaveURL(/\/runs\/run-/);

  // Record, for every tile update, how long after the step was written it appeared.
  await page.evaluate(() => {
    const w = window as unknown as { lags: number[] };
    w.lags = [];
    new MutationObserver((muts) => {
      for (const m of muts) {
        const at = Number((m.target as HTMLElement).getAttribute('data-step-at'));
        if (at) w.lags.push(Date.now() - at);
      }
    }).observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ['data-step-at'],
    });
  });

  for (const key of cast) await expect(page.getByTestId(`tile-${key}`)).toBeVisible();
  // The live screen shows up while personas are running.
  await expect(page.getByRole('img', { name: /Live screen of/ }).first()).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByLabel('Live view').getByText('succeeded', { exact: true })).toBeVisible({
    timeout: 180_000,
  });

  const lags = await page.evaluate(() => (window as unknown as { lags: number[] }).lags);
  expect(lags.length).toBeGreaterThanOrEqual(cast.length * 3);
  expect(Math.max(...lags)).toBeLessThan(2_000);

  // Click a tile to expand its full step feed.
  await page.getByTestId('tile-careful-first-timer').click();
  const feed = page.getByLabel('Steps of Careful first-timer');
  await expect(feed).toBeVisible();
  expect(await feed.getByRole('listitem').count()).toBeGreaterThan(5);
});
