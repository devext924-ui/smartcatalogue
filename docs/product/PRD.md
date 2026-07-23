# SmartCatalogue AI — Product Requirements Document (PRD)

> **Tagline:** One QR. One Business. Unlimited Customers.
> **Phase:** 1 of 10 — Product Requirements
> **Status:** DRAFT — awaiting stakeholder approval
> **Owner:** CTO / Product
> **Last updated:** 2026-07-22

---

## 0. Document Control

| Field | Value |
|---|---|
| Document | Product Requirements Document (PRD) |
| Version | 0.1 (Draft) |
| Scope of this doc | Product intent, users, functional & non-functional requirements, MVP scope, success metrics |
| Explicitly OUT of scope of this doc | Technology stack justification (Phase 4), Data model (Phase 5), API contracts (Phase 6), UX design (Phase 7) |
| Approval gate | This document must be approved before Phase 2 (User Stories) begins |

**Why the tech stack is not in this PRD:** A PRD is a contract about *what* and *why*. Choosing Kotlin vs Flutter or Postgres vs Mongo here would bias the requirements toward a tool instead of the user problem. The stack comparison you asked for is a first-class deliverable — it lands in **Phase 4 (Architecture)** where it belongs, so every choice can be justified against the requirements this document locks down.

---

## 1. Executive Summary

SmartCatalogue AI is a **B2B2C digital business platform** that lets any small or medium business (SMB) stand up a living digital storefront in minutes and turn one-time buyers into a following of engaged, reachable customers.

It fuses three products that today are separate and expensive to stitch together:

1. **A digital + QR product catalogue** (the Shopify-lite storefront).
2. **An engagement layer** — a business Feed and Community (the Instagram/LinkedIn-for-business layer).
3. **A communication + CRM layer** — followers, notifications across Push/WhatsApp/Email, and a lightweight customer CRM (the WhatsApp-broadcast + HubSpot-lite layer).

We ship **four surfaces on one backend**: an Admin Android app, a public Customer Android app, a responsive Web Admin dashboard, and the Backend API that powers all three.

**The wedge:** the permanent QR code. A business prints it once (shopfront, packaging, card, invoice). A customer scans it, lands in the catalogue, follows the business, and is now a reachable, re-marketable relationship instead of an anonymous walk-in.

---

## 2. Problem Statement

SMBs — boutiques, electronics dealers, furniture showrooms, salons, restaurants, wholesalers, service providers — face three compounding problems:

1. **No living catalogue.** Products live in the owner's head, a WhatsApp gallery, or a dead PDF. Updating price or stock means re-sending files.
2. **No owned audience.** Foot traffic and marketplace buyers are anonymous. When there's a new arrival or a sale, there is no reliable, owned channel to reach the people who already bought.
3. **Fragmented, expensive tooling.** A website builder + a CRM + an email tool + a WhatsApp broadcast tool + a design tool is 5 subscriptions, 5 logins, and integration glue an SMB owner will never build.

**The insight:** SMBs don't need a marketplace to sell *through* — they need an **owned digital presence they control**, plus the **engagement and communication rails** to bring customers back. Instagram gives reach but no catalogue or CRM. Shopify gives a store but no built-in audience or communication. WhatsApp gives communication but no structure. **No single product gives an SMB owner all three in one QR-simple package.**

---

## 3. Vision, Mission, Strategy

- **Vision:** Become the default digital identity and customer-relationship layer for every SMB — "the next Shopify for SMBs, with the engagement of Instagram and the communication power of WhatsApp."
- **Mission:** Make it trivially easy for any business to showcase products, grow a following, and stay in touch with customers — from one QR code.
- **Strategy / moat:** 
  - **Wedge:** permanent QR → instant catalogue → follow.
  - **Retention loop:** Feed posts drive notifications → notifications drive return visits → return visits grow CRM data → CRM data makes notifications more targeted. (This is a compounding engagement flywheel; see §8.)
  - **Lock-in (healthy):** the business's follower graph, CRM, and content history live on the platform. The more they post, the more valuable the platform becomes to them.

---

## 4. Goals & Non-Goals

