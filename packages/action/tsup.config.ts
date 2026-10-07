import { defineConfig } from 'tsup';

// A GitHub Action ships one self-contained file: bundle the API client in.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node20',
  clean: true,
  noExternal: [/.*/],
});
