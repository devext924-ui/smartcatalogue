import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

export interface MigrateOptions {
  /** Owner/superuser connection used to create tables, roles and policies. */
  adminUrl: string;
  /** Name of the non-superuser, RLS-subject role the application connects as. */
  appRole: string;
  /** Password to (re)set for the application role. */
  appPassword: string;
  /** Absolute path to the generated Drizzle migrations folder. */
  migrationsFolder: string;
}

const ROLE_PATTERN = /^[a-z_][a-z0-9_]*$/;

/**
 * Applies the database migrations and provisions the least-privilege app role.
 *
 * The application connects as a NON-superuser role so RLS policies actually
 * apply to it (a superuser or table owner bypasses RLS — the single most
 * common reason RLS "doesn't work"). Migrations run as the owner; the app role
 * gets only DML + schema USAGE, and `NOBYPASSRLS`.
 *
 * Steps: ensure role → set default privileges → run migrations (tables + RLS)
 * → grant on resulting tables. Idempotent and safe to re-run.
 */
export async function runMigrations(opts: MigrateOptions): Promise<void> {
  if (!ROLE_PATTERN.test(opts.appRole)) {
    throw new Error(`Invalid application role name: "${opts.appRole}"`);
  }
  const password = opts.appPassword.replace(/'/g, "''");
  const admin = postgres(opts.adminUrl, { max: 1, onnotice: () => undefined });

  try {
    await admin.unsafe(`DO $do$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${opts.appRole}') THEN
    CREATE ROLE ${opts.appRole} LOGIN PASSWORD '${password}'
      NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  ELSE
    ALTER ROLE ${opts.appRole} LOGIN PASSWORD '${password}' NOSUPERUSER NOBYPASSRLS;
  END IF;
END
$do$;`);

    await admin.unsafe(`GRANT USAGE ON SCHEMA public TO ${opts.appRole};`);
    await admin.unsafe(
      `ALTER DEFAULT PRIVILEGES IN SCHEMA public
         GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${opts.appRole};`,
    );

    const db = drizzle(admin);
    await migrate(db, { migrationsFolder: opts.migrationsFolder });

    await admin.unsafe(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${opts.appRole};`,
    );
  } finally {
    await admin.end({ timeout: 5 });
  }
}