### 4.1 Product Goals (first 12 months)
- G1 — A non-technical owner can publish a usable catalogue and generate their QR in **under 15 minutes**.
- G2 — Every admin action that creates public value (product, offer, announcement) can reach followers **in one tap** across Push + WhatsApp + Email.
- G3 — A customer can go from **scan → browse → follow** in under 30 seconds, no signup wall to browse.
- G4 — Businesses get a **weekly reason to return** (analytics + feed engagement) and a **weekly reason for customers to return** (feed + notifications).

### 4.2 Non-Goals (explicitly, for now)
- **We are not a checkout/payments/marketplace at launch.** Orders, payments, shipping are architected-for but **not built** in MVP (see §14 Future Modules). We are a *catalogue + engagement + CRM* platform first. Selling the marketplace dream before we've earned catalogue retention is how this class of product dies.
- We are not building iOS mobile apps in the first release (Android-first per requirements; web covers desktop/iOS users of the admin side). iOS is a fast-follow — see §12 assumptions.
- We are not a general social network. Community and Feed are **per-business**, owner-moderated spaces, not a global social graph.

---

## 5. Target Market & Personas

**Primary market (assumption — see §12):** India-first, architected global. Rationale: WhatsApp is the dominant SMB comms channel, QR behavior is mature (UPI-normalized), SMB density is enormous, and price sensitivity favors our freemium model. Everything is built multi-currency / multi-language-ready so we are not rewriting to go global.

### Persona A — "Rajesh," the Business Owner (primary buyer & Admin user)
- Runs a 1–15 person business (retail/showroom/services). Phone-first, time-poor, not technical.
- **Jobs:** show my products professionally; tell my customers when something's new or on offer; stop losing customers after one visit; look as credible as a big brand.
- **Pains:** re-sending PDFs/photos on WhatsApp; no way to reach past customers at scale; expensive/complicated tools.
- **Success:** "I printed a QR, and now customers follow me and see everything I post."

### Persona B — "Meena," the Staff / Team Member (delegated Admin, limited role)
- Manages products or replies to community for the owner. Needs **scoped permissions**, not full control.
- **Requirement driver:** RBAC within a business (roles below Owner).

### Persona C — "Priya," the Customer / Follower (Customer app user)
- Scans QR at a shop or gets a shared product link. Wants to browse, save favourites, and hear about offers — without spam.
- **Jobs:** browse a real catalogue; follow shops I like; get told about relevant offers; ask a question; share a product with family.
- **Pains:** losing the shop's contact; missing sales; getting spammed.
- **Hard constraint:** Priya can **only consume**. She can never touch admin capabilities (enforced by RBAC, §11).

### Persona D — "Us," the Platform Super-Admin (internal)
- Operates the platform: onboarding, plan/billing, abuse & content moderation at platform level, feature flags, support. Distinct from business Admins.

---

## 6. Success Metrics

**North Star Metric:** **Monthly Active Engaged Businesses (MAEB)** — businesses that in a 30-day window (a) have a published catalogue AND (b) posted to their Feed or sent a notification AND (c) had followers engage. This single metric captures supply health, engagement, and the retention loop — not vanity signups.

| Layer | Metric | Target signal |
|---|---|---|
| Acquisition | Business signups; Customer installs | Growth |
| **Activation** | % businesses reaching "aha": catalogue published + QR generated + first post | **> 60%** of signups |
| Activation (customer) | % scans → follow | > 25% |
| Engagement | Feed engagement rate (likes+comments+shares / reach); Notification open rate & CTR | benchmark & grow |
| Retention | Business W4 retention; Customer follower retention | Business > 40% W4 |
| Communication | Notification delivery rate; WhatsApp opt-in rate | > 95% delivery |
| Monetization | Free→Paid conversion; MRR; Net revenue retention; Churn | NRR > 100% |
| Quality | Crash-free sessions; p95 API latency; catalogue load time | see §10 NFRs |

Full metric instrumentation is designed in Phase 4 (Analytics architecture) and Phase 5 (event schema).

---

## 7. Product Scope — The Four Surfaces

