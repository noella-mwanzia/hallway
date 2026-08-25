import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * Shared flat config. Packages call `config()` and may append their own blocks.
 *
 * Rule 1 (CONTRIBUTING.md): `@anthropic-ai/sdk` may only be imported by the
 * LiveModel file. Everything else talks to models through `ModelClient`.
 */
export const LIVE_MODEL_FILE = 'src/model/live-model.ts';

export const noAnthropicSdk = {
  'no-restricted-imports': [
    'error',
    {
      paths: [
        {
          name: '@anthropic-ai/sdk',
          message:
            'Rule 1: only packages/agent/src/model/live-model.ts may import @anthropic-ai/sdk. Use ModelClient.',
        },
      ],
      patterns: [
        {
          group: ['@anthropic-ai/sdk/*'],
          message:
            'Rule 1: only packages/agent/src/model/live-model.ts may import @anthropic-ai/sdk. Use ModelClient.',
        },
      ],
    },
  ],
};

export function config(...extra) {
  return tseslint.config(
    {
      ignores: [
        'dist/**',
        '.next/**',
        '.turbo/**',
        'coverage/**',
        'next-env.d.ts',
        '.hallway/**',
        // tsup writes and deletes this next to its config while building in parallel with lint.
        '**/*.bundled_*.mjs',
      ],
    },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
      languageOptions: {
        globals: { ...globals.node },
      },
      rules: {
        ...noAnthropicSdk,
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/consistent-type-imports': 'error',
      },
    },
    ...extra,
  );
}

export default config();
