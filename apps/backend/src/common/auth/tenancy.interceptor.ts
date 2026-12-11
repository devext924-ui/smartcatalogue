import { type CallHandler, type ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { type Observable, firstValueFrom, from } from 'rxjs';
import { DatabaseService } from '../database/database.service';
import type { RequestWithPrincipal } from './principal';

/**
 * Runs the route handler inside a tenant-scoped transaction, so every query the
 * handler makes is RLS-filtered to the request's business (the "query scoping +
 * RLS" walls engaged automatically). Pairs with RolesGuard, which has already
 * authorized the caller for this business.
 */
@Injectable()
export class TenancyInterceptor implements NestInterceptor {
  constructor(private readonly database: DatabaseService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<RequestWithPrincipal>();
    const businessId = request.businessId ?? request.params.businessId;
    const userId = request.principal?.userId;

    if (!businessId || !userId) {
      return next.handle();
    }

    return from(
      this.database.runInTenantScope({ userId, businessId }, () => firstValueFrom(next.handle())),
    );
  }
}
