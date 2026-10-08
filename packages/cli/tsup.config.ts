import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/bin.ts', 'src/api.ts'],
  format: ['esm'],
  target: 'node22',
  sourcemap: true,
  clean: true,
});
