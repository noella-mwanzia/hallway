import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vitest/config';

const networkGuard = fileURLToPath(new URL('./network-guard.js', import.meta.url));

/**
 * Shared Vitest config. Resolves workspace packages to their TypeScript source
 * (the `source` export condition), so tests never depend on a stale build.
 * Every run loads the Rule 1 network guard (no outbound connections except localhost).
 */
export function hallwayVitest(overrides = {}) {
  return mergeConfig(
    defineConfig({
      resolve: { conditions: ['source'] },
      ssr: { resolve: { conditions: ['source'] } },
      test: {
        passWithNoTests: true,
        setupFiles: [networkGuard],
        include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
      },
    }),
    overrides,
  );
}
