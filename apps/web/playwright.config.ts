import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
export const DEMO_PORT = 4110;
// A fresh PGlite database and artifact folder for every e2e run, seeded with the example run.
const dir = process.env.HALLWAY_E2E_DIR ?? mkdtempSync(join(tmpdir(), 'hallway-web-e2e-'));
process.env.HALLWAY_E2E_DIR = dir;

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [
    // Signs in once as the seeded demo owner; every other test reuses that session.
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      dependencies: ['setup'],
      testIgnore: /auth\.setup\.ts/,
      use: { ...devices['Desktop Chrome'], storageState: join(dir, 'auth.json') },
    },
  ],
  webServer: [
    {
      command: `pnpm --dir ../.. db:seed && NEXT_TELEMETRY_DISABLED=1 node node_modules/next/dist/bin/next start --port ${PORT}`,
      url: `http://localhost:${PORT}/runs`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        HALLWAY_ALLOW_LOCAL_TARGETS: '1',
        HALLWAY_ADMIN_EMAILS: 'demo@hallway.test',
        DATABASE_URL: join(dir, 'db'),
        ARTIFACTS_DIR: join(dir, 'artifacts'),
        HALLWAY_RUNS_DIR: join(dir, 'runs'),
        HALLWAY_WEB_URL: `http://localhost:${PORT}`,
      },
    },
    {
      // The app under test for runs started from the UI.
      command: `NEXT_TELEMETRY_DISABLED=1 node ../demo-buggy/node_modules/next/dist/bin/next start ../demo-buggy --port ${DEMO_PORT}`,
      url: `http://localhost:${DEMO_PORT}/`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
