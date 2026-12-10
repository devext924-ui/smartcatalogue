import { Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { DatabaseService } from '../../../common/database/database.service';
import { memberships } from '../infrastructure/identity.schema';

/**
 * Resolves a user's authorization within a business.
 *
 * The membership lookup runs inside the business's RLS scope, so it is itself
 * tenant-isolated: a user querying a business they don't belong to sees no
 * membership row and resolves to `null` (→ 403). An inactive membership also
 * resolves to `null`.
 */
@Injectable()
export class AccessService {
  constructor(private readonly database: DatabaseService) {}

  async resolveRole(userId: string, businessId: string): Promise<string | null> {
    return this.database.runInTenantScope({ businessId }, async () => {
      const rows = await this.database.db
        .select({ role: memberships.role, status: memberships.status })
        .from(memberships)
        .where(and(eq(memberships.userId, userId), eq(memberships.businessId, businessId)))
        .limit(1);
      const row = rows[0];
      if (!row || row.status !== 'active') return null;
      return row.role;
    });
  }
}
