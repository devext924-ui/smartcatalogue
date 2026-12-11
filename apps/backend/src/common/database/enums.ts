import { pgEnum } from 'drizzle-orm/pg-core';

/**
 * Shared PostgreSQL enum types (DATABASE.md §1). Defined centrally so every
 * module references the same type. Only the enums needed by the Identity &
 * Business contexts are defined in this slice (M0.2a); catalogue/feed/etc.
 * enums arrive with their contexts.
 */
export const userRole = pgEnum('user_role', [
  'super_admin',
  'owner',
  'manager',
  'staff',
  'customer',
]);

export const businessStatus = pgEnum('business_status', ['draft', 'active', 'suspended']);

export const verificationStatus = pgEnum('verification_status', [
  'unverified',
  'pending',
  'verified',
  'rejected',
]);
