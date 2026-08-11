import { fileURLToPath } from 'node:url';
import { hallwayVitest } from '@hallway/config/vitest';

// Used only by network-guard.test.ts, which runs this in a child process.
export default hallwayVitest({
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: { include: ['*.fixture.ts'] },
});
