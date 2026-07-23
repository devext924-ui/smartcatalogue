# SmartCatalogue AI — Database Design

> **Phase:** 5 of 10 — Database
> **Status:** DRAFT — awaiting stakeholder approval
> **Depends on:** [ARCHITECTURE.md](ARCHITECTURE.md) (approved) — PostgreSQL (Aurora) primary, shared-schema multi-tenancy, RLS defense-in-depth
> **Scope:** MVP tables across the 12 bounded contexts. P2/FUT tables are noted as seams, not fully specified.

---

## 1. Design conventions (apply to every table)

These are decided once and enforced everywhere — consistency is a scalability feature.

| Convention | Choice | Why |
|---|---|---|
| **Primary keys** | `UUID` generated as **UUIDv7** (time-ordered) | Globally unique (shard/replica-safe), safe to expose in URLs/deep links, **time-ordered → B-tree index locality** (avoids random-UUID write amplification), no central sequence bottleneck |
| **Tenant key** | `business_id UUID NOT NULL` on every business-owned row | The spine of multi-tenancy + RLS (ARCH §6) |
| **Timestamps** | `created_at`, `updated_at` as `timestamptz` (UTC) | Global-ready (D8); `updated_at` via trigger |
| **Soft delete** | `deleted_at timestamptz NULL` (partial indexes exclude deleted) | Matches PRD "archive over hard-delete"; recoverable. **Hard delete reserved for consent/right-to-be-forgotten** |
| **Money** | `amount_minor BIGINT` + `currency CHAR(3)` (ISO-4217) | Never float; multi-currency-ready (NFR-19) |
| **Flexible fields** | `JSONB` (specs, post blocks, settings, payloads) with GIN where queried | Relational integrity + document flexibility in one store (ADR-04) |
| **Enums** | Postgres `ENUM` for stable sets; lookup tables for evolving sets | Type safety; lookup tables where values change without a migration |
| **Naming** | `snake_case`, plural tables, `fk_`/`ix_`/`uq_` prefixes | Predictable |
| **Counters** | denormalized `*_count` columns, hot-path in Redis, reconciled by workers | Read-heavy (D1) — never `COUNT(*)` a million-row table on read |
| **Audit** | append-only `audit_logs`; no in-place history on business tables | NFR-14 |

**Enums defined up front:**
`user_role` (super_admin, owner, manager, staff, customer) · `business_status` (draft, active, suspended) · `verification_status` (unverified, pending, verified, rejected) · `product_status` (draft, active, archived) · `offer_type` (percent, flat, price_drop, festival) · `offer_scope` (store, category, collection, product) · `post_status` (draft, scheduled, published, archived) · `post_type` (standard, product, offer, announcement) · `notification_channel` (in_app, push, email, whatsapp) · `notification_audience` (everyone, followers, category_followers, vip, none) · `delivery_status` (queued, sent, delivered, opened, clicked, failed, suppressed) · `consent_scope` (crm, push, email, whatsapp) · `plan_tier` (free, starter, growth, business, enterprise) · `moderation_action` (hide, delete, mute, ban, pin, dismiss) · `report_status` (open, actioned, dismissed).

---

## 2. Row-Level Security model (the third wall — ARCH §6)

The app sets two session GUCs per request after authenticating: `app.current_user_id` and `app.current_business_id` (the active tenant scope). RLS policies use them so a bug in feature code still cannot cross tenants.

```sql
-- Reusable pattern on every business-owned table:
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_isolation ON products
  USING (business_id = current_setting('app.current_business_id')::uuid);

-- Customer-readable public data uses a separate permissive policy scoped to published rows:
CREATE POLICY public_read_published ON products
  FOR SELECT
  USING (status = 'active' AND deleted_at IS NULL);
```

- **Admin/write paths** run under a role where `tenant_isolation` applies (must match active business).
- **Customer/public read paths** run under a role that sees only published, non-deleted rows across businesses (for discovery), never private tenant data (CRM, analytics, drafts).
- The connection pooler resets GUCs between checkouts to prevent leakage.

---

## 3. Context: Identity & Access

