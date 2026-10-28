import { hallwayVitest } from '@hallway/config/vitest';

// Most tests drive a real Chromium; a single click can take seconds under full parallel load.
export default hallwayVitest({ test: { testTimeout: 30_000 } });
