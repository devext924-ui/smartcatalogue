import { type CanActivate, type ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { TokenService } from '../../modules/identity/application/token.service';
import { ErrorCode } from '../http/error-codes';
import type { RequestWithPrincipal } from './principal';

const BEARER_PREFIX = 'Bearer ';

/**
 * Authenticates the request from its `Authorization: Bearer <jwt>` header and
 * attaches the {@link Principal}. Rejects (401) a missing, malformed, or invalid
 * token. Authentication only — authorization is RolesGuard's job.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly tokens: TokenService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const header = request.headers.authorization;
    if (!header || !header.startsWith(BEARER_PREFIX)) {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHENTICATED,
        message: 'A bearer access token is required.',
      });
    }

    const token = header.slice(BEARER_PREFIX.length).trim();
    try {
      const claims = await this.tokens.verifyAccessToken(token);
      request.principal = { userId: claims.userId, tokenId: claims.tokenId };
      return true;
    } catch {
      throw new UnauthorizedException({
        code: ErrorCode.UNAUTHENTICATED,
        message: 'The access token is invalid or has expired.',
      });
    }
  }
}
