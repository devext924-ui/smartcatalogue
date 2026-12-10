import { defineConfig } from 'drizzle-kit';

/**
 * drizzle-kit configuration. `generate` (schema → SQL) and `generate --custom`
 * (hand-written SQL, e.g. RLS policies) are offline and need no DB connection.
 * Migrations are applied by `src/scripts/db-migrate.ts`, not by drizzle-kit,
 * so the app role is provisioned in the same step.
 */
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/common/database/schema.ts',
  out: './drizzle',
});
