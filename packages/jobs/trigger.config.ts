import { playwright } from '@trigger.dev/build/extensions/playwright';
import { defineConfig } from '@trigger.dev/sdk';

// Written for deployment but never deployed from this repo (no accounts; decision 011).
// The owner fills in TRIGGER_PROJECT_REF and deploys with `npx trigger.dev@latest deploy`.
export default defineConfig({
  project: process.env.TRIGGER_PROJECT_REF ?? 'proj_hallway_placeholder',
  dirs: ['./src/trigger'],
  maxDuration: 15 * 60,
  build: {
    extensions: [playwright({ browsers: ['chromium'], headless: true })],
  },
});