```sql
CREATE TABLE users (
  id              UUID PRIMARY KEY,               -- UUIDv7
  phone_e164      TEXT UNIQUE,                    -- nullable (email-only accounts)
  email           CITEXT UNIQUE,                  -- case-insensitive
  email_verified  BOOLEAN NOT NULL DEFAULT false,
  phone_verified  BOOLEAN NOT NULL DEFAULT false,
  password_hash   TEXT,                           -- Argon2id; null for OAuth/OTP-only
  display_name    TEXT,
  avatar_url      TEXT,
  city            TEXT,
  locale          TEXT NOT NULL DEFAULT 'en-IN',
  status          TEXT NOT NULL DEFAULT 'active', -- active, suspended, deleted
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);

CREATE TABLE oauth_identities (            -- Google etc.
  id            UUID PRIMARY KEY,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider      TEXT NOT NULL,             -- 'google'
  provider_uid  TEXT NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_uid)
);

-- A user's role is PER business (multi-tenant membership). Customer role is implicit (no membership row).
CREATE TABLE memberships (
  id           UUID PRIMARY KEY,
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id  UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  role         user_role NOT NULL,        -- owner | manager | staff
  permissions  JSONB NOT NULL DEFAULT '{}',   -- P2 granular overrides
  status       TEXT NOT NULL DEFAULT 'active',
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, business_id)
);

CREATE TABLE refresh_tokens (             -- rotation + reuse detection
  id            UUID PRIMARY KEY,
  user_id       UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id     UUID NOT NULL,            -- rotate within a family; reuse revokes family
  token_hash    TEXT NOT NULL,           -- store hash only
  device_label  TEXT,
  expires_at    timestamptz NOT NULL,
  revoked_at    timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE otp_challenges (
  id           UUID PRIMARY KEY,
  phone_e164   TEXT,
  email        CITEXT,
  code_hash    TEXT NOT NULL,
  attempts     SMALLINT NOT NULL DEFAULT 0,
  expires_at   timestamptz NOT NULL,
  consumed_at  timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE team_invitations (
  id           UUID PRIMARY KEY,
  business_id  UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  invited_by   UUID NOT NULL REFERENCES users(id),
  email        CITEXT, phone_e164 TEXT,
  role         user_role NOT NULL,
  token_hash   TEXT NOT NULL,
  accepted_at  timestamptz, expires_at timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
```
**Indexes:** `users(phone_e164)`, `users(email)`, `memberships(business_id, role)`, `memberships(user_id)`, `refresh_tokens(user_id, family_id)`, `refresh_tokens(token_hash)`, `otp_challenges(phone_e164) WHERE consumed_at IS NULL`.
**Security note:** only hashes stored for passwords/tokens/OTP; the **customer invariant** (US-AUTH-5) is representable at the data layer — a `CUSTOMER` simply has *no* membership row, so any tenant-scoped query yields nothing.

---

## 4. Context: Business

```sql
CREATE TABLE businesses (
  id             UUID PRIMARY KEY,
  slug           CITEXT UNIQUE NOT NULL,          -- stable public handle (drives QR URL)
  name           TEXT NOT NULL,
  category       TEXT,                            -- lookup-driven
  description     TEXT,
  logo_url        TEXT, cover_url TEXT,
  status          business_status NOT NULL DEFAULT 'draft',
  verification    verification_status NOT NULL DEFAULT 'unverified',
  default_currency CHAR(3) NOT NULL DEFAULT 'INR',
  default_locale  TEXT NOT NULL DEFAULT 'en-IN',
  contact         JSONB NOT NULL DEFAULT '{}',    -- phone, whatsapp, email, website, socials, map
  address         JSONB,                          -- structured; multi-location => locations table (P2)
  hours           JSONB,
  followers_count BIGINT NOT NULL DEFAULT 0,      -- denormalized (Redis hot path)
  plan_tier       plan_tier NOT NULL DEFAULT 'free',
  created_by      UUID NOT NULL REFERENCES users(id),
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  deleted_at      timestamptz
);

CREATE TABLE business_settings (
  business_id     UUID PRIMARY KEY REFERENCES businesses(id) ON DELETE CASCADE,
  autopost_defaults JSONB NOT NULL DEFAULT '{}',  -- auto-post on product/offer?
  notification_policy JSONB NOT NULL DEFAULT '{}',-- caps, default channels
  branding        JSONB NOT NULL DEFAULT '{}',
  updated_at      timestamptz NOT NULL DEFAULT now()
);
```
`businesses.slug` is immutable once set (it anchors the **permanent QR**, FR-QR-1). **Indexes:** `businesses(slug)`, `businesses(status) WHERE deleted_at IS NULL`, GIN on `contact`/`address` if searched.