| # | Surface | Audience | Distribution | Core purpose |
|---|---|---|---|---|
| 1 | **Admin Android App** | Business owners & scoped staff | Direct / Play Store (or internal) | Run the business on the go |
| 2 | **Customer Android App** | Public customers | Google Play (public) | Discover, follow, browse, engage |
| 3 | **Web Admin Dashboard** | Business owners & staff | Responsive browser | Full-power admin (bulk ops, analytics, desktop work) |
| 4 | **Backend API** | All of the above + future | Internal/partner | Single source of truth; RBAC-enforced |

**Design principle — parity with intent:** the Web Admin must expose *everything* the Admin app does (requirement), but the **primary mode differs**: mobile app = capture & quick actions (photograph a product, post to feed, reply); web = heavy lifting (bulk upload, deep analytics, campaign building). Same capabilities, ergonomics tuned per surface.

---

## 8. The Engagement Flywheel (why the modules are one product, not features)

```
        ┌──────────────────────────────────────────────┐
        │                                              │
        ▼                                              │
   Admin creates ──► Auto-appears ──► Notification ──► Customer returns
   (product/offer/     in FEED        (Push/WA/Email)   to app / catalogue
    announcement)         │                                  │
        ▲                 │                                  ▼
        │                 ▼                            Views products,
   Better targeting   Followers engage               follows, favourites,
   & content ideas    (like/comment/share)            asks in community
        │                 │                                  │
        └─────── CRM enriched ◄──────────────────────────────┘
              (visits, interests, wishlist, engagement)
```

This is the product thesis. Feed, Notifications, Follow, CRM, and Analytics are **not independent features** — they are one loop. Requirements below preserve the loop's integrity (e.g., *every* content-creating admin action MAY emit a feed post and MAY emit a notification).

---

## 9. Functional Requirements

> Requirements are tagged `FR-<MODULE>-<n>` for traceability into Phase 2 user stories and Phase 6 API contracts. **[MVP]** = first release. **[P2]** = fast-follow. **[FUT]** = architected-for, built later.

### 9.1 Identity, Accounts & RBAC (`FR-AUTH`)
- FR-AUTH-1 **[MVP]** Two distinct account contexts: **Business (Admin) accounts** and **Customer accounts**, on one identity system but with strictly separate role sets.
- FR-AUTH-2 **[MVP]** Customer signup/login: phone (OTP) and/or email; social login (Google) supported.
- FR-AUTH-3 **[MVP]** Admin signup creates a **Business** and makes the creator the **Owner**.
- FR-AUTH-4 **[MVP]** **Role-Based Access Control** across all surfaces and APIs. Roles: `SUPER_ADMIN` (platform), `OWNER`, `MANAGER`, `STAFF`, `CUSTOMER`. Every API enforces role + business-scope (a Manager of Business A can never touch Business B).
- FR-AUTH-5 **[MVP]** A customer account can **never** be elevated to any admin capability. This is a security invariant, tested explicitly (§11).
- FR-AUTH-6 **[MVP]** Team management: Owner invites staff by phone/email, assigns role, revokes access.
- FR-AUTH-7 **[P2]** Granular permissions within roles (e.g., "STAFF can manage products but not send notifications").
- FR-AUTH-8 **[MVP]** Session security: JWT access + refresh tokens, token revocation, device/session list, logout-all.

### 9.2 Business Profile & Company (`FR-BIZ`)
- FR-BIZ-1 **[MVP]** Register/manage business: name, logo, cover, category, description, address(es), hours, contact channels (phone, WhatsApp, email, website, socials, map).
- FR-BIZ-2 **[MVP]** Public business profile page (the "home" a customer sees) — branding, catalogue, feed, offers, follow button, contact.
- FR-BIZ-3 **[MVP]** Business verification state (unverified/verified) — trust signal; verification workflow is platform-side.
- FR-BIZ-4 **[P2]** Multiple locations / branches under one business.

