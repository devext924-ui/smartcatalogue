import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { businessStatus, verificationStatus } from '../../../common/database/enums';
import { users } from '../../identity/infrastructure/identity.schema';

/**
 * Business context tables (DATABASE.md §4).
 *
 * `slug` anchors the permanent QR (FR-QR-1) and is immutable once set.
 * Money/contact/address/hours are JSONB for flexibility; `followers_count` is a
 * denormalised counter (Redis hot-path, reconciled by a worker).
 */
export const businesses = pgTable(
  'businesses',
  {
    id: uuid('id').primaryKey(),
    slug: text('slug').notNull().unique(),
    name: text('name').notNull(),
    category: text('category'),
    description: text('description'),
    logoUrl: text('logo_url'),
    coverUrl: text('cover_url'),
    status: businessStatus('status').notNull().default('draft'),
    verification: verificationStatus('verification').notNull().default('unverified'),
    defaultCurrency: char('default_currency', { length: 3 }).notNull().default('INR'),
    defaultLocale: text('default_locale').notNull().default('en-IN'),
    contact: jsonb('contact').notNull().default({}),
    address: jsonb('address'),
    hours: jsonb('hours'),
    followersCount: bigint('followers_count', { mode: 'number' }).notNull().default(0),
    // plan_tier becomes an enum with the Billing context; text for now.
    planTier: text('plan_tier').notNull().default('free'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
  },
  (t) => [
    index('ix_businesses_status')
      .on(t.status)
      .where(sql`${t.deletedAt} is null`),
  ],
);

/** One-to-one settings row per business (DATABASE.md §4). */
export const businessSettings = pgTable('business_settings', {
  businessId: uuid('business_id')
    .primaryKey()
    .references(() => businesses.id, { onDelete: 'cascade' }),
  autopostDefaults: jsonb('autopost_defaults').notNull().default({}),
  notificationPolicy: jsonb('notification_policy').notNull().default({}),
  branding: jsonb('branding').notNull().default({}),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});
