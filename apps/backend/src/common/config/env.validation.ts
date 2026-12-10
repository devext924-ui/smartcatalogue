import { z } from 'zod';

/**
 * Runtime environment schema. Fail-fast on boot if configuration is invalid —
 * a misconfigured service should never start and serve wrong behaviour.
 *
 * Only variables the service actually reads are declared here. Datastore, cache,
 * storage and auth variables are present in .env.example but are validated in
 * their own slices (M0.2 / M0.3) as those modules are wired in, to keep each
 * slice independently bootable.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  CORS_ORIGINS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((origin) => origin.trim())
        .filter((origin) => origin.length > 0),
    ),
  LOG_LEVEL: z.enum(['error', 'warn', 'info', 'debug', 'verbose']).default('info'),

  // Application DB connection — the non-superuser, RLS-subject role.
  DATABASE_URL: z.string().url(),
  // Owner/superuser connection, used only by the migration runner. Optional at
  // app runtime (the app never connects as owner).
  DATABASE_ADMIN_URL: z.string().url().optional(),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validator passed to `@nestjs/config`. Throws a readable error listing every
 * invalid/missing variable so misconfiguration is obvious at startup.
 */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return result.data;
}
