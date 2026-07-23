# SmartCatalogue AI — API Design

> **Phase:** 6 of 10 — API
> **Status:** DRAFT — awaiting stakeholder approval
> **Depends on:** [ARCHITECTURE.md](ARCHITECTURE.md) · [DATABASE.md](DATABASE.md) (approved)
> **Scope:** MVP endpoints across the 12 bounded contexts. One backend, four clients (Admin app, Customer app, Web admin, Super-admin).

---

## 1. API style & principles

**Decision: REST + JSON over HTTPS, described by OpenAPI 3.1** (not GraphQL).

**Why REST over GraphQL here:** our clients have well-known, stable read shapes (catalogue, feed, profile) that benefit hugely from **HTTP/CDN caching** (D1) — GraphQL's single POST endpoint defeats edge caching. REST also gives simpler per-endpoint RBAC/rate-limiting and a lower ops burden for a small team (D7). We keep the door open: a GraphQL/BFF gateway can be added later for complex client aggregations without changing the domain services. Realtime deltas go over **WebSockets** (§12), not polling.

**Principles**
- **API-first & versioned** — `OpenAPI` spec is the source of truth; clients + server generate from it; contract tests gate CI.
- **Versioned base path:** `/api/v1`. Breaking changes → `/api/v2` with a deprecation window (§13).
- **Stateless** — every request carries auth; no server session affinity (D4).
- **Consistent envelopes, consistent errors** (§3) — every endpoint, no exceptions.
- **Tenancy is explicit in the path** for admin resources (§4) — the server derives the RLS scope from it.
- **Least privilege** — every endpoint declares the role(s) allowed; enforced by a shared guard (ARCH §6).

**Route groups**
| Prefix | Audience | Auth |
|---|---|---|
| `/api/v1/auth/*` | all | public / token |
| `/api/v1/me/*` | authenticated user (customer or admin-as-person) | Bearer |
| `/api/v1/public/*` | anyone (browse, discovery, deep-link resolve) | optional Bearer |
| `/api/v1/businesses/{businessId}/*` | admin surfaces — **tenant-scoped** | Bearer + membership |
| `/api/v1/platform/*` | super-admin | Bearer + `super_admin` |
| `/api/v1/media/*` | authenticated | Bearer |
| `/api/v1/webhooks/*` | external providers | signature-verified |

---

## 2. Conventions

- **Methods:** `GET` (read, cacheable, no side-effects), `POST` (create / action), `PATCH` (partial update), `PUT` (full replace, rare), `DELETE` (archive/soft-delete; hard-delete only for privacy erasure).
- **Status codes:** `200` ok · `201` created · `202` accepted (async, e.g. fan-out/import) · `204` no content · `400` malformed · `401` unauthenticated · `403` forbidden (RBAC/tenant) · `404` not found (also for cross-tenant, to avoid leaking existence) · `409` conflict · `422` validation · `429` rate-limited · `5xx` server.
- **Pagination:** **cursor-based** (not offset — stable under writes, scales to millions). `?limit=20&cursor=<opaque>`; response returns `page.next_cursor`.
- **Filtering/sorting:** explicit whitelisted params (`?status=active&category_id=…&sort=-created_at`); never raw SQL passthrough.
- **Idempotency:** unsafe POSTs that must not double-apply (publish, send notification, subscribe/pay) accept an `Idempotency-Key` header; the server dedups for 24h.
- **Concurrency:** mutable resources return `ETag`; `PATCH`/`DELETE` may send `If-Match` for optimistic locking.
- **Rate limiting:** per-identity + per-tenant token buckets in Redis; responses carry `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`; over-limit → `429` (§15).
- **Localization:** `Accept-Language` honored; money always `{amount_minor, currency}` (never a formatted string).
- **Timestamps:** ISO-8601 UTC (`2026-07-22T10:15:30Z`).
- **IDs:** opaque UUIDv7 strings; never sequential integers exposed.
- **Tracing:** every response carries `X-Request-Id` for support/observability.

---

## 3. Standard envelopes

**Success**
```json
{
  "data": { "...": "resource or list of resources" },
  "meta": { "request_id": "req_01J...", "page": { "next_cursor": "eyJ..." } }
}
```

**Error** — one shape everywhere (clients handle errors uniformly):
```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Discount cannot exceed price.",
    "details": [
      { "field": "discount_minor", "issue": "must_be_lte_price" }
    ],
    "request_id": "req_01J..."
  }
}
```

**Canonical error codes:** `UNAUTHENTICATED`, `TOKEN_EXPIRED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_FAILED`, `CONFLICT`, `RATE_LIMITED`, `PLAN_LIMIT_EXCEEDED`, `CONSENT_REQUIRED`, `IDEMPOTENCY_REPLAY`, `INTERNAL`. Clients branch on `code`, show `message`, and (for forms) map `details[].field`.

