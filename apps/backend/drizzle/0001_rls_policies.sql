-- Row-Level Security: tenant isolation for business-owned tables (ARCH §6, DATABASE.md §2).
--
-- Each policy restricts visibility and writes to rows whose business_id equals
-- the per-connection session variable `app.current_business_id`, set via
-- set_config(..., is_local => true) inside the request transaction
-- (DatabaseService.runInTenantScope). The default is DENY: with no scope set,
-- the predicate is NULL, so no rows match and inserts are rejected by WITH CHECK.
--
-- NULLIF(..., '') is essential, not cosmetic: once a custom GUC has been set on
-- a (pooled) connection, its reset value becomes '' (empty string), NOT NULL —
-- a PostgreSQL quirk. Casting ''::uuid would raise 22P02 on the next unscoped
-- query. Coercing '' to NULL keeps "no scope" a clean default-deny.
--
-- RLS binds to the application's NON-superuser role (app_user, NOBYPASSRLS).
-- FORCE additionally applies it to the table owner. Superusers always bypass —
-- which is why the app must never connect as one.
--
-- Scope of THIS slice (M0.2a): the business-owned tables created so far. The
-- `businesses` table (public-read + owner-write) and user-scoped auth tables
-- get their policies alongside the HTTP tenancy/auth paths in M0.2b/M0.2c.

ALTER TABLE "memberships" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "memberships" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "memberships"
  FOR ALL
  USING ("business_id" = nullif(current_setting('app.current_business_id', true), '')::uuid)
  WITH CHECK ("business_id" = nullif(current_setting('app.current_business_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "business_settings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "business_settings" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "business_settings"
  FOR ALL
  USING ("business_id" = nullif(current_setting('app.current_business_id', true), '')::uuid)
  WITH CHECK ("business_id" = nullif(current_setting('app.current_business_id', true), '')::uuid);--> statement-breakpoint

ALTER TABLE "team_invitations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "team_invitations" FORCE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "tenant_isolation" ON "team_invitations"
  FOR ALL
  USING ("business_id" = nullif(current_setting('app.current_business_id', true), '')::uuid)
  WITH CHECK ("business_id" = nullif(current_setting('app.current_business_id', true), '')::uuid);
