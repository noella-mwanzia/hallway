import { defineConfig, mergeConfig } from 'vitest/config';

/**
 * Shared Vitest config. Resolves workspace packages to their TypeScript source
 * (the `source` export condition), so tests never depend on a stale build.
 */
export function hallwayVitest(overrides = {}) {
  return mergeConfig(
    defineConfig({
      resolve: { conditions: ['source'] },
      ssr: { resolve: { conditions: ['source'] } },
      test: {
        passWithNoTests: true,
        include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
      },
    }),
    overrides,
  );
}
