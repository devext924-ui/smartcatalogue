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

  // --- Auth (M0.2b) ---
  // HS256 secret for signing short-lived access tokens. Min length enforced so
  // a weak/empty secret can never reach production.
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_ISSUER: z.string().default('smartcatalogue'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900), // 15m
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  // Server-side pepper HMAC'd into stored OTP hashes, so a DB leak cannot be
  // brute-forced offline (6-digit codes are low-entropy).
  OTP_PEPPER: z.string().min(16),
  OTP_TTL_SECONDS: z.coerce.number().int().positive().default(600), // 10m
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  // In non-production, the OTP code is returned in the request response so the
  // flow is testable without an SMS/email provider. NEVER true in production.
  OTP_DEV_ECHO: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  // Google OAuth audience. Optional: the Google sign-in route 501s if unset.
  GOOGLE_OAUTH_CLIENT_ID: z.string().optional(),
}).refine((env) => !(env.NODE_ENV === 'production' && env.OTP_DEV_ECHO), {
  message: 'OTP_DEV_ECHO must not be enabled in production.',
  path: ['OTP_DEV_ECHO'],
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