---

## 5. Context: Catalogue (categories, collections, products, media, offers)

```sql
CREATE TABLE categories (
  id           UUID PRIMARY KEY,
  business_id  UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  parent_id    UUID REFERENCES categories(id) ON DELETE SET NULL,
  name         TEXT NOT NULL,
  sort_order   INT NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  UNIQUE (business_id, parent_id, name)
);

CREATE TABLE collections (
  id           UUID PRIMARY KEY,
  business_id  UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  description  TEXT,
  cover_url    TEXT,
  sort_order   INT NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);

CREATE TABLE products (
  id            UUID PRIMARY KEY,
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  category_id   UUID REFERENCES categories(id) ON DELETE SET NULL,
  title         TEXT NOT NULL,
  description   TEXT,
  sku           TEXT,
  price_minor   BIGINT,                           -- MRP
  discount_minor BIGINT,                          -- effective/discounted price
  currency      CHAR(3) NOT NULL DEFAULT 'INR',
  specs         JSONB NOT NULL DEFAULT '[]',      -- ordered [{key,value}]
  tags          TEXT[] NOT NULL DEFAULT '{}',
  is_featured   BOOLEAN NOT NULL DEFAULT false,
  is_trending   BOOLEAN NOT NULL DEFAULT false,
  is_new        BOOLEAN NOT NULL DEFAULT false,
  is_bestseller BOOLEAN NOT NULL DEFAULT false,
  status        product_status NOT NULL DEFAULT 'draft',
  views_count   BIGINT NOT NULL DEFAULT 0,
  search_tsv    tsvector,                         -- generated: title+description+tags
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz,
  CONSTRAINT discount_le_price CHECK (discount_minor IS NULL OR price_minor IS NULL OR discount_minor <= price_minor),
  UNIQUE (business_id, sku)
);

CREATE TABLE product_media (
  id           UUID PRIMARY KEY,
  product_id   UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  business_id  UUID NOT NULL,                     -- denormalized for RLS/index
  kind         TEXT NOT NULL,                     -- image | video | pdf
  url          TEXT NOT NULL,
  thumbnail_url TEXT,
  is_primary   BOOLEAN NOT NULL DEFAULT false,
  sort_order   INT NOT NULL DEFAULT 0,
  meta         JSONB,                             -- dimensions, duration, size, processing status
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE collection_products (      -- M:N
  collection_id UUID NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  product_id    UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  business_id   UUID NOT NULL,
  sort_order    INT NOT NULL DEFAULT 0,
  PRIMARY KEY (collection_id, product_id)
);

CREATE TABLE offers (
  id           UUID PRIMARY KEY,
  business_id  UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  type         offer_type NOT NULL,
  value_minor  BIGINT,                            -- flat amount or price-drop target
  percent      NUMERIC(5,2),                      -- for percent type
  scope        offer_scope NOT NULL,
  scope_ref_id UUID,                              -- category/collection/product id per scope
  banner_url   TEXT,
  starts_at    timestamptz NOT NULL,
  ends_at      timestamptz NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz,
  CONSTRAINT valid_window CHECK (ends_at > starts_at)
);
```
**Indexes (tenant-leading):** `products(business_id, status, created_at DESC)`, `products(business_id, category_id)`, GIN `products USING gin(search_tsv)`, GIN `products USING gin(tags)`, partial flag indexes e.g. `products(business_id) WHERE is_featured AND status='active'`, `product_media(product_id, sort_order)`, `offers(business_id, ends_at)`, `collection_products(business_id, collection_id, sort_order)`.
**`search_tsv`** is a generated column feeding US-SEARCH-1/2 (Postgres FTS + `pg_trgm` for typo tolerance) before we adopt Meilisearch for global search.

