import { ForbiddenException, type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { JwtAuthGuard } from '../../src/common/auth/jwt-auth.guard';
import type { RequestWithPrincipal } from '../../src/common/auth/principal';
import type { BusinessRole } from '../../src/common/auth/roles.decorator';
import { RolesGuard } from '../../src/common/auth/roles.guard';
import { DatabaseService } from '../../src/common/database/database.service';
import type { Database } from '../../src/common/database/database.types';
import * as schema from '../../src/common/database/schema';
import { businesses, memberships, users } from '../../src/common/database/schema';
import { uuidv7 } from '../../src/common/ids/uuid';
import { AccessService } from '../../src/modules/identity/application/access.service';
import { TokenService } from '../../src/modules/identity/application/token.service';
import type { CheckResult } from './rls.int';

function contextFor(request: RequestWithPrincipal): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => () => undefined,
    getClass: () => class {},
  } as unknown as ExecutionContext;
}

function reflectorReturning(roles: BusinessRole[] | undefined): Reflector {
  return { getAllAndOverride: () => roles } as unknown as Reflector;
}

function adminRequest(userId: string, businessId: string): RequestWithPrincipal {
  return {
    principal: { userId, tokenId: 't' },
    params: { businessId },
    headers: {},
  } as unknown as RequestWithPrincipal;
}

/**
 * The RBAC / tenancy negative-test suite (the M0.2 security gate): a customer
 * and any cross-tenant actor are denied admin access, enforced through the real
 * RolesGuard + AccessService against RLS-backed membership data.
 */
export async function runRbacChecks(appUrl: string, adminUrl: string): Promise<CheckResult[]> {
  const results: CheckResult[] = [];
  const record = (name: string, ok: boolean, detail?: string): void => {
    results.push(detail === undefined ? { name, ok } : { name, ok, detail });
  };

  const adminClient = postgres(adminUrl, { max: 1, onnotice: () => undefined });
  const appClient = postgres(appUrl, { max: 4, prepare: false, onnotice: () => undefined });
  const adminDb = drizzle(adminClient, { schema });
  const appDb = drizzle(appClient, { schema }) as Database;
  const access = new AccessService(new DatabaseService(appDb));
  const tokens = new TokenService({
    secret: 'rbac-int-access-secret-at-least-32-chars!!',
    issuer: 'smartcatalogue-rbac-int',
    ttlSeconds: 900,
  });

  const ownerA = uuidv7();
  const managerA = uuidv7();
  const customer = uuidv7();
  const ownerB = uuidv7();
  const bizA = uuidv7();
  const bizB = uuidv7();

  const canActivateRoles = async (
    required: BusinessRole[],
    request: RequestWithPrincipal,
  ): Promise<{ allowed: boolean; forbidden: boolean }> => {
    const guard = new RolesGuard(reflectorReturning(required), access);
    try {
      return { allowed: await guard.canActivate(contextFor(request)), forbidden: false };
    } catch (error) {
      return { allowed: false, forbidden: error instanceof ForbiddenException };
    }
  };

  try {
    // Seed as superuser (bypasses RLS).
    await adminDb.insert(users).values([
      { id: ownerA, email: 'owner-a@ex.test' },
      { id: managerA, email: 'manager-a@ex.test' },
      { id: customer, email: 'customer@ex.test' },
      { id: ownerB, email: 'owner-b@ex.test' },
    ]);
    await adminDb.insert(businesses).values([
      { id: bizA, slug: 'rbac-a', name: 'A', createdBy: ownerA },
      { id: bizB, slug: 'rbac-b', name: 'B', createdBy: ownerB },
    ]);
    await adminDb.insert(memberships).values([
      { id: uuidv7(), userId: ownerA, businessId: bizA, role: 'owner' },
      { id: uuidv7(), userId: managerA, businessId: bizA, role: 'manager' },
      { id: uuidv7(), userId: ownerB, businessId: bizB, role: 'owner' },
    ]);

    // 1. Owner of A reaches an owner/manager route on A.
    const r1 = await canActivateRoles(['owner', 'manager'], adminRequest(ownerA, bizA));
    record('owner of A is allowed on A (owner|manager route)', r1.allowed);

    // 2. Manager of A is denied an owner-only route (role granularity).
    const r2 = await canActivateRoles(['owner'], adminRequest(managerA, bizA));
    record('manager of A is denied on an owner-only route', r2.forbidden);

    // 3. Manager of A is allowed on an owner|manager route.
    const r3 = await canActivateRoles(['owner', 'manager'], adminRequest(managerA, bizA));
    record('manager of A is allowed on an owner|manager route', r3.allowed);

    // 4. A customer (no membership anywhere) is denied.
    const r4 = await canActivateRoles(['owner', 'manager', 'staff'], adminRequest(customer, bizA));
    record('customer (no membership) is denied (403)', r4.forbidden);

    // 5. Owner of B is denied on A (cross-tenant).
    const r5 = await canActivateRoles(['owner', 'manager'], adminRequest(ownerB, bizA));
    record("owner of B is denied on A's admin route (cross-tenant)", r5.forbidden);

    // 6. Owner of A is denied on B (cross-tenant, other direction).
    const r6 = await canActivateRoles(['owner'], adminRequest(ownerA, bizB));
    record("owner of A is denied on B's admin route (cross-tenant)", r6.forbidden);

    // 7. A route with no @Roles is not role-restricted (guard passes through).
    const r7 = await canActivateRoles([], adminRequest(customer, bizA));
    record('route without @Roles is not role-gated', r7.allowed);

    // --- JwtAuthGuard (authentication) ---
    const jwtGuard = new JwtAuthGuard(tokens);
    const signed = await tokens.signAccessToken(ownerA);

    const validReq = { headers: { authorization: `Bearer ${signed.token}` } } as unknown as RequestWithPrincipal;
    const validOk = await jwtGuard.canActivate(contextFor(validReq));
    record('valid bearer token authenticates', validOk && validReq.principal?.userId === ownerA);

    let missingRejected = false;
    try {
      await jwtGuard.canActivate(contextFor({ headers: {} } as unknown as RequestWithPrincipal));
    } catch (error) {
      missingRejected = error instanceof UnauthorizedException;
    }
    record('missing Authorization header => 401', missingRejected);

    let invalidRejected = false;
    try {
      const badReq = { headers: { authorization: 'Bearer not.a.jwt' } } as unknown as RequestWithPrincipal;
      await jwtGuard.canActivate(contextFor(badReq));
    } catch (error) {
      invalidRejected = error instanceof UnauthorizedException;
    }
    record('invalid bearer token => 401', invalidRejected);
  } finally {
    await appClient.end({ timeout: 5 });
    await adminClient.end({ timeout: 5 });
  }

  return results;
}