---

## 4. Auth, RBAC & tenancy in the API

### 4.1 Tokens
- **Access token:** short-lived JWT (~15 min). Claims: `sub` (user id), `roles` (global, e.g. `customer`/`super_admin`), and per-request the server resolves **business-scoped role** from `memberships` — the JWT does **not** embed per-tenant roles (they can change/revoke mid-session).
- **Refresh token:** long-lived, rotating, stored hashed; reuse detection revokes the family (DB §3).
- Transport: `Authorization: Bearer <access>`. Refresh via `/auth/token/refresh`.

### 4.2 Tenant scope
Admin-surface routes are **path-scoped**: `/businesses/{businessId}/…`. On each such request the guard:
1. verifies the Bearer token,
2. loads the caller's `membership(businessId)` → resolves role,
3. checks the endpoint's required role,
4. sets Postgres GUCs (`app.current_user_id`, `app.current_business_id`) so **RLS** applies (defense-in-depth),
5. `403` if no membership / insufficient role; `404` if the business is outside any tenant they can see.

**The customer invariant (US-AUTH-5):** `/businesses/**` and `/platform/**` are structurally unreachable by a `customer` principal (no membership ⇒ `403`), and this is asserted by an automated **negative-test suite** that hits every admin route with a customer token expecting `403` (CI gate).

### 4.3 Auth endpoints
| Method | Path | Body / notes |
|---|---|---|
| POST | `/auth/otp/request` | `{ phone_e164 \| email }` → sends OTP (rate-limited) |
| POST | `/auth/otp/verify` | `{ phone_e164, code }` → `{ access, refresh, user }` |
| POST | `/auth/oauth/google` | `{ id_token }` → tokens |
| POST | `/auth/register/business` | creates business + owner membership (Idempotency-Key) |
| POST | `/auth/token/refresh` | `{ refresh }` → rotated tokens |
| POST | `/auth/logout` | revokes current refresh |
| POST | `/auth/logout-all` | revokes all families |
| GET | `/auth/sessions` | list active devices/sessions |

**Example — OTP verify → tokens**
```http
POST /api/v1/auth/otp/verify
{ "phone_e164": "+919876543210", "code": "482913" }
```
```json
{ "data": {
  "access": "eyJ...", "refresh": "eyJ...", "expires_in": 900,
  "user": { "id": "usr_01J...", "display_name": "Priya", "roles": ["customer"] }
}}
```

---

## 5. Current user — `/me/*` (customer + admin-as-person)

| Method | Path | Role | Purpose |
|---|---|---|---|
| GET/PATCH | `/me` | any | view/update own profile (US-CUST-1) |
| GET | `/me/businesses` | any | businesses I'm a member of + active-scope switcher |
| GET/POST/DELETE | `/me/follows` | customer | list / follow / unfollow (US-FOLLOW-1) |
| GET | `/me/feed` | customer | **home feed** aggregation, cursor-paged (US-FEED-5) |
| GET/POST/DELETE | `/me/favourites` | customer | wishlist (US-CUST-3) |
| GET/POST/DELETE | `/me/bookmarks` | customer | saved posts (US-FEED-4) |
| GET | `/me/notifications` | any | in-app notification center (US-NOTIF-3) |
| POST | `/me/notifications/{id}/read` | any | mark read |
| GET/PATCH | `/me/notification-preferences?business_id=` | customer | per-business/channel prefs (US-NOTIF-4) |
| GET/POST | `/me/consents` | customer | view/grant/revoke consent (US-CRM-2) |
| POST | `/me/devices` | any | register FCM token |
| POST | `/me/export` / `/me/delete` | any | data export / right-to-be-forgotten (NFR-15) |

**Example — follow a business (idempotent)**
```http
POST /api/v1/me/follows
{ "business_id": "biz_01J..." }
```
```json
{ "data": { "business_id": "biz_01J...", "followed_at": "2026-07-22T10:16:00Z",
  "consent_defaults_applied": ["crm","push"] } }
```
> Following seeds a `crm_contact` + default `consents` (DB §8/§10). Channel sends still require the matching consent + preference to be enabled.

---

## 6. Public / discovery — `/public/*` (browse without login)

Cacheable at the edge (Cloudflare) + Redis; served from read replicas.

| Method | Path | Purpose |
|---|---|---|
| GET | `/public/businesses/{slug}` | public business profile (US-BIZ-2) |
| GET | `/public/businesses/{slug}/catalogue` | products, filter/sort (US-SEARCH-2) |
| GET | `/public/businesses/{slug}/collections` / `/offers` / `/feed` | public views |
| GET | `/public/products/{id}` | product detail (increments view event async) |
| GET | `/public/search?q=&type=business\|product` | global search (US-SEARCH-3) |
| GET | `/public/resolve?code=` | **deep-link/QR resolve** → business + deferred-link payload (US-QR-2) |