---

## 6. Context: QR & Linking

```sql
CREATE TABLE qr_codes (
  id           UUID PRIMARY KEY,
  business_id  UUID NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
  target_url   TEXT NOT NULL,                     -- stable, derived from slug — NEVER changes
  created_at   timestamptz NOT NULL DEFAULT now()
);

-- High-volume; partitioned by month (see §14)
CREATE TABLE scan_events (
  id           UUID,
  business_id  UUID NOT NULL,
  user_id      UUID,                              -- null if anonymous/pre-install
  source       TEXT,                              -- campaign tag (P2)
  had_app      BOOLEAN,                           -- installed vs deferred
  city         TEXT,                              -- consented coarse location only
  occurred_at  timestamptz NOT NULL DEFAULT now()
) PARTITION BY RANGE (occurred_at);
```
`qr_codes.target_url` is write-once. Deferred deep-link install matching (Branch / Install Referrer, ADR-09) reconciles a pre-install `scan_event` to the `user_id` post-install.

---

## 7. Context: Feed

```sql
CREATE TABLE posts (
  id            UUID PRIMARY KEY,
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  author_id     UUID NOT NULL REFERENCES users(id),
  type          post_type NOT NULL DEFAULT 'standard',
  title         TEXT,
  body          TEXT,
  blocks        JSONB NOT NULL DEFAULT '[]',      -- ordered content blocks (media/link/cta)
  status        post_status NOT NULL DEFAULT 'draft',
  is_pinned     BOOLEAN NOT NULL DEFAULT false,
  scheduled_at  timestamptz,
  published_at  timestamptz,
  likes_count   BIGINT NOT NULL DEFAULT 0,
  comments_count BIGINT NOT NULL DEFAULT 0,
  shares_count  BIGINT NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);

CREATE TABLE post_entities (            -- attached product/collection/offer
  post_id      UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  business_id  UUID NOT NULL,
  entity_type  TEXT NOT NULL,           -- product | collection | offer
  entity_id    UUID NOT NULL,
  sort_order   INT NOT NULL DEFAULT 0,
  PRIMARY KEY (post_id, entity_type, entity_id)
);

CREATE TABLE post_likes (               -- also serves as idempotency (one like per user)
  post_id    UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id UUID NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE post_comments (
  id          UUID PRIMARY KEY,
  post_id     UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  business_id UUID NOT NULL,
  user_id     UUID NOT NULL REFERENCES users(id),
  body        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'visible',  -- visible | hidden | deleted
  created_at  timestamptz NOT NULL DEFAULT now(),
  deleted_at  timestamptz
);

CREATE TABLE post_bookmarks (
  post_id UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE content_reports (          -- feed + community share one queue
  id           UUID PRIMARY KEY,
  business_id  UUID NOT NULL,
  target_type  TEXT NOT NULL,           -- post | comment | community_post | reply
  target_id    UUID NOT NULL,
  reporter_id  UUID NOT NULL REFERENCES users(id),
  reason       TEXT,
  status       report_status NOT NULL DEFAULT 'open',
  resolved_by  UUID, resolved_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now()
);
```
**Indexes:** `posts(business_id, status, is_pinned DESC, published_at DESC)` (business feed), `posts(status, scheduled_at) WHERE status='scheduled'` (scheduler pickup), `post_comments(post_id, created_at)`, `post_likes(user_id)`, `content_reports(business_id, status)`.
Engagement counts live in Redis on the hot path; `post_likes` PK gives **idempotent like** (US-FEED-4) and reconciliation truth.

---

## 8. Context: Follow (social graph)

```sql
CREATE TABLE follows (
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, business_id)
);
```
Composite PK makes follow **idempotent** (US-FOLLOW-1). Two access patterns → two indexes: PK covers "who does this user follow" (home feed); add `follows(business_id, created_at)` for "followers of this business" (targeting + CRM + growth analytics). Following is the **consent primitive** — it seeds `crm_contacts` + default `consents`.

---

## 9. Context: Community

