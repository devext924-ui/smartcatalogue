import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../../../common/database/database.service';
import { memberships } from '../../identity/infrastructure/identity.schema';

export interface MemberView {
  id: string;
  userId: string;
  role: string;
  status: string;
}

/**
 * Lists a business's team members. Relies on the active tenant scope
 * (TenancyInterceptor) — the query is RLS-filtered to the current business, so
 * it is structurally impossible to read another tenant's members here.
 */
@Injectable()
export class MembersService {
  constructor(private readonly database: DatabaseService) {}

  async listForActiveBusiness(): Promise<MemberView[]> {
    return this.database.db
      .select({
        id: memberships.id,
        userId: memberships.userId,
        role: memberships.role,
        status: memberships.status,
      })
      .from(memberships);
  }
}
