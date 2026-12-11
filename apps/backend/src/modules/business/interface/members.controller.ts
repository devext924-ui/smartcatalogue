import { Controller, Get, UseGuards, UseInterceptors } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/auth/jwt-auth.guard';
import { Roles } from '../../../common/auth/roles.decorator';
import { RolesGuard } from '../../../common/auth/roles.guard';
import { TenancyInterceptor } from '../../../common/auth/tenancy.interceptor';
import { MembersService, type MemberView } from '../application/members.service';

/**
 * Admin endpoint demonstrating the full enforcement stack:
 *   JwtAuthGuard (authn) → RolesGuard (authz) → TenancyInterceptor (RLS scope).
 *
 * GET /api/v1/businesses/:businessId/members — owners & managers only.
 * A customer (no membership) or a member of another business is rejected 403.
 */
@Controller({ path: 'businesses/:businessId/members', version: '1' })
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(TenancyInterceptor)
export class MembersController {
  constructor(private readonly members: MembersService) {}

  @Get()
  @Roles('owner', 'manager')
  list(): Promise<MemberView[]> {
    return this.members.listForActiveBusiness();
  }
}
