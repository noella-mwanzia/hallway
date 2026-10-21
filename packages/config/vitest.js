import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';

const networkGuard = fileURLToPath(new URL('./network-guard.js', import.meta.url));
const tmpSetup = fileURLToPath(new URL('./vitest-tmp.js', import.meta.url));

/**
 * Shared Vitest config. Resolves workspace packages to their TypeScript source
 * (the `source` export condition), so tests never depend on a stale build.
 * Every run loads the Rule 1 network guard (no outbound connections except localhost).
 */
export function hallwayVitest(overrides = {}) {
  return mergeConfig(
    defineConfig({
      resolve: { conditions: ['@hallway/source'] },
      ssr: { resolve: { conditions: ['@hallway/source'] } },
      test: {
        passWithNoTests: true,
        setupFiles: [networkGuard],
        globalSetup: [tmpSetup],
        // Setup hooks start browsers, servers and PGlite (WASM); slow under full parallel load.
        hookTimeout: 60_000,
        include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
      },
    }),
    overrides,
  );
}
