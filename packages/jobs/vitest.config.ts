import { hallwayVitest } from '@hallway/config/vitest';

// Integration tests: real PGlite, browsers and scrypt hashing; slow under full parallel load.
export default hallwayVitest({ test: { testTimeout: 30_000 } });