```sql
CREATE TABLE community_threads (
  id UUID PRIMARY KEY, business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES users(id),
  title TEXT, body TEXT, is_pinned BOOLEAN NOT NULL DEFAULT false,
  is_announcement BOOLEAN NOT NULL DEFAULT false,  -- P2 announcement channel
  replies_count BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'visible',
  created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE TABLE community_replies (
  id UUID PRIMARY KEY, thread_id UUID NOT NULL REFERENCES community_threads(id) ON DELETE CASCADE,
  business_id UUID NOT NULL, author_id UUID NOT NULL REFERENCES users(id),
  body TEXT, media JSONB, mentions UUID[] NOT NULL DEFAULT '{}',
  likes_count BIGINT NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'visible',
  created_at timestamptz NOT NULL DEFAULT now(), deleted_at timestamptz
);
CREATE TABLE community_reactions (
  reply_id UUID NOT NULL REFERENCES community_replies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL, kind TEXT NOT NULL DEFAULT 'like',
  PRIMARY KEY (reply_id, user_id)
);
CREATE TABLE moderation_actions (       -- mutes, bans, and audit of mod ops
  id UUID PRIMARY KEY, business_id UUID NOT NULL,
  actor_id UUID NOT NULL REFERENCES users(id),
  target_user_id UUID, target_type TEXT, target_id UUID,
  action moderation_action NOT NULL,
  expires_at timestamptz,               -- for time-boxed mute
  reason TEXT, created_at timestamptz NOT NULL DEFAULT now()
);
```
A **ban** = a live `moderation_actions(action='ban')` row for `(business_id, target_user_id)`; the API checks it before accepting community writes (US-COMM-2). **Index:** `moderation_actions(business_id, target_user_id, action) WHERE expires_at IS NULL OR expires_at > now()`.

---

## 10. Context: CRM & Consent

```sql
CREATE TABLE crm_contacts (
  id            UUID PRIMARY KEY,
  business_id   UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id       UUID REFERENCES users(id) ON DELETE SET NULL,  -- linked customer
  name TEXT, phone_e164 TEXT, email CITEXT, city TEXT,
  is_vip        BOOLEAN NOT NULL DEFAULT false,
  first_seen_at timestamptz, last_visit_at timestamptz,
  visit_count   BIGINT NOT NULL DEFAULT 0,
  fav_categories UUID[] NOT NULL DEFAULT '{}',
  attributes    JSONB NOT NULL DEFAULT '{}',   -- derived/enriched
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (business_id, user_id)
);

CREATE TABLE consents (                 -- explicit, revocable, auditable (NFR-15, US-CRM-2)
  id           UUID PRIMARY KEY,
  user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id  UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  scope        consent_scope NOT NULL,   -- crm | push | email | whatsapp
  granted      BOOLEAN NOT NULL,
  source       TEXT,                     -- 'follow', 'settings', etc.
  changed_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, business_id, scope)
);

CREATE TABLE favourites (               -- wishlist (feeds CRM w/ consent)
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  business_id UUID NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE inquiries (                -- quotation requests (US-CUST-6); commerce seam
  id UUID PRIMARY KEY, business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id), product_id UUID REFERENCES products(id),
  message TEXT, status TEXT NOT NULL DEFAULT 'new',  -- new|seen|responded|closed
  contact JSONB, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE segments (
  id UUID PRIMARY KEY, business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  name TEXT NOT NULL, definition JSONB,   -- manual now; rule-based P2
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE contact_segments (
  contact_id UUID NOT NULL REFERENCES crm_contacts(id) ON DELETE CASCADE,
  segment_id UUID NOT NULL REFERENCES segments(id) ON DELETE CASCADE,
  PRIMARY KEY (contact_id, segment_id)
);
```
**Consent gate is data-enforced:** notification fan-out (below) joins on `consents(granted=true)` for the channel; **no consent row ⇒ no send** (US-NOTIF-4). Right-to-be-forgotten hard-deletes `crm_contacts` + related rows and anonymizes references.

---

## 11. Context: Notifications

