import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { DatabaseService } from '../../src/common/database/database.service';
import type { Database } from '../../src/common/database/database.types';
import * as schema from '../../src/common/database/schema';
import { businesses, memberships, users } from '../../src/common/database/schema';
import { uuidv7 } from '../../src/common/ids/uuid';

export interface CheckResult {
  name: string;
  ok: boolean;
  detail?: string;
}

/**
 * Proves tenant isolation is enforced at the DATABASE layer (RLS) — the third
 * wall of the tenancy model. Seeds two tenants as a superuser (which bypasses
 * RLS), then performs every read/write as the non-superuser app_user through
 * DatabaseService, asserting the policies hold.
 */
export async function runRlsChecks(appUrl: string, adminUrl: string): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  const record = (name: string, ok: boolean, detail?: string): void => {
    results.push(detail === undefined ? { name, ok } : { name, ok, detail });
  };

  const adminClient = postgres(adminUrl, { max: 1, onnotice: () => undefined });
  const appClient = postgres(appUrl, { max: 2, prepare: false, onnotice: () => undefined });
  const adminDb = drizzle(adminClient, { schema });
  const appDb = drizzle(appClient, { schema }) as Database;
  const database = new DatabaseService(appDb);

  const userA = uuidv7();
  const bizA = uuidv7();
  const bizB = uuidv7();

  try {
    // --- Seed as superuser (RLS bypassed), so both tenants exist. ---
    await adminDb.insert(users).values({
      id: userA,
      email: 'owner-a@example.test',
      displayName: 'Owner A',
    });
    await adminDb.insert(businesses).values([
      { id: bizA, slug: 'biz-a', name: 'Business A', createdBy: userA },
      { id: bizB, slug: 'biz-b', name: 'Business B', createdBy: userA },
    ]);
    await adminDb
      .insert(memberships)
      .values({ id: uuidv7(), userId: userA, businessId: bizA, role: 'owner' });

    // 1. Within tenant A, exactly A's own membership is visible.
    const inA = await database.runInTenantScope({ businessId: bizA }, async () =>
      database.db.select().from(memberships),
    );
    record(
      'scope A sees exactly its own membership',
      inA.length === 1 && inA[0]?.businessId === bizA,
      `rows=${inA.length}`,
    );

    // 2. Within tenant B, tenant A's membership is invisible.
    const inB = await database.runInTenantScope({ businessId: bizB }, async () =>
      database.db.select().from(memberships),
    );
    record("scope B cannot see tenant A's membership", inB.length === 0, `rows=${inB.length}`);

    // 3. With NO tenant scope set, RLS denies everything (default-deny).
    const noScope = await appDb.select().from(memberships);
    record('no tenant scope => 0 rows (default-deny)', noScope.length === 0, `rows=${noScope.length}`);

    // 4. WITH CHECK rejects inserting a row owned by another tenant.
    let blocked = false;
    try {
      await database.runInTenantScope({ businessId: bizA }, async () =>
        database.db
          .insert(memberships)
          .values({ id: uuidv7(), userId: userA, businessId: bizB, role: 'staff' }),
      );
    } catch {
      blocked = true;
    }
    record('WITH CHECK blocks cross-tenant INSERT', blocked);

    // 5. A write WITHIN the active tenant succeeds and stays isolated.
    await database.runInTenantScope({ businessId: bizB }, async () =>
      database.db
        .insert(memberships)
        .values({ id: uuidv7(), userId: userA, businessId: bizB, role: 'owner' }),
    );
    const inBAfter = await database.runInTenantScope({ businessId: bizB }, async () =>
      database.db.select().from(memberships),
    );
    const inAAfter = await database.runInTenantScope({ businessId: bizA }, async () =>
      database.db.select().from(memberships),
    );
    record(
      'in-tenant INSERT succeeds, visible only in its scope',
      inBAfter.length === 1 && inBAfter[0]?.businessId === bizB,
      `B rows=${inBAfter.length}`,
    );
    record(
      "tenant A unaffected by tenant B's write",
      inAAfter.length === 1 && inAAfter[0]?.businessId === bizA,
      `A rows=${inAAfter.length}`,
    );
  } finally {
    await appClient.end({ timeout: 5 });
    await adminClient.end({ timeout: 5 });
  }

  return results;
}
