import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccessService } from '../../modules/identity/application/access.service';
import { ErrorCode } from '../http/error-codes';
import type { RequestWithPrincipal } from './principal';
import { type BusinessRole, ROLES_KEY } from './roles.decorator';

/**
 * Authorizes a request against the business-scoped roles declared by @Roles.
 *
 * Resolves the caller's membership in the route's `:businessId` (through the
 * RLS-scoped AccessService) and checks it against the required roles. A caller
 * with no membership — every `customer`, and any user acting on a business they
 * don't belong to — is rejected with 403. Runs after JwtAuthGuard.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<BusinessRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<RequestWithPrincipal>();
    if (!request.principal) {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHENTICATED,
        message: 'Authentication is required.',
      });
    }

    const businessId = request.params.businessId;
    if (!businessId) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'This route requires a business scope.',
      });
    }

    const role = await this.access.resolveRole(request.principal.userId, businessId);
    if (role === null || !required.includes(role as BusinessRole)) {
      throw new ForbiddenException({
        code: ErrorCode.FORBIDDEN,
        message: 'You do not have access to this business resource.',
      });
    }

    request.businessId = businessId;
    request.membershipRole = role;
    return true;
  }
}