```sql
CREATE TABLE notification_preferences (   -- per user, per business, per channel
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  channel notification_channel NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, business_id, channel)
);

CREATE TABLE notifications (              -- the "send" (campaign/trigger), one per admin action
  id UUID PRIMARY KEY,
  business_id UUID NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES users(id),
  audience notification_audience NOT NULL,
  channels notification_channel[] NOT NULL,
  source_type TEXT, source_id UUID,       -- post | offer | product | standalone
  title TEXT, body TEXT, payload JSONB,   -- deep-link target etc.
  scheduled_at timestamptz,
  status TEXT NOT NULL DEFAULT 'queued',   -- queued|processing|sent|failed
  est_reach INT,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- High-volume fan-out ledger; partitioned by month (§14)
CREATE TABLE notification_deliveries (
  id UUID,
  notification_id UUID NOT NULL,
  business_id UUID NOT NULL,
  user_id UUID NOT NULL,
  channel notification_channel NOT NULL,
  status delivery_status NOT NULL DEFAULT 'queued',
  provider_message_id TEXT,
  error TEXT,
  dedup_key TEXT,                          -- (notification_id,user_id,channel) => idempotent send
  queued_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz, delivered_at timestamptz, opened_at timestamptz, clicked_at timestamptz
) PARTITION BY RANGE (queued_at);

CREATE TABLE device_tokens (              -- FCM push targets
  id UUID PRIMARY KEY, user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  fcm_token TEXT NOT NULL, platform TEXT, last_seen_at timestamptz,
  UNIQUE (fcm_token)
);
CREATE TABLE whatsapp_templates (         -- approved templates only (US-NOTIF-6)
  id UUID PRIMARY KEY, business_id UUID, name TEXT NOT NULL,
  waba_template_id TEXT, status TEXT, locale TEXT, created_at timestamptz NOT NULL DEFAULT now()
);
```
**Fan-out flow at the data layer:** worker reads `notifications` → resolves audience (query `follows`/`crm_contacts`/segments) → **inner-joins `notification_preferences` (enabled) and `consents` (granted) per channel** → applies plan-limit counters → writes `notification_deliveries` rows with a unique `dedup_key` (guarantees no double-send on retry) → dispatches → updates delivery status from provider callbacks → emits open/click events to Analytics.
**Unique index** on `notification_deliveries(dedup_key)` per partition enforces idempotency (US-NOTIF-1). **Index:** `notification_deliveries(notification_id, status)`, `notification_preferences(user_id, business_id)`.

---

## 12. Context: Analytics

```sql
-- Raw event firehose (append-only), partitioned by day/month (§14). Written by workers, not request path.
CREATE TABLE events (
  id UUID,
  business_id UUID,
  user_id UUID,
  type TEXT NOT NULL,          -- profile_view, product_view, post_like, notif_open, scan, ...
  entity_type TEXT, entity_id UUID,
  props JSONB,
  occurred_at timestamptz NOT NULL DEFAULT now()
) PARTITION BY RANGE (occurred_at);

-- Pre-aggregated rollups powering the dashboard fast (US-ANALYTICS-1)
CREATE TABLE daily_metrics (
  business_id UUID NOT NULL,
  day DATE NOT NULL,
  metric TEXT NOT NULL,        -- profile_views, catalogue_views, followers, likes, notif_open_rate...
  value BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (business_id, day, metric)
);
```
Dashboards read `daily_metrics` (tiny, indexed) — **never** the raw `events` table (D1). At scale, `events` moves to **ClickHouse** (ADR-08) and Postgres keeps only the rollups. This is the seam that keeps analytics off the OLTP database.

---

## 13. Context: Billing & Platform

