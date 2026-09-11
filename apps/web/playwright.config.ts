import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const PORT = 3100;
// A fresh PGlite database and artifact folder for every e2e run, seeded with the example run.
const dir = process.env.HALLWAY_E2E_DIR ?? mkdtempSync(join(tmpdir(), 'hallway-web-e2e-'));
process.env.HALLWAY_E2E_DIR = dir;

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${PORT}`, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm --dir ../.. db:seed && NEXT_TELEMETRY_DISABLED=1 node node_modules/next/dist/bin/next start --port ${PORT}`,
    url: `http://localhost:${PORT}/runs`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: join(dir, 'db'),
      ARTIFACTS_DIR: join(dir, 'artifacts'),
      HALLWAY_RUNS_DIR: join(dir, 'runs'),
      HALLWAY_WEB_URL: `http://localhost:${PORT}`,
    },
  },
});
