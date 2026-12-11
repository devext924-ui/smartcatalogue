import { Module } from '@nestjs/common';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { TenancyInterceptor } from '../../common/auth/tenancy.interceptor';
import { IdentityModule } from '../identity/identity.module';
import { MembersService } from './application/members.service';
import { MembersController } from './interface/members.controller';

/**
 * Business context. Imports IdentityModule for the auth guards' dependencies
 * (TokenService for authn, AccessService for authz). The guards and interceptor
 * are registered here so Nest can resolve them for @UseGuards/@UseInterceptors.
 */
@Module({
  imports: [IdentityModule],
  controllers: [MembersController],
  providers: [MembersService, JwtAuthGuard, RolesGuard, TenancyInterceptor],
})
export class BusinessModule {}
