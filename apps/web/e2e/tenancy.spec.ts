import { expect, test } from '@playwright/test';

const RUN = 'run-example-tasklet';

test.describe('a second account in its own workspace (HW-601)', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('cannot read the first workspace’s runs, issues, replays, exports, live data or artifacts', async ({
    page,
    request,
    browser,
  }) => {
    // The owner's view gives us a real signed screenshot-free artifact link to try later.
    const ownerCtx = await browser.newContext({
      storageState: `${process.env.HALLWAY_E2E_DIR}/auth.json`,
    });
    const owner = await ownerCtx.newPage();
    await owner.goto(`/runs/${RUN}`);
    await expect(owner.getByRole('heading', { level: 1 })).toBeVisible();

    await page.goto('/signup');
    await page.getByLabel('Your name').fill('Bea Other');
    await page.getByLabel('Email').fill(`bea-${Date.now()}@example.com`);
    await page.getByLabel('Password').fill('another-long-password');
    await page.getByRole('button', { name: 'Create account' }).click();
    await expect(page).toHaveURL(/\/runs$/);
    await expect(page.getByText('No runs yet')).toBeVisible();
    await expect(page.getByRole('link', { name: RUN })).toHaveCount(0);

    for (const path of [
      `/runs/${RUN}`,
      `/runs/${RUN}/report`,
      `/runs/${RUN}/issues/m1`,
      `/runs/${RUN}/replay/keyboard-only?step=2`,
      `/runs/${RUN}/export?ids=m1`,
      '/admin', // staff only
    ]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(404);
    }
    const events = await page.request.get(`/api/runs/${RUN}/events`);
    expect(events.status()).toBe(404);
    // Signed out entirely: pages bounce to sign-in, APIs refuse.
    expect((await request.get(`/api/runs/${RUN}/events`)).status()).toBe(401);
    expect((await request.get(`/api/v1/runs/${RUN}`)).status()).toBe(401);
    // An artifact link must carry a valid signature for that exact key.
    expect(
      (
        await request.get(
          `/api/artifacts/runs/${RUN}/careful-first-timer/trace.zip?exp=9999999999&sig=forged`,
        )
      ).status(),
    ).toBe(403);
    await ownerCtx.close();
  });
});

test('invite a teammate who then sees the workspace', async ({ page, browser }) => {
  await page.goto('/settings/team');
  const email = `mate-${Date.now()}@example.com`;
  await page.getByLabel(/Teammate.s email/).fill(email);
  await page.getByRole('button', { name: 'Create invite link' }).click();
  const link = (await page.getByLabel('Invite link').textContent())!.trim();
  const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const mate = await ctx.newPage();
  await mate.goto(new URL(link).pathname.replace(/^/, ''));
  await mate.getByRole('link', { name: 'Create an account' }).click();
  await mate.getByLabel('Your name').fill('Mate');
  await mate.getByLabel('Email').fill(email);
  await mate.getByLabel('Password').fill('mate-long-password');
  await mate.getByRole('button', { name: 'Create account' }).click();
  await expect(mate).toHaveURL(/\/invite\//);
  await mate.getByRole('button', { name: 'Accept the invite' }).click();
  await expect(mate).toHaveURL(/\/runs$/);
  await expect(mate.getByRole('link', { name: RUN })).toBeVisible();
  await ctx.close();
});

test('domains: add one and see how to verify it; an unverified domain is refused when starting a run', async ({
  page,
}) => {
  await page.goto('/settings/domains');
  await page.getByLabel('Domain', { exact: true }).fill('https://app.acme-unverified.test/path');
  await page.getByRole('button', { name: 'Add domain' }).click();
  const card = page.getByRole('article', { name: 'app.acme-unverified.test' });
  await expect(card).toContainText('_hallway.app.acme-unverified.test');
  await expect(card).toContainText(/hallway-verify-[0-9a-f]{24}/);
  await page.goto('/runs/new');
  await page.getByLabel('Start URL', { exact: true }).fill('https://app.acme-unverified.test/');
  await page.getByLabel('Goal', { exact: true }).fill('Sign up');
  await page.getByRole('button', { name: 'Start run' }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText(
    'Not a verified domain for this workspace: app.acme-unverified.test',
  );
});
