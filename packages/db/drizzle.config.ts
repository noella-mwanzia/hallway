import { defineConfig } from 'drizzle-kit';

// Generating migrations needs no database connection.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
});