### 9.3 Catalogue: Categories, Collections, Products (`FR-CAT`)
- FR-CAT-1 **[MVP]** Categories and sub-categories per business.
- FR-CAT-2 **[MVP]** Collections (curated groupings, e.g., "Summer 2026," "Best Sellers") — a product can be in many.
- FR-CAT-3 **[MVP]** Product with: title, description, **multiple images**, price, discount/MRP, currency, SKU/code, tags, category, collection(s), status (draft/active/archived).
- FR-CAT-4 **[MVP]** Product media: multiple images; **video**; **PDF/brochure** attachment.
- FR-CAT-5 **[MVP]** Product specifications (structured key–value attributes).
- FR-CAT-6 **[MVP]** Product flags: Featured, Trending, New Arrival, Best Seller.
- FR-CAT-7 **[P2]** Variants (size/color/etc.) and per-variant price/stock.
- FR-CAT-8 **[P2]** Stock/inventory quantity display (not transactional — see Inventory module §14).
- FR-CAT-9 **[P2]** Related products & recommended products (rules first, AI later §14).
- FR-CAT-10 **[MVP]** Bulk product import (CSV/spreadsheet) via Web dashboard.
- FR-CAT-11 **[P2]** Product reviews & ratings by customers (moderated).

### 9.4 Offers & Promotions (`FR-OFFER`)
- FR-OFFER-1 **[MVP]** Create offers: percentage/flat/price-drop/festival sale; scope (whole store, category, collection, product); validity window; banner media.
- FR-OFFER-2 **[MVP]** Offers surface on the profile, in catalogue, and (optionally) auto-post to Feed and trigger notifications.
- FR-OFFER-3 **[P2]** Coupon codes.

### 9.5 QR Code (`FR-QR`)
- FR-QR-1 **[MVP]** Each business gets **one permanent QR** that never changes, resolving to a stable business URL/deep link.
- FR-QR-2 **[MVP]** Scan behavior: if Customer app installed → open business **in-app**; else → route to Play Store, then **deferred deep link** opens that exact business after install.
- FR-QR-3 **[MVP]** Downloadable QR assets (print-ready PNG/SVG/PDF, with/without branding frame).
- FR-QR-4 **[P2]** Scan analytics (count, location if consented, time) feeding Analytics & CRM.
- FR-QR-5 **[P2]** Additional trackable QR/short-links (e.g., per-campaign) that all resolve to the same business but tag the source.

### 9.6 Business Feed (`FR-FEED`) — core engagement surface
- FR-FEED-1 **[MVP]** Each business has a **public Feed**. Admin creates posts.
- FR-FEED-2 **[MVP]** Post types/content blocks: images, video, PDF, links, text, **and attached entities**: product(s), collection(s), offer(s), buttons (CTA).
- FR-FEED-3 **[MVP]** Auto-post: creating a product/offer/announcement can **automatically generate a Feed post** (owner can toggle/edit before publish).
- FR-FEED-4 **[MVP]** Post lifecycle: draft, scheduled (future publish), published, pinned, archived.
- FR-FEED-5 **[MVP]** Customer interactions on posts: **like, comment, share, bookmark, report**, view media.
- FR-FEED-6 **[MVP]** Per-post notification toggle with audience targeting (see §9.8).
- FR-FEED-7 **[P2]** Post types: poll, image gallery/carousel, "reel"-style short video, event.
- FR-FEED-8 **[MVP]** Customer's **home feed** = aggregation of feeds from businesses they follow (chronological first; ranking later §14 AI).
- FR-FEED-9 **[MVP]** Comment moderation: admin can hide/delete comments, and reported content enters a moderation queue.

### 9.7 Follow System (`FR-FOLLOW`)
- FR-FOLLOW-1 **[MVP]** Customer can follow/unfollow any business.
- FR-FOLLOW-2 **[MVP]** Following subscribes the customer to that business's feed + eligible notifications (product launches, offers, events, announcements, new catalogues).
- FR-FOLLOW-3 **[MVP]** Follower list & count visible to the business (aggregate) and feeds CRM (§9.11).
- FR-FOLLOW-4 **[MVP]** Follow is the consent primitive for owned communication (aligns with §9.8 opt-ins).

