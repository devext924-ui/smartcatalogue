# SmartCatalogue AI — Feature Breakdown & Build Order

> **Phase:** 3 of 10 — Feature Breakdown
> **Status:** DRAFT — awaiting stakeholder approval
> **Depends on:** [PRD.md](PRD.md) · [USER_STORIES.md](USER_STORIES.md) (approved)
> **Scope:** MVP only (P2/FUT summarized). Logical decomposition + dependencies + **build order**. Calendar/effort scheduling is Phase 9.

---

## 1. Purpose & method

Phase 2 told us *what* users need. Phase 3 answers **"what are the actual buildable units, what depends on what, and in what order do we build them so we never block ourselves?"**

I decompose the product into **features** (`F-<GROUP>-<n>`), each traceable to user stories, and organize them into **five layers** by dependency depth:

```
Layer 0  FOUNDATION / PLATFORM   ← everything sits on this; built first
Layer 1  CORE DOMAIN            ← the business + catalogue (single-player value)
Layer 2  ENGAGEMENT LOOP        ← feed, follow, community, CRM (the flywheel content)
Layer 3  COMMUNICATION          ← notifications close the loop
Layer 4  INTELLIGENCE & OPS     ← analytics, billing, settings, platform admin
```

**Design principle driving the order:** the [engagement flywheel](PRD.md) has a hard dependency chain — *you can't send a notification about a feed post about a product before products, feed, and follow exist.* So we build **bottom-up along the critical path** (Foundation → Catalogue → Feed → Notifications), and each layer produces a **demoable increment** rather than a big-bang integration at the end.

**Legend:** Surfaces — `BE` backend · `AA` Admin app · `CA` Customer app · `WA` Web admin · `SA` Super-admin. Every feature is `BE`-anchored (one backend, PRD §7).

---

## 2. Layer 0 — Foundation / Platform capabilities

These are **not user features** — they're the shared substrate every feature reuses. Getting these right once is why the product can scale to millions without rewrites (PRD NFR-17). **Nothing in Layers 1–4 starts until its Layer-0 dependencies exist.**

| ID | Capability | Surfaces | Enables | Notes |
|---|---|---|---|---|
| **F-CORE-1** | Identity & Auth (OTP, OAuth/Google, JWT + refresh rotation, session mgmt) | BE, all clients | US-AUTH-1..3 | Token family revocation; secrets never logged |
| **F-CORE-2** | RBAC & multi-tenancy (roles, business-scope, policy engine) | BE | US-AUTH-4/5, XC-1/3 | **Authorization is a shared middleware, not per-endpoint code** |
| **F-CORE-3** | API framework (versioning, request validation, standard error contract, pagination) | BE, all clients | XC-2 | API-first, versioned (NFR-18) |
| **F-CORE-4** | Media pipeline (secure upload, signed URLs, image/video transcode, thumbnails) | BE, AA, WA | US-CAT-3/4, US-FEED-1 | Async; never blocks request (NFR-3) |
| **F-CORE-5** | Object storage + CDN delivery | BE | all media | Signed reads/writes; no public bucket write (NFR-11) |
| **F-CORE-6** | Event & analytics pipeline (event ingestion + stream) | BE | US-ANALYTICS-1, CRM enrichment, notif tracking | Everything emits events (XC-4) |
| **F-CORE-7** | Job queue, workers & scheduler (retries, DLQ, idempotency) | BE | US-NOTIF-1/7, US-FEED-3, US-CAT-7 | The async backbone (NFR-4) |
| **F-CORE-8** | Notification infrastructure (channel-abstraction: push/email/whatsapp/in-app) | BE | Epic H | Pluggable channels; WhatsApp = official Business API |
| **F-CORE-9** | Caching layer + CDN strategy (read-through cache for catalogue/feed/profile) | BE, clients | NFR-2 perf | Read-heavy workload optimization |
| **F-CORE-10** | Audit logging (who/what/when for sensitive actions) | BE, SA | NFR-14, XC-4 | Append-only |
| **F-CORE-11** | Feature flags & config service | BE, SA | Safe module rollout (NFR-17) | Gate P2/FUT modules |
| **F-CORE-12** | Observability (structured logs, metrics, tracing, alerting) | BE | NFR-20 | Error budgets |
| **F-CORE-13** | i18n / multi-currency scaffolding | BE, all clients | NFR-19 | Present at launch even if single-locale |
| **F-CORE-14** | CI/CD, environments, IaC, secrets management | infra | Phase-10 gates, US-NFR-CI-1 | RBAC negative tests gate merges |
| **F-CORE-15** | **Client shells + Design System** (Admin app shell, Customer app shell, Web admin shell, shared component library/tokens) | AA, CA, WA | every UI story | Built once, themed; drives Phase 7 |

