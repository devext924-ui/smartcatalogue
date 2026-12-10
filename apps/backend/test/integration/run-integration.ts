/**
 * Integration test runner (Docker-free): boots an embedded PostgreSQL cluster,
 * applies the real migrations + RLS policies, provisions the app_user role,
 * then runs the tenant-isolation checks. Exit code is non-zero on any failure
 * so it works as a CI gate. Run with `pnpm --filter @smartcatalogue/backend test:int`.
 */
import path from 'node:path';
import { runMigrations } from '../../src/common/database/migrate';
import { runAuthChecks } from './auth.int';
import { startEmbeddedDb } from './harness';
import { runRbacChecks } from './rbac.int';
import { type CheckResult, runRlsChecks } from './rls.int';

/* eslint-disable no-console */

const APP_ROLE = 'app_user';
const APP_PASSWORD = 'app_user_test_pw';

async function main(): Promise<void> {
  console.log('• Booting embedded PostgreSQL (no Docker required)…');
  const db = await startEmbeddedDb();

  try {
    const appUrl = `postgres://${APP_ROLE}:${APP_PASSWORD}@localhost:${db.port}/smartcatalogue`;

    console.log('• Applying migrations + provisioning least-privilege app_user…\n');
    await runMigrations({
      adminUrl: db.adminUrl,
      appRole: APP_ROLE,
      appPassword: APP_PASSWORD,
      migrationsFolder: path.resolve(process.cwd(), 'drizzle'),
    });

    const suites: { title: string; results: CheckResult[] }[] = [
      { title: 'RLS tenant isolation', results: await runRlsChecks(appUrl, db.adminUrl) },
      { title: 'Auth (OTP, JWT, refresh rotation + reuse detection)', results: await runAuthChecks(appUrl) },
      { title: 'RBAC & tenancy (customer/cross-tenant denial)', results: await runRbacChecks(appUrl, db.adminUrl) },
    ];

    let failed = 0;
    let total = 0;
    for (const suite of suites) {
      console.log(`▶ ${suite.title}`);
      for (const result of suite.results) {
        total++;
        if (!result.ok) failed++;
        const mark = result.ok ? '✓' : '✗';
        const detail = result.detail ? `  (${result.detail})` : '';
        console.log(`  ${mark} ${result.name}${detail}`);
      }
      console.log('');
    }

    if (failed > 0) {
      console.error(`${failed}/${total} integration checks FAILED.`);
      process.exitCode = 1;
    } else {
      console.log(`All ${total} integration checks passed.`);
    }
  } finally {
    await db.stop();
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