### 9.8 Notifications (`FR-NOTIF`)
- FR-NOTIF-1 **[MVP]** Channels at launch: **In-app**, **Push**, **Email**, **WhatsApp** (via WhatsApp Business API + approved templates). **[FUT]** SMS, Telegram.
- FR-NOTIF-2 **[MVP]** Audience targeting per notification: Everyone (opt-in customers), Followers, Category-followers, **VIP customers**, or Do-Not-Notify.
- FR-NOTIF-3 **[MVP]** Notifications can be triggered by a Feed post, offer, product launch, announcement, or sent standalone (campaign).
- FR-NOTIF-4 **[MVP]** Customer **notification preferences** per channel and per business (granular opt-in/out) — respected on every send. This is a compliance requirement, not a nicety (§10, §13).
- FR-NOTIF-5 **[MVP]** Delivery tracking: sent/delivered/opened/clicked → feeds Analytics (open rate, CTR).
- FR-NOTIF-6 **[MVP]** Rate limiting & anti-spam: caps per business per period; WhatsApp template & opt-in policy enforcement (platform-protective).
- FR-NOTIF-7 **[MVP]** Scheduled notifications (send at time / with scheduled post).

### 9.9 Community (`FR-COMM`)
- FR-COMM-1 **[MVP]** Each business has a **public discussion space**. Customers: ask questions, reply, like replies, react, upload images, mention users, report content.
- FR-COMM-2 **[MVP]** Admin moderation: delete posts, pin messages, mute users, ban users.
- FR-COMM-3 **[P2]** Announcement-only channels (admin broadcasts, no replies) distinct from open discussion.
- FR-COMM-4 **[MVP]** Report → moderation queue with actions & audit trail.

### 9.10 Search & Discovery (`FR-SEARCH`)
- FR-SEARCH-1 **[MVP]** Search within a business: products, categories, collections.
- FR-SEARCH-2 **[MVP]** Filters & sort on catalogue (category, collection, price, flags, tags).
- FR-SEARCH-3 **[MVP]** Global search across businesses (business + product discovery).
- FR-SEARCH-4 **[P2]** **AI/semantic search** (natural-language product search).
- FR-SEARCH-5 **[FUT]** Voice search.

### 9.11 Customer CRM (`FR-CRM`) — business-facing, consent-gated
- FR-CRM-1 **[MVP]** Per-business CRM record for each customer who follows / consents: name, phone, email, city.
- FR-CRM-2 **[MVP]** Behavioral enrichment (with consent): products viewed, wishlist/favourites, inquiries, last visit, visit count, favourite categories, notification preferences, followed status.
- FR-CRM-3 **[MVP]** **Consent is mandatory.** CRM data collection is gated on the customer's consent; customers can view what's held and revoke (§13). No shadow profiles.
- FR-CRM-4 **[MVP]** VIP / segment tagging (manual first) to power targeted notifications.
- FR-CRM-5 **[P2]** Auto-segments (e.g., "engaged last 30d," "lapsed").
- FR-CRM-6 **[FUT]** Orders, inquiries pipeline (tied to Orders module §14).

### 9.12 Customer App capabilities (`FR-CUST`) — consumption only
- FR-CUST-1 **[MVP]** Create account, login, manage own profile.
- FR-CUST-2 **[MVP]** Browse/search businesses; scan QR; browse catalogues; view collections, offers, announcements.
- FR-CUST-3 **[MVP]** Follow/unfollow; home feed; like/comment/share/bookmark posts; join community.
- FR-CUST-4 **[MVP]** Save favourites/wishlist; share products (deep links); contact business (call/WhatsApp/email/map).
- FR-CUST-5 **[MVP]** Download brochures/PDFs; request a **quotation/inquiry** on a product.
- FR-CUST-6 **[MVP]** Receive & manage notifications and preferences.
- FR-CUST-7 **[INVARIANT]** Customers **cannot** upload/edit/delete products, manage businesses, or access CRM/Analytics/Admin APIs/dashboard. Enforced server-side (§11).