> **Why so much "Layer 0"?** A prototype skips this and pays later with a rewrite. A product that must serve millions treats media, async fan-out, RBAC, events, and observability as **first-class shared services**. This layer is the difference between "the next Shopify" and a demo.

---

## 3. Layer 1 — Core Domain (business + catalogue)

Delivers **single-player value**: a business can build a professional catalogue and generate its QR; a customer can scan and browse — *with zero followers*. This is what beats the two-sided cold-start (PRD §17).

| ID | Feature | Surfaces | Stories | Depends on |
|---|---|---|---|---|
| **F-BIZ-1** | Business onboarding & profile (branding, contact, hours, address) | AA, WA, CA(view) | US-BIZ-1/2 | CORE-1/2/4 |
| **F-BIZ-2** | Business verification state | CA(view), SA | US-BIZ-3 | CORE-10, F-PLAT |
| **F-TEAM-1** | Team invitations & role assignment | AA, WA | US-AUTH-4 | CORE-1/2/10 |
| **F-CAT-1** | Categories & sub-categories | AA, WA | US-CAT-1 | CORE-2/3 |
| **F-CAT-2** | Collections (curation, ordering) | AA, WA | US-CAT-2 | F-CAT-1 |
| **F-CAT-3** | Product CRUD (fields, status lifecycle, flags, specs) | AA, WA, CA(view) | US-CAT-3/5/6 | CORE-2/3/4, F-CAT-1 |
| **F-CAT-4** | Product media (multi-image, video, PDF/brochure) | AA, WA, CA(view) | US-CAT-4, US-CUST-7 | CORE-4/5 |
| **F-CAT-5** | Bulk import (CSV/XLSX, mapping, validation, async commit) | WA | US-CAT-7 | F-CAT-3, CORE-7 |
| **F-OFFER-1** | Offers (types, scope, validity, banner) | AA, WA, CA(view) | US-OFFER-1 | F-CAT-3 |
| **F-QR-1** | Permanent QR generation + print assets | AA, WA | US-QR-1 | F-BIZ-1 |
| **F-QR-2** | Scan routing + **deferred deep linking** | CA, BE | US-QR-2 | F-QR-1, CA shell, CORE-6 |
| **F-SEARCH-1** | In-business search + catalogue filters/sort | CA, WA | US-SEARCH-1/2 | F-CAT-3 |
| **F-SEARCH-2** | Global search (business + product discovery) | CA | US-SEARCH-3 | F-BIZ-1, F-CAT-3, search index |

**Increment demo at end of Layer 1:** admin builds catalogue on web/app → gets permanent QR → customer scans → deep-links into the business → browses, searches, filters, downloads a brochure, taps "contact." A shippable product on its own.

---

## 4. Layer 2 — Engagement loop (feed · follow · community · CRM)

Turns a static catalogue into a living, followable presence. This is where retention comes from.