**Example — catalogue with filters (cursor-paged)**
```http
GET /api/v1/public/businesses/rajesh-electronics/catalogue?category_id=cat_01&sort=-created_at&limit=20
```
```json
{ "data": [ { "id":"prd_01J...","title":"...","price":{"amount_minor":1299900,"currency":"INR"},
  "discount":{"amount_minor":999900,"currency":"INR"},"primary_media":"https://cdn...","flags":["new"] } ],
  "meta": { "page": { "next_cursor": "eyJ..." } } }
```

---

## 7. Admin — Business & Team `/businesses/{businessId}/*`

| Method | Path | Min role | Story |
|---|---|---|---|
| GET/PATCH | `.` (business) | manager / owner | US-BIZ-1 |
| GET/PATCH | `/settings` | owner | US-SET-1 |
| GET | `/qr` | manager | permanent QR + print assets (US-QR-1) |
| GET/POST | `/team/invitations` | owner | invite (US-AUTH-4) |
| GET | `/team/members` | manager | list |
| PATCH/DELETE | `/team/members/{userId}` | owner | change role / revoke |

---

## 8. Admin — Catalogue `/businesses/{businessId}/*`

| Method | Path | Min role | Notes |
|---|---|---|---|
| CRUD | `/categories`, `/collections` | staff/manager | US-CAT-1/2 |
| GET/POST | `/products` | staff/manager | list/create; **enforces plan product cap** → `PLAN_LIMIT_EXCEEDED` |
| GET/PATCH/DELETE | `/products/{id}` | staff/manager | DELETE = archive |
| POST | `/products/{id}/publish` | staff/manager | draft→active; **offers optional auto-post + notify** |
| POST | `/products/{id}/media` | staff/manager | attach (via signed upload, §11) |
| POST | `/products/import` | manager | async bulk import → `202` + job id (US-CAT-7) |
| CRUD | `/offers` | manager | US-OFFER-1 |

**Example — publish a product, optionally auto-post & notify (the flywheel in one call)**
```http
POST /api/v1/businesses/biz_01J/products/prd_01J/publish
Idempotency-Key: idem_7f...
{
  "auto_post": { "create": true, "caption": "Just in: Summer AC range ❄️" },
  "notify": { "audience": "followers", "channels": ["push","whatsapp"], "whatsapp_template": "new_arrival_v2" }
}
```
```json
{ "data": {
  "product": { "id": "prd_01J...", "status": "active" },
  "post": { "id": "pst_01J...", "status": "published" },
  "notification": { "id": "ntf_01J...", "status": "queued", "est_reach": 8421 }
}, "meta": { "note": "notification is processed asynchronously" } }
```
Returns `202`-style semantics for the notification: the product/post are committed synchronously; **fan-out is queued** (never inline — D2). Audience is resolved and consent/prefs filtered in the worker (§10).

---

## 9. Admin — Feed, Follow, Community `/businesses/{businessId}/*`

