import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DRIZZLE, type Database } from './database.types';
import { type TenantStore, tenantStorage } from './tenant-context';

export interface TenantScope {
  userId?: string;
  businessId?: string;
}

/**
 * The query gateway for the whole app.
 *
 * - `db` returns the tenant-scoped transaction when inside {@link runInTenantScope},
 *   otherwise the root client. Feature repositories always read `db` so they are
 *   automatically tenant-isolated when a scope is active.
 * - `runInTenantScope` opens a transaction, sets the Postgres RLS session
 *   variables on that connection via `set_config(..., is_local = true)` (i.e.
 *   `SET LOCAL`, scoped to the transaction), and runs the work inside the
 *   AsyncLocalStorage context so nested calls see the same connection.
 *
 * This is the third wall of the defense-in-depth tenancy model (ARCH §6):
 * app RBAC → query scoping → **RLS**. Even a buggy query can't cross tenants,
 * because the database refuses rows whose `business_id` ≠ the GUC.
 */
@Injectable()
export class DatabaseService {
  constructor(@Inject(DRIZZLE) private readonly rootDb: Database) {}

  /**
   * The active query handle: the tenant-scoped transaction if a scope is active,
   * else the root client. Typed as `Database` for ergonomic query building — a
   * transaction exposes the identical query surface at runtime.
   */
  get db(): Database {
    return tenantStorage.getStore()?.tx ?? this.rootDb;
  }

  /** The root client, bypassing any active tenant scope. Use only for
   *  genuinely cross-tenant/non-tenant work (auth lookups, platform admin). */
  get root(): Database {
    return this.rootDb;
  }

  /**
   * Runs `fn` inside a transaction whose connection carries the given tenant
   * identity as Postgres session variables, so RLS applies to every query made
   * through {@link db} within it. Commits on success, rolls back on throw.
   */
  async runInTenantScope<T>(scope: TenantScope, fn: () => Promise<T>): Promise<T> {
    return this.rootDb.transaction(async (tx) => {
      if (scope.userId !== undefined) {
        await tx.execute(sql`select set_config('app.current_user_id', ${scope.userId}, true)`);
      }
      if (scope.businessId !== undefined) {
        await tx.execute(
          sql`select set_config('app.current_business_id', ${scope.businessId}, true)`,
        );
      }
      const store: TenantStore = {
        tx,
        ...(scope.userId !== undefined ? { userId: scope.userId } : {}),
        ...(scope.businessId !== undefined ? { businessId: scope.businessId } : {}),
      };
      return tenantStorage.run(store, fn);
    });
  }

  /** Simple connectivity probe for readiness checks. */
  async ping(): Promise<boolean> {
    const rows = await this.rootDb.execute(sql`select 1 as ok`);
    return rows.length > 0;
  }
}