| ID | Feature | Surfaces | Stories | Depends on |
|---|---|---|---|---|
| **F-FOLLOW-1** | Follow / unfollow + follower graph (consent primitive) | CA, BE | US-FOLLOW-1 | CORE-1/2, F-BIZ-1 |
| **F-FEED-1** | Feed composer (blocks: media/text/link + attach product/collection/offer + CTA) | AA, WA | US-FEED-1 | F-CAT-3, F-OFFER-1, CORE-4 |
| **F-FEED-2** | Post lifecycle (draft / schedule / publish / pin / archive) | AA, WA, CA(view) | US-FEED-3 | F-FEED-1, CORE-7 |
| **F-FEED-3** | Auto-post from product/offer/announcement (opt-in) | AA, WA | US-FEED-2 | F-FEED-1, F-CAT-3, F-OFFER-1 |
| **F-FEED-4** | Customer engagement (like/comment/share/bookmark/report) | CA, BE | US-FEED-4 | F-FEED-2, F-FOLLOW-1, CORE-6 |
| **F-FEED-5** | Home feed aggregation (chronological, paginated) | CA | US-FEED-5 | F-FOLLOW-1, F-FEED-2, CORE-9 |
| **F-COMM-1** | Community: post/reply/react/mention/image/report | CA, BE | US-COMM-1 | F-FOLLOW-1, CORE-4/6 |
| **F-COMM-2** | Moderation (hide/delete/pin/mute/ban) + moderation queue | AA, WA, BE | US-FEED-6, US-COMM-2/3 | F-FEED-4, F-COMM-1, CORE-10 |
| **F-CRM-1** | CRM records + behavioral enrichment (consent-gated) | AA, WA, BE | US-CRM-1 | F-FOLLOW-1, CORE-6, consent |
| **F-CRM-2** | Consent management + data export/delete (customer side) | CA, BE | US-CRM-2, US-NFR-PRIV-1 | CORE-1, F-CRM-1 |
| **F-CRM-3** | VIP / segment tagging | AA, WA | US-CRM-3 | F-CRM-1 |
| **F-CUST-1** | Customer profile & privacy | CA | US-CUST-1 | CORE-1 |
| **F-CUST-2** | Favourites/wishlist, share, contact, quotation/inquiry | CA, BE | US-CUST-3/4/5/6 | F-CAT-3, F-CRM-1 |

**Increment demo at end of Layer 2:** customer follows a business → sees its posts in a home feed → likes/comments/shares → asks in community → admin moderates → CRM fills with consented, real engagement. The flywheel spins — it just isn't *pushing* customers back yet. That's Layer 3.

---

## 5. Layer 3 — Communication (notifications close the loop)

The rail that turns "content exists" into "customers come back." Built as one coherent subsystem on `F-CORE-8`.

| ID | Feature | Surfaces | Stories | Depends on |
|---|---|---|---|---|
| **F-NOTIF-1** | Audience resolution & targeting (Everyone/Followers/Category/VIP/None) | AA, WA, BE | US-NOTIF-2 | F-FOLLOW-1, F-CRM-3 |
| **F-NOTIF-2** | Async fan-out engine (queue, retries, DLQ, idempotency, plan-limit + pref checks) | BE | US-NOTIF-1/6 | CORE-7/8, F-NOTIF-4 |
| **F-NOTIF-3** | Channels: Push · Email · **WhatsApp (official API + templates)** · In-app center | BE, CA | US-NOTIF-2/3 | CORE-8, F-NOTIF-2 |
| **F-NOTIF-4** | Preferences & consent (per-channel, per-business, unsubscribe/mute) | CA, BE | US-NOTIF-4 | CORE-1, F-FOLLOW-1 |
| **F-NOTIF-5** | Delivery & engagement tracking (sent/delivered/opened/clicked) | BE | US-NOTIF-5 | CORE-6, F-NOTIF-3 |
| **F-NOTIF-6** | Scheduled notifications | AA, WA, BE | US-NOTIF-7 | F-NOTIF-2, CORE-7 |
| **F-NOTIF-7** | Trigger hooks from Feed/Offer/Product publish | AA, WA, BE | US-FEED-1, US-OFFER-1 | F-FEED-2, F-OFFER-1, F-NOTIF-2 |

**Increment demo at end of Layer 3:** admin publishes "New Summer Collection" → picks *Followers* + Push/WhatsApp/Email → fan-out honors each customer's preferences → customers get notified → tap → deep-link back into the post/product → engagement + CRM update → analytics captures open rate/CTR. **The full flywheel is now closed and observable.**

---

## 6. Layer 4 — Intelligence, Monetization & Ops

Makes the platform measurable, sellable, and operable.

