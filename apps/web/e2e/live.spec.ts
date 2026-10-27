import { expect, test } from '@playwright/test';

test('live view: every tile updates within 2 seconds of each step, with the live screen', async ({
  page,
}) => {
  test.setTimeout(480_000);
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
    const w = window as unknown as { lags: { lag: number; stepAt: number }[] };
    w.lags = [];
    new MutationObserver((muts) => {
      for (const m of muts) {
        const at = Number((m.target as HTMLElement).getAttribute('data-step-at'));
        if (at) w.lags.push({ lag: Date.now() - at, stepAt: at });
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
    timeout: 400_000, // a loaded CI runner can take minutes for five browsers; latency is asserted separately
  });

  const all = await page.evaluate(
    () => (window as unknown as { lags: { lag: number; stepAt: number }[] }).lags,
  );
  // Live updates are steps that ended after the stream connected. Steps from before (while the
  // page was still loading) arrive as catch-up in the first update; they're logged, not judged.
  const openAt = Number(await page.getByLabel('Live view').getAttribute('data-stream-open-at'));
  expect(openAt).toBeGreaterThan(0);
  const lags = all.filter((l) => l.stepAt >= openAt).map((l) => l.lag);
  const catchUp = all.filter((l) => l.stepAt < openAt).map((l) => l.lag);
  expect(lags.length).toBeGreaterThanOrEqual(cast.length * 3);
  const sorted = [...lags].sort((a, b) => a - b);
  console.log(
    `tile updates: ${lags.length}, median ${sorted[Math.floor(sorted.length / 2)]} ms, p95 ${sorted[Math.floor(sorted.length * 0.95)]} ms, over 2 s: ${lags.filter((l) => l >= 2_000).length}, slowest ${Math.max(...lags)} ms; catch-up before the stream connected: ${catchUp.length}, oldest ${catchUp.length ? Math.max(...catchUp) : 0} ms`,
  );
  expect(Math.max(...lags)).toBeLessThan(2_000);

  // Click a tile to expand its full step feed.
  await page.getByTestId('tile-careful-first-timer').click();
  const feed = page.getByLabel('Steps of Careful first-timer');
  await expect(feed).toBeVisible();
  expect(await feed.getByRole('listitem').count()).toBeGreaterThan(5);
});

test('replay of a real run has the video and a downloadable trace', async ({ page, request }) => {
  test.setTimeout(240_000);
  await page.goto('/runs/new');
  await page.getByLabel('Start URL', { exact: true }).fill('http://localhost:4110/?clean=1');
  await page.getByLabel('Goal', { exact: true }).fill('Look around');
  for (const box of await page.getByRole('checkbox').all()) {
    if ((await box.getAttribute('value')) === 'careful-first-timer') await box.check();
    else await box.uncheck();
  }
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.getByLabel('Live view').getByText('succeeded', { exact: true })).toBeVisible({
    timeout: 180_000,
  });
  const runUrl = page.url();
  await page.goto(`${runUrl}/replay/careful-first-timer?step=5`);
  await expect(page.getByRole('heading', { name: /^Step 5:/ })).toBeVisible();
  const video = page.getByLabel("Recording of this persona's session");
  await expect(video).toBeVisible();
  // The video jumped to step 5's moment.
  await expect
    .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
    .toBeGreaterThan(0);
  const href = await page
    .getByRole('link', { name: 'Download the Playwright trace' })
    .getAttribute('href');
  const res = await request.get(href!);
  expect(res.status()).toBe(200);
  expect((await res.body()).subarray(0, 2).toString()).toBe('PK'); // a zip
  // A tampered link is refused.
  expect((await request.get(href!.replace(/sig=[^&]+/, 'sig=forged'))).status()).toBe(403);
});