| Method | Path | Min role | Story |
|---|---|---|---|
| GET/POST | `/posts` | staff/manager | compose (draft/schedule) US-FEED-1 |
| PATCH/DELETE | `/posts/{id}` | staff/manager | edit / archive |
| POST | `/posts/{id}/publish` | manager | publish (+ optional notify, like §8) |
| POST | `/posts/{id}/pin` | manager | pin/unpin |
| GET | `/posts/{id}/comments` · DELETE `/comments/{id}` | staff/manager | moderate (US-FEED-6) |
| GET | `/followers` | manager | follower list/count (feeds CRM) |
| GET/POST | `/community/threads` … | staff/manager | moderate |
| POST | `/community/moderation` | manager | hide/delete/pin/mute/**ban** (US-COMM-2) |
| GET | `/moderation/queue` | manager | reported content (US-COMM-3) |

**Customer-side engagement** (on `/public` or `/me`): `POST /public/posts/{id}/like` (idempotent), `/comment`, `/share`, `POST /me/bookmarks`, `POST /public/posts/{id}/report`. Community participation under `/public/businesses/{slug}/community/*` (auth required to write; blocked if banned).

---

## 10. Admin — Notifications `/businesses/{businessId}/*`

| Method | Path | Min role | Story |
|---|---|---|---|
| POST | `/notifications` | manager | create send (audience+channels+source) → `202` (US-NOTIF-1/2) |
| GET | `/notifications` / `/{id}` | manager | list / status + delivery rollup |
| POST | `/notifications/{id}/cancel` | manager | cancel if still scheduled/queued |
| GET | `/notifications/{id}/stats` | manager | delivered/open/CTR (US-NOTIF-5) |
| GET | `/whatsapp/templates` | manager | approved templates registry |

**Fan-out contract (async):** `POST /notifications` validates (audience, channels, plan volume via `usage_counters`), persists a `notifications` row `status=queued`, emits a job, returns `202 { id, status:"queued", est_reach }`. The worker resolves audience → **inner-joins consent + preference per channel** → writes `notification_deliveries` (unique `dedup_key` ⇒ idempotent) → dispatches to FCM/SES/WhatsApp with retries/DLQ → provider webhooks (§14) update delivery status → analytics events emitted. Partial channel failure never fails the whole send.

---

## 11. Media upload (signed, direct-to-storage)

Uploads never stream through the API (D1/NFR-11). Two-step:
```http
POST /api/v1/media/uploads
{ "kind": "image", "content_type": "image/webp", "business_id": "biz_01J", "purpose": "product" }
→ 200 { "upload_url": "https://s3...signed", "asset_id": "ast_01J...", "expires_in": 300 }
```
Client `PUT`s bytes to `upload_url`, then references `asset_id` when creating the product/post. A worker validates (type/size/malware), transcodes/thumbnails, and flips `product_media.meta.status` to `ready`. Signed URLs are short-lived; buckets have no public write.

---

## 12. Realtime (WebSocket) — `/realtime`

For live deltas without polling (feed/community/in-app notifications). Authenticated WS (Bearer on connect), backed by Redis pub/sub for horizontal scale (ARCH §3.9).
- **Client subscribes** to channels it's entitled to: `user:{id}` (notifications, follows), `business:{id}:feed`, `thread:{id}`.
- **Server events:** `notification.new`, `post.published`, `post.engagement` (count deltas), `community.reply`, `moderation.applied`.
- Entitlement re-checked on subscribe (no cross-tenant channel joins). Falls back to `GET /me/notifications` if WS unavailable.

---

## 13. Platform (super-admin) `/platform/*`

`super_admin` only; every action audited.
| Method | Path | Purpose |
|---|---|---|
| GET/POST | `/businesses`, `/businesses/{id}/verify` | onboarding/verification (US-BIZ-3) |
| GET | `/moderation/queue` | platform-level content moderation |
| GET/PATCH | `/feature-flags` | progressive rollout (NFR-17) |
| GET | `/audit-logs` | audit access (NFR-14) |
| GET | `/subscriptions`, `/plans` | billing oversight |

---

## 14. Webhooks (inbound from providers) `/webhooks/*`

Signature-verified, idempotent, fast-ack (queue then process):
| Path | From | Updates |
|---|---|---|
| `/webhooks/whatsapp` | Meta WABA | delivery/read receipts → `notification_deliveries` |
| `/webhooks/email` | SES/provider | delivery/bounce/complaint → suppress + status |
| `/webhooks/payments` | Razorpay/Stripe | subscription lifecycle → `subscriptions` (US-BILLING-2) |
| `/webhooks/deeplink` | Branch (if used) | deferred-install attribution → reconcile `scan_events` |

Each verifies the provider signature, returns `200` immediately, and enqueues processing. Replays are deduped by provider event id.

---

## 15. Versioning, rate limits, deprecation

- **Versioning:** URI-versioned (`/api/v1`). Additive changes are non-breaking (clients tolerate unknown fields). Breaking → `/api/v2`, both served during a **≥90-day** deprecation window; `Deprecation` + `Sunset` headers announce EOL.
- **Rate limits (illustrative, per-tier + per-identity):** auth/OTP tightest; write endpoints moderate; public reads generous (also edge-cached). Notification volume gated by **plan** (`usage_counters` vs `plans.limits`) → `PLAN_LIMIT_EXCEEDED` with upgrade hint, not a silent drop.
- **Deprecation policy** documented in the OpenAPI spec so client teams have lead time.

---

## 16. OpenAPI, contract testing & docs

- The **OpenAPI 3.1 spec is the source of truth** (`/docs/api/openapi.yaml`, to be authored in Phase 10). Server DTOs and client SDKs (Dart for Flutter, TS for web) are generated from it.
- **Contract tests** in CI assert the running server matches the spec; a drift fails the build.
- Interactive docs (Swagger/Redoc) published per environment; auth flows documented with examples.

---

## 17. Traceability & Next Phase

- Every endpoint maps to a `US-*` story and a DB §-context; the guard/RLS mechanism (§4) realizes ARCH §6 and the DB RLS policies.
- Endpoint shapes + error model feed **Phase 7 — UI/UX** (screens consume these contracts) and **Phase 8 — Folder Structure** (module-per-context in NestJS + generated client SDKs).

**This document is the approval gate.** On approval I proceed to **Phase 7 — UI/UX Design**, and not before.

---

*End of Phase 6 — API Design (Draft v0.1).*