| ID | Feature | Surfaces | Stories | Depends on |
|---|---|---|---|---|
| **F-ANALYTICS-1** | Core analytics dashboard (views, followers, engagement, notif open/CTR) | AA, WA | US-ANALYTICS-1 | CORE-6 (all upstream events) |
| **F-BILLING-1** | Plans, server-enforced limits & gating | BE, AA, WA | US-BILLING-1 | CORE-2/11 |
| **F-BILLING-2** | Subscribe / upgrade / downgrade (subscription payments only) | AA, WA, BE | US-BILLING-2 | F-BILLING-1, payment provider |
| **F-SET-1** | Business settings (branding, notif policy, auto-post defaults, danger zone) | AA, WA | US-SET-1 | most domain features |
| **F-PLAT-1** | Super-admin console (onboarding/verification, billing oversight, moderation, flags, audit) | SA | US-PLAT-1 | CORE-10/11, F-BILLING-1, F-COMM-2 |

> **Sequencing note:** `F-BILLING-1` (limit *enforcement*) is technically needed the moment catalogue/notifications exist (limits are checked in Layers 1–3). So limit-*enforcement hooks* ship with those features, while the **billing UI + payments** (`F-BILLING-2`) can land in Layer 4. This is called out so we don't retrofit gating later.

---

## 7. Dependency graph (critical path in bold)

```mermaid
graph TD
    subgraph L0[Layer 0 — Foundation]
      AUTH[CORE-1 Auth]
      RBAC[CORE-2 RBAC/Tenancy]
      API[CORE-3 API framework]
      MEDIA[CORE-4/5 Media+Storage+CDN]
      EVENT[CORE-6 Event pipeline]
      QUEUE[CORE-7 Queue/Scheduler]
      NOTIFINFRA[CORE-8 Notif infra]
      SHELLS[CORE-15 Client shells + Design system]
    end

    subgraph L1[Layer 1 — Core Domain]
      BIZ[Business+Team]
      CAT[Catalogue Products/Media]
      OFFER[Offers]
      QR[QR + Deep link]
      SEARCH[Search]
    end

    subgraph L2[Layer 2 — Engagement]
      FOLLOW[Follow graph]
      FEED[Feed composer+lifecycle]
      ENGAGE[Engagement+Community]
      CRM[CRM+Consent]
      HOME[Home feed]
    end

    subgraph L3[Layer 3 — Communication]
      TARGET[Targeting]
      FANOUT[Fan-out engine]
      CHANNELS[Channels Push/Email/WhatsApp/In-app]
      PREFS[Preferences]
      TRACK[Delivery tracking]
    end

    subgraph L4[Layer 4 — Intelligence & Ops]
      ANALYTICS[Analytics]
      BILLING[Billing+Limits]
      SETTINGS[Settings]
      PLAT[Super-admin]
    end

    AUTH --> RBAC --> BIZ
    API --> BIZ
    SHELLS --> BIZ
    MEDIA --> CAT
    RBAC --> CAT
    BIZ --> CAT
    CAT --> OFFER
    BIZ --> QR
    CAT --> SEARCH
    BIZ --> SEARCH

    BIZ --> FOLLOW
    CAT --> FEED
    OFFER --> FEED
    FEED --> ENGAGE
    FOLLOW --> ENGAGE
    FOLLOW --> HOME
    FEED --> HOME
    FOLLOW --> CRM
    EVENT --> CRM

    FOLLOW --> TARGET
    CRM --> TARGET
    QUEUE --> FANOUT
    NOTIFINFRA --> FANOUT
    PREFS --> FANOUT
    TARGET --> FANOUT
    FANOUT --> CHANNELS
    FEED --> TARGET
    CHANNELS --> TRACK
    EVENT --> TRACK

    EVENT --> ANALYTICS
    TRACK --> ANALYTICS
    RBAC --> BILLING
    CAT --> BILLING
    CRM --> PLAT
    BILLING --> PLAT

    %% critical path
    classDef cp fill:#1d4ed8,stroke:#1e3a8a,color:#fff;
    class AUTH,RBAC,CAT,FEED,FOLLOW,TARGET,FANOUT,CHANNELS,ANALYTICS cp;
```

**Critical path (the flywheel):** Auth/RBAC → Catalogue → Feed → Follow → Targeting → Fan-out → Channels → Analytics. Everything else parallelizes around it.

