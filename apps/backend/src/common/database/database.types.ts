import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from './schema';

/** The Drizzle database/transaction handle, typed with the full schema. */
export type Database = PostgresJsDatabase<typeof schema>;

/** DI token for the root (non-tenant-scoped) Drizzle client. */
export const DRIZZLE = Symbol('DRIZZLE');