### 9.13 Analytics (`FR-ANALYTICS`) — business-facing
- FR-ANALYTICS-1 **[MVP]** Core dashboard: profile views, catalogue views, product views (most/least viewed), followers & growth, feed engagement (likes/comments/shares/bookmarks), notification open rate & CTR.
- FR-ANALYTICS-2 **[MVP]** Time ranges & basic trends.
- FR-ANALYTICS-3 **[P2]** Campaign performance, funnel (scan→follow→engage), cohort retention.
- FR-ANALYTICS-4 **[P2]** Exports.
- FR-ANALYTICS-5 **[FUT]** Predictive/AI insights.

### 9.14 Campaigns & Marketing (`FR-CAMP`)
- FR-CAMP-1 **[P2]** Build a campaign = content + audience segment + channel(s) + schedule, with performance reporting. (MVP covers the primitive — targeted notifications from feed/offers; the campaign *builder* is P2.)

### 9.15 Subscription & Billing (`FR-BILLING`)
- FR-BILLING-1 **[MVP]** Plan tiers with feature/usage gating (see §15). Free tier to acquire; paid tiers to monetize.
- FR-BILLING-2 **[MVP]** Business can view plan, usage vs limits, upgrade/downgrade.
- FR-BILLING-3 **[MVP]** Payment for **subscriptions** via a payment provider. *(Note: subscription billing ≠ customer checkout/marketplace, which is §14 future.)*
- FR-BILLING-4 **[MVP]** Enforce plan limits server-side (e.g., product count, notification volume, staff seats, WhatsApp sends).

### 9.16 Settings & Platform Admin (`FR-SET`, `FR-PLAT`)
- FR-SET-1 **[MVP]** Business settings: branding, defaults, notification policy, team, integrations, danger zone.
- FR-PLAT-1 **[MVP]** Super-admin: business onboarding/verification, plan/billing oversight, platform-level content moderation & abuse, feature flags, support tooling, **audit logs** (§10).

---

## 10. Non-Functional Requirements (`NFR`)

> These are the "serve millions of users, production-grade SaaS" requirements. They constrain Phase 4 architecture.

### Scalability & Performance
- NFR-1 Architecture must scale horizontally to **millions of customers and hundreds of thousands of businesses** without redesign. Stateless services; cache read-heavy paths (catalogue, feed, profile); CDN for media.
- NFR-2 Read-heavy by nature (browsing ≫ writing). Target **p95 API latency < 300ms** for cached/read endpoints; catalogue/profile first meaningful paint **< 2s** on a mid-range Android over 4G.
- NFR-3 Media (images/video/PDF) served via CDN with responsive/transcoded variants; never block on origin.
- NFR-4 Notification fan-out (one post → potentially 100k followers across 4 channels) must be **asynchronous, queued, and retry-safe** — never inline in the request.

### Availability & Reliability
- NFR-5 Target **99.9%** availability for core read paths; graceful degradation (browsing works even if, say, analytics is down).
- NFR-6 No single point of failure in critical path; health checks; automated recovery.
- NFR-7 Backups + point-in-time recovery for primary datastore; defined RPO/RTO (set in Phase 4).

### Security (expanded in §11 and Phase 4)
- NFR-8 JWT + refresh tokens; OAuth for social login; token revocation.
- NFR-9 **RBAC enforced server-side on every endpoint**, business-scoped.
- NFR-10 HTTPS/TLS everywhere; encryption at rest for sensitive data; encrypted storage on device.
- NFR-11 Secure file upload (type/size validation, malware-safe handling, signed URLs, no public bucket write).
- NFR-12 Rate limiting & abuse protection on all public and auth endpoints.
- NFR-13 Input validation on all APIs; output encoding; OWASP Top 10 mitigations.
- NFR-14 **Audit logs** for sensitive/admin actions (who did what, when) — platform & business scope.

### Privacy & Compliance
- NFR-15 Consent-gated CRM; per-channel notification opt-in; user data export & deletion ("right to be forgotten").
- NFR-16 Compliance posture: **India DPDP Act 2023**, **GDPR-ready** for global, WhatsApp Business Policy, Google Play Data Safety, CAN-SPAM/anti-spam for email. (Legal review before GA.)