---

## 8. Build order — logical blocks (not calendar; Phase 9 does timing)

Each block is a **shippable increment** with a demo and an exit test.

| Block | Theme | Delivers (features) | Exit demo / gate |
|---|---|---|---|
| **B0** | Foundation | CORE-1..15 | Auth works; a `CUSTOMER` token is `403` on a stub admin endpoint (US-AUTH-5 harness); media uploads via signed URL; a job runs on the queue; an event lands in the pipeline; CI runs tests on every push |
| **B1** | Catalogue & QR (single-player value) | F-BIZ, F-TEAM, F-CAT-1..5, F-OFFER-1, F-QR-1/2, F-SEARCH-1/2 | Scan QR → deep-link into business → browse/search/filter → download brochure → contact. **First externally shippable build.** |
| **B2** | Engagement | F-FOLLOW-1, F-FEED-1..5, F-COMM-1/2, F-CRM-1..3, F-CUST-1/2 | Follow → home feed → like/comment/share → community + moderation → consented CRM fills |
| **B3** | Communication | F-NOTIF-1..7 (+ WhatsApp official API) | Publish post → target followers → async fan-out on 4 channels honoring prefs → deep-link back → open/CTR tracked. **Flywheel closed.** |
| **B4** | Monetize & operate | F-ANALYTICS-1, F-BILLING-1/2, F-SET-1, F-PLAT-1 | Owner sees analytics + usage vs limits, upgrades plan; super-admin verifies/moderates; limits enforced end-to-end. **MVP GA candidate.** |

> Blocks are sequential on the **critical path** but internally parallel: within B1, three sub-teams can build Catalogue (BE+clients), QR/deep-linking, and Search concurrently once B0 exists. Cross-surface parallelism (BE ↔ Admin app ↔ Customer app ↔ Web) is enabled by API-first contracts from B0.

---

## 9. Cross-cutting features present in every block

Not a phase — woven through B0–B4 and gated by Definition of Done:
- **Security** (F-CORE-2/10 + US-NFR-SEC-1): RBAC negative tests, secure upload, rate limiting, OWASP, dependency scanning.
- **Observability** (F-CORE-12): every service instrumented from day one.
- **i18n/currency** (F-CORE-13): all user-facing strings + money externalized.
- **Consent/privacy** (F-CRM-2 + US-NFR-PRIV-1): export/delete wired as data touches customers.
- **Feature flags** (F-CORE-11): every new module ships dark, enabled progressively.

---

## 10. Deferred (P2/FUT) — where they attach

Confirming NFR-17 (add without rewrite): each future module hangs off a stable seam already in the graph.

| Future module | Attaches to (seam) |
|---|---|
| Variants/stock, reviews | F-CAT-3 (product aggregate) |
| Campaign builder | F-NOTIF-1/2 (targeting + fan-out primitive already built) |
| AI search, ranked feed, AI descriptions | F-SEARCH / F-FEED-5 / F-CAT-3 (behind flags) |
| Inventory → Orders → Payments → Shipping | **New bounded context**; consumes F-CAT-3 read-model + F-CUST-2 inquiry seam. *Never mutates the catalogue aggregate.* |
| Loyalty / Affiliate / Marketplace | New contexts on F-CRM + F-FOLLOW graphs |
| iOS, Telegram/SMS channels | New client on same API (NFR-18) / new channel adapter on F-CORE-8 |

---

## 11. Traceability & Next Phase

- Every `F-*` traces up to `US-*` → `FR-*`, and forward into Phase 4 service/component design and Phase 9 tasks.
- The **layering + block order here directly informs Phase 4 architecture**: Layer 0 becomes the platform/shared-services design; the bounded contexts (Business, Catalogue, Feed, Follow, Community, CRM, Notifications, Analytics, Billing) become the module/service boundaries.

**This document is the approval gate.** On approval, I proceed to **Phase 4 — Architecture** (system architecture, service/module boundaries, the full tech-stack comparison & justification you asked for, and the scalability design), and not before.

---

*End of Phase 3 — Feature Breakdown (Draft v0.1).*
