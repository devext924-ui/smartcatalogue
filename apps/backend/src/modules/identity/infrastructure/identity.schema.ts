import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { userRole } from '../../../common/database/enums';
import { businesses } from '../../business/infrastructure/business.schema';

/**
 * Identity & Access context tables (DATABASE.md §3).
 *
 * Note (deviation from DATABASE.md): email/phone are `text` with case-insensitive
 * handling done in the application (stored lowercased) rather than the `citext`
 * extension, to avoid managing a DB extension in this slice. Uniqueness is
 * enforced by unique constraints below.
 *
 * The customer-can-never-be-admin invariant is representable here: a `customer`
 * holds NO membership row, so any tenant-scoped (RLS) query yields nothing.
 */
export const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  phoneE164: text('phone_e164').unique(),
  email: text('email').unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  phoneVerified: boolean('phone_verified').notNull().default(false),
  passwordHash: text('password_hash'),
  displayName: text('display_name'),
  avatarUrl: text('avatar_url'),
  city: text('city'),
  locale: text('locale').notNull().default('en-IN'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
});

export const oauthIdentities = pgTable(
  'oauth_identities',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: text('provider').notNull(),
    providerUid: text('provider_uid').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique('uq_oauth_provider_uid').on(t.provider, t.providerUid)],
);

/**
 * A user's role is PER business (multi-tenant membership). A `customer` has no
 * row here. `business_id` is the RLS tenant key for this table.
 */
export const memberships = pgTable(
  'memberships',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id, { onDelete: 'cascade' }),
    role: userRole('role').notNull(),
    permissions: jsonb('permissions').notNull().default({}),
    status: text('status').notNull().default('active'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique('uq_membership_user_business').on(t.userId, t.businessId),
    // Only business-scoped roles belong here; global roles never get a membership.
    check('ck_membership_role', sql`${t.role} in ('owner', 'manager', 'staff')`),
    index('ix_memberships_business_role').on(t.businessId, t.role),
    index('ix_memberships_user').on(t.userId),
  ],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    deviceLabel: text('device_label'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('ix_refresh_tokens_user_family').on(t.userId, t.familyId),
    index('ix_refresh_tokens_hash').on(t.tokenHash),
  ],
);

export const otpChallenges = pgTable('otp_challenges', {
  id: uuid('id').primaryKey(),
  phoneE164: text('phone_e164'),
  email: text('email'),
  codeHash: text('code_hash').notNull(),
  attempts: smallint('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  consumedAt: timestamp('consumed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const teamInvitations = pgTable('team_invitations', {
  id: uuid('id').primaryKey(),
  businessId: uuid('business_id')
    .notNull()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  invitedBy: uuid('invited_by')
    .notNull()
    .references(() => users.id),
  email: text('email'),
  phoneE164: text('phone_e164'),
  role: userRole('role').notNull(),
  tokenHash: text('token_hash').notNull(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
