/**
 * CLI migration runner: `pnpm --filter @smartcatalogue/backend db:migrate`.
 *
 * Reads the owner connection from DATABASE_ADMIN_URL (falls back to
 * DATABASE_URL) and derives the application role + password from DATABASE_URL.
 */
import { existsSync } from 'node:fs';
import path from 'node:path';
import { runMigrations } from '../common/database/migrate';

async function main(): Promise<void> {
  // process.loadEnvFile exists on Node >= 20.12; degrade gracefully on older
  // runtimes (the env can still be provided via the shell or `node --env-file`).
  if (existsSync('.env') && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile('.env');
  }

  const appUrl = process.env.DATABASE_URL;
  const adminUrl = process.env.DATABASE_ADMIN_URL ?? appUrl;
  if (!appUrl || !adminUrl) {
    throw new Error('DATABASE_URL (and ideally DATABASE_ADMIN_URL) must be set.');
  }

  const parsed = new URL(appUrl);
  const appRole = parsed.username;
  const appPassword = decodeURIComponent(parsed.password);

  await runMigrations({
    adminUrl,
    appRole,
    appPassword,
    migrationsFolder: path.resolve(process.cwd(), 'drizzle'),
  });

  console.log(`Migrations applied; application role "${appRole}" provisioned.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
