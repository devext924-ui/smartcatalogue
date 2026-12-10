import { AsyncLocalStorage } from 'node:async_hooks';
import type { ExtractTablesWithRelations } from 'drizzle-orm';
import type { PostgresJsTransaction } from 'drizzle-orm/postgres-js';
import type * as schema from './schema';
import type { Database } from './database.types';

/** A Drizzle transaction handle bound to a single tenant-scoped connection. */
export type DatabaseTx = PostgresJsTransaction<
  typeof schema,
  ExtractTablesWithRelations<typeof schema>
>;

/** Any query handle — the root client, or a tenant-scoped transaction. */
export type DbClient = Database | DatabaseTx;

/**
 * Per-request store. When a request runs inside a tenant scope, `tx` is the
 * transaction on whose connection the RLS session variables
 * (`app.current_user_id`, `app.current_business_id`) have been set, so every
 * query made through it is tenant-isolated at the database layer.
 */
export interface TenantStore {
  tx: DatabaseTx;
  userId?: string;
  businessId?: string;
}

export const tenantStorage = new AsyncLocalStorage<TenantStore>();
