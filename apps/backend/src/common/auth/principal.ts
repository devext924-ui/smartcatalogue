import { type ExecutionContext, UnauthorizedException, createParamDecorator } from '@nestjs/common';
import type { Request } from 'express';
import { ErrorCode } from '../http/error-codes';

/** The authenticated caller, established by JwtAuthGuard from the access token. */
export interface Principal {
  userId: string;
  tokenId: string;
}

/** Express request augmented by the auth guards/interceptor. */
export interface RequestWithPrincipal extends Request {
  principal?: Principal;
  /** The business the request is scoped to (set by RolesGuard from the route). */
  businessId?: string;
  /** The caller's role in that business (set by RolesGuard). */
  membershipRole?: string;
}

/** Injects the authenticated {@link Principal}; 401 if the route was not guarded. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): Principal => {
  const request = ctx.switchToHttp().getRequest<RequestWithPrincipal>();
  if (!request.principal) {
    throw new UnauthorizedException({
      code: ErrorCode.UNAUTHENTICATED,
      message: 'Authentication is required.',
    });
  }
  return request.principal;
});
