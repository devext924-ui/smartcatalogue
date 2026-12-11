import { SetMetadata } from '@nestjs/common';

/** Business-scoped roles that may hold a membership (never 'customer'). */
export type BusinessRole = 'owner' | 'manager' | 'staff';

export const ROLES_KEY = 'smartcatalogue:roles';

/**
 * Declares the business-scoped roles allowed to invoke a route. Enforced by
 * RolesGuard, which resolves the caller's membership in the route's business.
 * A `customer` never holds a membership, so they can never satisfy @Roles — the
 * structural guarantee that consumers can't reach admin capabilities.
 */
export const Roles = (...roles: BusinessRole[]): MethodDecorator & ClassDecorator =>
  SetMetadata(ROLES_KEY, roles);