```sql
CREATE TABLE plans (
  tier plan_tier PRIMARY KEY,
  limits JSONB NOT NULL,        -- {products:50, wa_sends_month:500, seats:2, remove_branding:false,...}
  price_minor BIGINT, currency CHAR(3)
);
CREATE TABLE subscriptions (
  id UUID PRIMARY KEY, business_id UUID NOT NULL UNIQUE REFERENCES businesses(id) ON DELETE CASCADE,
  tier plan_tier NOT NULL, status TEXT NOT NULL,     -- active|past_due|canceled
  provider TEXT, provider_ref TEXT,                  -- razorpay/stripe subscription id
  current_period_end timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE usage_counters (   -- enforce limits server-side (US-BILLING-1)
  business_id UUID NOT NULL, period DATE NOT NULL, metric TEXT NOT NULL,
  value BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (business_id, period, metric)
);
CREATE TABLE audit_logs (       -- append-only (NFR-14)
  id UUID PRIMARY KEY, business_id UUID, actor_id UUID,
  action TEXT NOT NULL, target_type TEXT, target_id UUID,
  data JSONB, ip INET, created_at timestamptz NOT NULL DEFAULT now()
) PARTITION BY RANGE (created_at);
CREATE TABLE feature_flags (
  key TEXT PRIMARY KEY, enabled BOOLEAN NOT NULL DEFAULT false,
  rollout JSONB,               -- % / allowlist / per-tier
  updated_at timestamptz NOT NULL DEFAULT now()
);
```
`plans.limits` as JSONB lets us tune tiers without migrations; enforcement reads `usage_counters` vs `plans.limits` before allowing an action, blocking with an upgrade prompt (never dropping data).

---

## 14. Partitioning, indexing & performance strategy

**Declarative range partitioning (by time)** on the four firehose/ledger tables — they grow unboundedly and are queried by recent window: `events`, `notification_deliveries`, `scan_events`, `audit_logs`. Monthly partitions, auto-created by a maintenance job, old partitions detached/archived to cold storage (S3) per retention policy. This keeps indexes small and enables cheap drops instead of mass `DELETE`.

**Indexing principles:**
- Tenant-leading composite indexes (`business_id` first) so every tenant-scoped query is index-local.
- Partial indexes excluding `deleted_at IS NOT NULL` and scoped to `status='active'/'published'` for the hot read paths.
- GIN for `tsvector` (search), `tags`/array columns, and queried JSONB.
- Covering indexes for the two hottest reads: business feed and home feed.

**Connection management:** PgBouncer (transaction pooling) in front of Aurora; app resets RLS GUCs per checkout. Read replicas serve public browse/search/analytics reads; primary handles writes.

**Denormalized counters** (`followers_count`, `likes_count`, …): incremented in Redis on the hot path, flushed to Postgres by a worker, and reconciled nightly from source-of-truth tables (`follows`, `post_likes`).

---

## 15. Migration & data lifecycle

- **Tooling:** versioned, forward-only migrations (e.g., Prisma Migrate / node-pg-migrate) in CI; every migration reviewed; **expand→migrate→contract** for zero-downtime schema changes.
- **RLS & policies** are part of migrations, tested by the RBAC negative-test suite (US-NFR-CI-1).
- **Retention:** raw `events`/deliveries hot for N months then archived; consent revocation & account deletion trigger a documented erase/anonymize routine (DPDP/GDPR, NFR-15).
- **Seed/reference data:** `plans`, category taxonomy, WhatsApp template registry, feature flags.

---

## 16. Core ERD (catalogue + engagement slice)

```mermaid
erDiagram
    businesses ||--o{ memberships : has
    users ||--o{ memberships : holds
    businesses ||--o{ products : owns
    businesses ||--o{ categories : owns
    businesses ||--o{ collections : owns
    categories ||--o{ products : classifies
    collections ||--o{ collection_products : groups
    products ||--o{ collection_products : in
    products ||--o{ product_media : has
    businesses ||--o{ offers : runs
    businesses ||--|| qr_codes : has
    users ||--o{ follows : follows
    businesses ||--o{ follows : followed_by
    businesses ||--o{ posts : publishes
    posts ||--o{ post_entities : attaches
    posts ||--o{ post_likes : liked
    posts ||--o{ post_comments : commented
    businesses ||--o{ crm_contacts : tracks
    users ||--o{ consents : grants
    businesses ||--o{ notifications : sends
    notifications ||--o{ notification_deliveries : fans_out
    users ||--o{ notification_preferences : sets
```

---

## 17. Traceability & Next Phase

- Each context's tables realize its Phase-4 bounded context; foreign keys stay **within** a context (cross-context links are by ID + events, preserving extraction seams, ARCH §5).
- These tables become the resources and payloads in **Phase 6 — API Design** (REST/contract per module, pagination, error model, versioning).

**This document is the approval gate.** On approval I proceed to **Phase 6 — API Design**, and not before.

---

*End of Phase 5 — Database Design (Draft v0.1).*
