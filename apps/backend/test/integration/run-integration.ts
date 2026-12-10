/**
 * Integration test runner (Docker-free): boots an embedded PostgreSQL cluster,
 * applies the real migrations + RLS policies, provisions the app_user role,
 * then runs the tenant-isolation checks. Exit code is non-zero on any failure
 * so it works as a CI gate. Run with `pnpm --filter @smartcatalogue/backend test:int`.
 */
import path from 'node:path';
import { runMigrations } from '../../src/common/database/migrate';
import { startEmbeddedDb } from './harness';
import { runRlsChecks } from './rls.int';

/* eslint-disable no-console */

const APP_ROLE = 'app_user';
const APP_PASSWORD = 'app_user_test_pw';

async function main(): Promise<void> {
  console.log('• Booting embedded PostgreSQL (no Docker required)…');
  const db = await startEmbeddedDb();

  try {
    const appUrl = `postgres://${APP_ROLE}:${APP_PASSWORD}@localhost:${db.port}/smartcatalogue`;

    console.log('• Applying migrations + provisioning least-privilege app_user…');
    await runMigrations({
      adminUrl: db.adminUrl,
      appRole: APP_ROLE,
      appPassword: APP_PASSWORD,
      migrationsFolder: path.resolve(process.cwd(), 'drizzle'),
    });

    console.log('• Running RLS tenant-isolation checks…\n');
    const results = await runRlsChecks(appUrl, db.adminUrl);

    let failed = 0;
    for (const result of results) {
      if (!result.ok) failed++;
      const mark = result.ok ? '✓' : '✗';
      const detail = result.detail ? `  (${result.detail})` : '';
      console.log(`  ${mark} ${result.name}${detail}`);
    }
    console.log('');

    if (failed > 0) {
      console.error(`${failed}/${results.length} RLS checks FAILED.`);
      process.exitCode = 1;
    } else {
      console.log(`All ${results.length} RLS checks passed.`);
    }
  } finally {
    await db.stop();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