### Maintainability, Modularity & Extensibility
- NFR-17 **Modular, domain-oriented architecture** so future modules (Payments, Orders, AI, Marketplace, AR, Loyalty, Multi-language — §14) attach **without rewriting** core. Clear module boundaries, versioned APIs.
- NFR-18 **API-first & versioned** — one backend, many clients (Admin app, Customer app, Web, future partner/iOS).
- NFR-19 **Multi-language & multi-currency ready** from day one (i18n scaffolding), even if launch is single-locale.
- NFR-20 Observability: centralized logging, metrics, tracing, alerting.

### Quality
- NFR-21 Crash-free session rate **> 99.5%** on mobile.
- NFR-22 Automated tests (unit + integration) and CI gates required for every feature (per your Phase-10 implementation rules).
- NFR-23 Accessibility baseline (contrast, touch targets, screen-reader labels) on customer-facing surfaces.

---

## 11. Access Control Model (RBAC) — Overview

Full permission matrix is a Phase 4/5 deliverable; the **invariants** locked here:

| Capability | SUPER_ADMIN | OWNER | MANAGER | STAFF | CUSTOMER |
|---|:--:|:--:|:--:|:--:|:--:|
| Platform ops, cross-business | ✅ | — | — | — | — |
| Manage own business & billing | — | ✅ | ⚠️ scoped | — | — |
| Manage team/roles | — | ✅ | ⚠️ limited | — | — |
| Manage products/catalogue/offers | — | ✅ | ✅ | ⚠️ scoped | ❌ |
| Create feed/community moderation | — | ✅ | ✅ | ⚠️ scoped | ❌ |
| Send notifications / campaigns | — | ✅ | ✅ | ❌ | ❌ |
| View CRM & Analytics | — | ✅ | ✅ | ⚠️ limited | ❌ |
| Browse / follow / engage / favourite | — | ✅¹ | ✅¹ | ✅¹ | ✅ |

¹ Admin users may also hold a personal customer context, but that never grants cross-business admin rights.
**Hard invariant (security-tested):** no `CUSTOMER` principal can reach any admin capability or another business's private data, on **any** surface, ever — enforced at the API/authorization layer, not the UI.

---

## 12. Assumptions

> Stated so you can veto any of these at the approval gate. Each materially shapes scope.

- **A1 — Geography:** India-first launch, global-ready architecture (multi-currency/language). *Impact: WhatsApp-centric comms, ₹ pricing, DPDP compliance.*
- **A2 — Business model:** B2B2C SaaS. **Businesses pay** (subscription tiers); **customers are free**. We are not taking transaction cut at launch (no checkout).
- **A3 — MVP is catalogue + feed + follow + notifications + CRM + basic analytics.** Payments/orders/marketplace are architected-for, not built.
- **A4 — Android-first mobile + responsive web.** iOS customer app is a fast-follow (P2); web covers iOS/desktop admins in the interim.
- **A5 — WhatsApp** via official WhatsApp Business API (template + opt-in constrained), not unofficial automation (policy & ban risk).
- **A6 — Media-heavy, read-heavy** workload — drives caching/CDN-first architecture.
- **A7 — Single logical backend, multi-client** — no per-app backends.

---

## 13. Privacy, Consent & Trust (product-level)

Because the CRM + notifications are the value *and* the liability, trust is a feature:
- Browsing requires **no signup** (removes friction, grows top-of-funnel).
- CRM enrichment and cross-channel messaging require **explicit, revocable consent**; following is the primary consent event, with granular per-channel controls.
- Customers can see and delete their data; businesses inherit anti-spam guardrails (rate caps, opt-out honored) so the platform's sender reputation (and WhatsApp/email deliverability) is protected.
- This isn't only compliance — deliverability and app-store survival depend on it.

---

## 14. Future Modules (architected-for, not built)

Must attach without rewrite (NFR-17). Grouped by likely sequence:

- **Near:** AI product descriptions, AI chatbot (business Q&A), AI/semantic search, ranked feed, auto-segments.
- **Commerce:** Inventory → Orders → Payments (customer checkout) → Shipping. *This is the big architectural fork — data model in Phase 5 must leave clean seams for it even though MVP is non-transactional.*
- **Growth:** Loyalty, Affiliate, Marketplace/Vendor marketplace, Live shopping / video commerce.
- **Experience:** AR product preview, full multi-language, voice search, iOS apps, Telegram/SMS channels.

**Architectural directive to later phases:** treat Commerce (Orders/Payments) as a bounded context with its own tables/services from the start — *never* bolt a `price_paid` column onto `product` and call it done.

---

## 15. Monetization & Plan Tiers (proposed — for approval)

B2B2C SaaS, freemium. Illustrative — exact limits/prices set with go-to-market:

| Tier | Who | Gating levers |
|---|---|---|
| **Free** | New / tiny businesses | Small product cap, basic feed, limited notifications (Push+in-app only), platform branding, basic analytics |
| **Starter** | Growing SMB | Higher product cap, Email + limited WhatsApp, remove branding, scheduling |
| **Growth** | Active SMB | Larger limits, WhatsApp volume, campaigns, VIP segments, full analytics, more staff seats |
| **Business/Pro** | Multi-staff / multi-location | High/unlimited catalogue, priority WhatsApp, advanced analytics, API access, multi-location |
| **Enterprise** | Larger orgs | Custom limits, SSO, SLA, support |

Primary monetization levers: **catalogue size, notification/WhatsApp volume, staff seats, branding removal, advanced analytics/campaigns, multi-location, API access.**

---

## 16. Release Strategy

- **MVP (Release 1):** everything tagged **[MVP]** above — the full flywheel end-to-end for Android + Web admin + Backend. Goal: prove activation + the return-visit loop.
- **R2 (fast-follow):** **[P2]** items — variants/stock, reviews, polls/reels/events, campaign builder, AI search, announcement channels, iOS customer app, richer analytics.
- **R3+:** **[FUT]** / §14 modules, commerce fork.

Detailed sequencing is Phase 9 (Roadmap).

---

## 17. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Notification/WhatsApp abuse → bans, spam reputation | High | Strict opt-in, rate caps, template governance, per-business sender health (NFR-6/12, §13) |
| Two-sided cold start (need businesses *and* customers) | High | QR wedge makes each business bring its own customers; single-player value (catalogue) works with zero followers |
| Feature sprawl (prompt lists ~50 features) | High | MVP cut (§16); modular architecture; strict phase gates |
| Media cost/performance at scale | Med | CDN + transcoding + tiered storage; usage-based plan limits |
| Commerce fork done wrong | High | Bounded-context design from Phase 5 (§14 directive) |
| Compliance (DPDP/GDPR/Play) | High | Consent-first design, data export/delete, legal review pre-GA |
| Customer-app "consume-only" invariant leaks | Critical | Server-side RBAC + explicit security tests (§11) |

---

## 18. Open Decisions — I need your call on these

These genuinely change scope; my recommendation is in **bold**:

1. **Primary geography / launch market?** → **India-first, global-ready** (A1). Confirm or redirect.
2. **MVP boundary** — do you accept **catalogue + feed + follow + notifications + CRM + basic analytics**, with payments/orders/marketplace deferred? → **Yes, defer commerce.** (This is the single most important scoping call.)
3. **iOS** — accept **Android-first, iOS as fast-follow**? → **Yes.**
4. **Monetization** — accept **freemium SaaS, businesses pay, customers free, no transaction cut at launch**? → **Yes.**
5. **WhatsApp** — accept **official WhatsApp Business API only** (cost + template constraints) vs. deferring WhatsApp to P2? → **Include official WhatsApp in MVP** (it's a core differentiator), budget permitting.

---

## 19. Traceability & Next Phase

- Every `FR-*` and `NFR-*` here flows into **Phase 2 (User Stories)** as acceptance-criteria-bearing stories, then **Phase 3 (Feature Breakdown)**, and is honored by **Phases 4–6**.
- **This document is the approval gate.** On your approval (and answers to §18), I proceed to **Phase 2 — User Stories**, and not before.

---

*End of Phase 1 — PRD (Draft v0.1).*
