# SmartCatalogue AI — User Stories & Acceptance Criteria

> **Phase:** 2 of 10 — User Stories
> **Status:** DRAFT — awaiting stakeholder approval
> **Depends on:** [PRD.md](PRD.md) (approved)
> **Approved scope decisions:** India-first / global-ready · commerce deferred · Android-first (iOS fast-follow) · freemium SaaS · official WhatsApp in MVP

---

## How to read this document

Each story is written **INVEST**-style (Independent, Negotiable, Valuable, Estimable, Small, Testable) and carries **testable acceptance criteria** — most in **Given / When / Then** form so they map 1:1 onto Phase 2-test scenarios and Phase 6 API contracts.

- **ID:** `US-<EPIC>-<n>` — traces up to `FR-*` in the PRD and down to tasks in Phase 9.
- **Priority:** `MVP` (Release 1) · `P2` (fast-follow) · `FUT` (future). MVP stories get full acceptance criteria; P2/FUT are captured as a backlog (§18) so nothing is lost, without over-specifying what will change.
- **Est.:** rough T-shirt size (S/M/L/XL) for Phase 9 sequencing — not a commitment.

### Personas (from PRD §5)
`OWNER` (business owner) · `MANAGER` / `STAFF` (scoped team) · `CUSTOMER` (public follower) · `SUPER_ADMIN` (platform/us).

### Definition of Ready (a story may enter a sprint when…)
- Acceptance criteria are testable and unambiguous · dependencies identified · RBAC/consent implications stated · analytics events named · error/empty/loading states considered.

### Definition of Done (a story ships when…)
- Code + unit + integration tests green in CI · RBAC enforced **server-side** and tested · input validated · analytics events emitted · a11y baseline met on customer surfaces · docs updated · security notes reviewed. *(Per your Phase-10 rules.)*

### Cross-cutting acceptance criteria (apply to EVERY story unless stated)
- **XC-1 (RBAC):** the server authorizes the caller's role **and** business-scope on every request; UI hiding is never the enforcement. A `CUSTOMER` token on any admin endpoint → `403`.
- **XC-2 (Validation):** all inputs validated server-side; invalid input → `422` with field errors, never a crash.
- **XC-3 (Multi-tenant isolation):** a principal can only read/write data within businesses they belong to (or their own customer data). Cross-tenant access → `404`/`403`, never a leak.
- **XC-4 (Observability):** each state-changing action emits an audit log entry and its named analytics event.
- **XC-5 (Idempotency & safety):** create/update endpoints validated; destructive actions require confirmation and are reversible where the PRD says so (draft/archive over hard-delete).

---

## Epic A — Identity, Accounts & RBAC  *(FR-AUTH)*

### US-AUTH-1 — Customer sign-up & login `MVP` · Est. M
**As a** customer, **I want** to create an account and log in with my phone (OTP) or Google, **so that** I can follow businesses and save favourites.
**Acceptance criteria**
- Given a valid phone number, when I request an OTP, then I receive a code and can authenticate; expired/invalid codes are rejected with a clear message.
- Given Google sign-in, when I authorize, then an account is created or matched by verified email.
- On success I receive a **JWT access token + refresh token**; the access token is short-lived, the refresh token rotates.
- A newly created principal has role `CUSTOMER` **only** and belongs to no business.
- Rate limiting applies to OTP requests (anti-abuse); N failed attempts locks temporarily.
- **Security:** OTP secrets never logged; tokens signed; refresh token revocable.

### US-AUTH-2 — Business sign-up creates a Business + Owner `MVP` · Est. M
**As a** business owner, **I want** to register and automatically become the Owner of my new business, **so that** I control it from the start.
**Acceptance criteria**
- When I complete business sign-up, a `Business` is created and I am assigned role `OWNER` scoped to it.
- I can belong to more than one business (as owner or staff) without role bleed between them.
- The business starts on the **Free** plan (FR-BILLING).

### US-AUTH-3 — Session & token lifecycle `MVP` · Est. M
**As a** user, **I want** secure sessions across devices, **so that** my account stays protected.
**Acceptance criteria**
- Access token expiry + refresh rotation implemented; reuse of a rotated refresh token is detected and revokes the session family.
- I can list active sessions/devices and "log out everywhere."
- On password/credential change or logout-all, existing tokens are invalidated.

### US-AUTH-4 — Team invitation & roles `MVP` · Est. M
**As an** Owner, **I want** to invite staff and assign a role, **so that** I can delegate without giving away full control.
**Acceptance criteria**
- Owner invites by phone/email; invitee accepts and gains the assigned role (`MANAGER`/`STAFF`) **scoped to that business only**.
- Owner can change a member's role or revoke access; revocation invalidates their access immediately.
- A `MANAGER` cannot elevate anyone to `OWNER` or manage billing (per RBAC matrix, PRD §11).
- Every invite/role-change/revoke writes an audit log entry.

### US-AUTH-5 — RBAC enforcement & the customer invariant `MVP` · Est. M · **Security-critical**
**As the** platform, **I want** every endpoint to enforce role + scope, **so that** customers can never gain admin power and businesses stay isolated.
**Acceptance criteria**
- Given a `CUSTOMER` token, when it calls **any** admin endpoint (product write, CRM read, analytics, notifications, dashboard APIs), then it receives `403` — verified by an automated test suite that enumerates admin endpoints.
- Given a `MANAGER` of Business A, when it accesses Business B's data, then `403/404` — no cross-tenant leak.
- These are **negative security tests** that must exist and pass in CI (Definition of Done).

### US-AUTH-6 — Granular permissions within roles `P2` · Est. L
Owner toggles fine-grained capabilities per member (e.g., "STAFF: manage products = yes, send notifications = no").

---

## Epic B — Business Profile & Company  *(FR-BIZ)*

### US-BIZ-1 — Create & edit business profile `MVP` · Est. M
**As an** Owner/Manager, **I want** to set up my business identity (name, logo, cover, category, description, address, hours, contact channels), **so that** customers see a credible, complete profile.
**Acceptance criteria**
- Required vs optional fields validated; logo/cover uploads go through secure upload (type/size checks, signed URLs).
- Contact channels support phone, WhatsApp, email, website, socials, map location.
- Changes are versioned in audit log; profile is immediately reflected on the public profile (cache-invalidated).

### US-BIZ-2 — Public business profile (customer view) `MVP` · Est. M
**As a** customer, **I want** to view a business's profile — branding, catalogue entry, feed, offers, follow button, contact — **so that** I can decide to engage.
**Acceptance criteria**
- Loads **without requiring login** (browse-before-signup, PRD §13).
- First meaningful paint < 2s on mid-range Android/4G (NFR-2); media via CDN.
- Follow CTA, contact actions (call/WhatsApp/email/map), and catalogue entry are present.

### US-BIZ-3 — Verification state `MVP` · Est. S
Business shows verified/unverified badge; verification is a `SUPER_ADMIN` workflow (US-PLAT-1).

### US-BIZ-4 — Multiple locations `P2` · Est. L
Owner manages branches under one business; customer can pick a location.

---

## Epic C — Catalogue: Categories, Collections, Products  *(FR-CAT)*

### US-CAT-1 — Manage categories `MVP` · Est. S
**As an** Owner/Manager/scoped Staff, **I want** to create categories & sub-categories, **so that** my catalogue is organized.
**AC:** CRUD with validation; a category in use can be archived, not silently deleted (products reassigned or blocked with a clear message).

### US-CAT-2 — Manage collections `MVP` · Est. S
**As an** admin, **I want** curated collections (e.g., "Summer 2026"), **so that** I can merchandise.
**AC:** a product belongs to many collections; ordering within a collection is settable.

### US-CAT-3 — Create/edit a product `MVP` · Est. L
**As an** admin, **I want** to add a product with title, description, multiple images, price, discount/MRP, currency, SKU, tags, category, collection(s), and status (draft/active/archived), **so that** customers can browse it.
**Acceptance criteria**
- Multiple images upload with ordering; a primary image is designated.
- Price + discount validated (discount ≤ price); currency defaults from business locale (multi-currency-ready, NFR-19).
- Status lifecycle: draft (not public) → active (public) → archived (hidden, recoverable). No hard delete by default.
- Plan limits enforced server-side: creating beyond the plan's product cap → blocked with upgrade prompt (FR-BILLING-4).
- Saving an **active** product MAY offer to auto-create a Feed post (US-FEED-3) — off by default, admin confirms.

### US-CAT-4 — Product media: video & PDF/brochure `MVP` · Est. M
**AC:** attach video and PDF; large files handled via async processing/transcoding; customer can view video inline and download brochure (US-CUST-7).

### US-CAT-5 — Product specifications `MVP` · Est. S
**AC:** structured key–value specs, ordered, editable; rendered as a spec table on the product page.

### US-CAT-6 — Product flags `MVP` · Est. S
**AC:** toggle Featured / Trending / New Arrival / Best Seller; flags drive placement and filters (US-SEARCH-2).

### US-CAT-7 — Bulk import via Web dashboard `MVP` · Est. L
**As an** admin on the web, **I want** to import products from a spreadsheet, **so that** I can onboard a large catalogue fast.
**Acceptance criteria**
- Upload CSV/XLSX → column mapping → validation preview showing row-level errors → commit.
- Partial success supported (valid rows import, invalid rows reported); import is idempotent on a stable key (SKU).
- Runs asynchronously with progress; large imports don't block the request (NFR-4 pattern).

### US-CAT-8 — Variants & stock display `P2` · Est. L
Per-variant price/stock; stock shown as availability indicator (non-transactional until Inventory module).

### US-CAT-9 — Related / recommended products `P2` · Est. M
Rules-based first (same category/collection/tags); AI later (FUT).

### US-CAT-10 — Product reviews & ratings `P2` · Est. L
Customers rate/review; admin moderates; aggregate rating on product.

---

## Epic D — Offers & Promotions  *(FR-OFFER)*

### US-OFFER-1 — Create an offer `MVP` · Est. M
**As an** admin, **I want** to create an offer (%, flat, price-drop, festival) scoped to store/category/collection/product with a validity window and banner, **so that** I can drive sales.
**Acceptance criteria**
- Validity window enforced; expired offers stop applying automatically.
- Offer surfaces on profile, catalogue, and optionally auto-posts to Feed + triggers notification (admin choice at creation).
- Overlapping offers resolve deterministically (documented precedence).

### US-OFFER-2 — Coupon codes `P2` · Est. M

---

## Epic E — QR Code  *(FR-QR)*  — **the wedge**

### US-QR-1 — Permanent business QR `MVP` · Est. M
**As an** Owner, **I want** one permanent QR that never changes, **so that** I can print it once and reuse forever.
**Acceptance criteria**
- On business creation, a stable business URL + QR is generated and **never mutates** for the life of the business.
- Downloadable as print-ready PNG/SVG/PDF, with and without a branded frame.

### US-QR-2 — Scan routing & deferred deep linking `MVP` · Est. L · **Signature UX**
**As a** customer, **I want** scanning a QR to take me straight to that business — installing the app if needed and *still* landing on the right business, **so that** the wedge actually works.
**Acceptance criteria**
- Given the Customer app is installed, when I scan, then it **opens that business in-app** (deep link).
- Given it is not installed, when I scan, then I'm routed to the Play Store; after install and first open, **deferred deep linking** opens *that exact business* automatically.
- Works from external scanners and in-app scanner; link is shareable and resolves identically on web (fallback profile page).
- Scan events are recorded (US-QR-3) respecting consent.

### US-QR-3 — Scan analytics & campaign links `P2` · Est. M
Scan counts/time/(consented) location feed Analytics & CRM; optional per-campaign trackable links resolving to the same business with a source tag.

---

## Epic F — Business Feed  *(FR-FEED)*  — **core engagement**

### US-FEED-1 — Create a feed post `MVP` · Est. L
**As an** admin, **I want** to compose a post with images/video/PDF/links/text and attach products/collections/offers and CTA buttons, **so that** I can engage followers.
**Acceptance criteria**
- Supported blocks: text, image(s), video, PDF, link preview, attached entity (product/collection/offer), CTA button(s).
- Media via secure async upload; post validates before publish.
- Post can be saved as **draft**, **scheduled** for a future time, **published**, **pinned**, or **archived**.
- On publish, admin is offered the notification step (US-NOTIF-2) with audience targeting — never auto-blasts without an explicit choice.

### US-FEED-2 — Auto-generate a feed post from admin actions `MVP` · Est. M
**As an** admin, **I want** creating a product/offer/announcement to optionally auto-create a feed post, **so that** my feed stays alive with no extra work.
**Acceptance criteria**
- On creating an active product/offer/announcement, the system offers a pre-filled draft post the admin can edit or discard.
- Auto-post is **opt-in** per action (and settable as a business default in Settings).

### US-FEED-3 — Schedule & pin & archive `MVP` · Est. M
**AC:** scheduled posts publish at the set time via the job scheduler (retry-safe); pinned posts appear first on the business feed; archived posts leave the public feed but are recoverable.

### US-FEED-4 — Customer engages with a post `MVP` · Est. L
**As a** customer, **I want** to like, comment, share, bookmark, report, and view media on posts, **so that** I can interact.
**Acceptance criteria**
- Like/unlike is idempotent; counts update optimistically and reconcile with the server.
- Comment supports text; posting a comment is validated and rate-limited (anti-spam).
- Share produces a deep link (opens in-app or web fallback).
- Bookmark saves to the customer's bookmarks list.
- Report opens a reason picker and enters the moderation queue (US-COMM-4).
- All engagement emits analytics events (feeds US-ANALYTICS-1) and, where relevant, CRM enrichment with consent.

### US-FEED-5 — Customer home feed `MVP` · Est. L
**As a** customer, **I want** a home feed aggregating businesses I follow, **so that** I don't miss updates.
**Acceptance criteria**
- Feed shows posts from followed businesses, **chronological** at MVP (ranking is FUT), paginated/infinite-scroll.
- Performance: cached, CDN media, smooth scroll; empty state guides me to discover/follow businesses.

### US-FEED-6 — Comment moderation `MVP` · Est. M
Admin can hide/delete comments; reported comments surface in the moderation queue; actions are audited.

### US-FEED-7 — Rich post types (poll, gallery/carousel, reel, event) `P2` · Est. L

---

## Epic G — Follow System  *(FR-FOLLOW)*

### US-FOLLOW-1 — Follow / unfollow a business `MVP` · Est. S
**As a** customer, **I want** to follow/unfollow a business, **so that** I control what I see and get notified about.
**Acceptance criteria**
- Follow is idempotent; unfollow stops feed inclusion and eligible notifications.
- Following is the **primary consent event** for owned communication (PRD §13); it records notification eligibility (still subject to per-channel prefs, US-NOTIF-4).
- Follower count/list updates for the business and enriches CRM (US-CRM-1).

---

## Epic H — Notifications  *(FR-NOTIF)*  — the communication rail

### US-NOTIF-1 — Notification infrastructure & fan-out `MVP` · Est. XL · **Scalability-critical**
**As the** platform, **I want** notification sends to be async, queued, targeted, and retry-safe, **so that** one post to 100k followers never blocks a request and degrades gracefully.
**Acceptance criteria**
- Sends are enqueued and processed by workers; the triggering API returns immediately.
- Fan-out resolves the target audience (US-NOTIF-2), applies per-channel preferences (US-NOTIF-4) and plan limits, then dispatches per channel with retries and dead-lettering.
- Partial channel failure (e.g., WhatsApp down) doesn't fail the whole send; failures are recorded.
- Idempotent: a retried job never double-sends to the same recipient/channel.

### US-NOTIF-2 — Targeted send from a post/offer/campaign `MVP` · Est. M
**As an** admin, **I want** to choose the audience — Everyone (opt-in) / Followers / Category-followers / VIP / Do-Not-Notify — and channels (In-app, Push, Email, WhatsApp), **so that** I reach the right people.
**Acceptance criteria**
- Audience + channel selection presented at publish time; "Do Not Notify" sends nothing.
- WhatsApp sends use **approved templates** and only reach opted-in recipients (US-NOTIF-6 policy).
- Estimated reach shown before send; send respects plan volume limits with clear messaging when capped.

### US-NOTIF-3 — In-app notification center `MVP` · Est. M
Customer sees a chronological in-app notifications list; read/unread state; tap deep-links to the target (post/product/offer).

### US-NOTIF-4 — Customer notification preferences `MVP` · Est. M · **Compliance-critical**
**As a** customer, **I want** per-channel and per-business notification controls, **so that** I'm not spammed.
**Acceptance criteria**
- Granular opt-in/out by channel (Push/Email/WhatsApp/In-app) and by business.
- Every send **honors** current preferences; opting out is immediate and durable.
- Global unsubscribe / "mute this business" supported; email includes unsubscribe (anti-spam law).

### US-NOTIF-5 — Delivery & engagement tracking `MVP` · Est. M
Sent/delivered/opened/clicked recorded per channel → powers Analytics open rate & CTR (US-ANALYTICS-1).

### US-NOTIF-6 — Rate limiting & WhatsApp policy governance `MVP` · Est. M · **Platform-protective**
**AC:** per-business send caps per window; WhatsApp template governance + opt-in enforcement; abusive patterns throttled to protect sender reputation and app-store standing.

### US-NOTIF-7 — Scheduled notifications `MVP` · Est. S
Send at a chosen time or alongside a scheduled post; reliable via the scheduler.

---

## Epic I — Community  *(FR-COMM)*

### US-COMM-1 — Customer participates in community `MVP` · Est. L
**As a** customer, **I want** to ask questions, reply, like replies, react, upload images, mention users, and report content in a business's space, **so that** I can engage and get answers.
**AC:** post/reply/react with validation & rate limiting; image upload secure; mentions notify mentioned users (respecting prefs); report enters moderation queue.

### US-COMM-2 — Admin moderates community `MVP` · Est. M
**As an** admin, **I want** to delete posts, pin messages, mute and ban users, **so that** I keep the space healthy.
**AC:** mute (time-boxed) and ban (persistent) enforced server-side; banned user cannot post/reply; all moderation actions audited.

### US-COMM-3 — Moderation queue `MVP` · Est. M
Reported feed/community content aggregates into a queue with actions (dismiss/hide/delete/ban) and an audit trail.

### US-COMM-4 — Announcement-only channels `P2` · Est. M

---

## Epic J — Search & Discovery  *(FR-SEARCH)*

### US-SEARCH-1 — In-business search `MVP` · Est. M
Customer searches products/categories/collections within a business; typo-tolerant; fast.

### US-SEARCH-2 — Catalogue filters & sort `MVP` · Est. M
Filter by category/collection/price/flags/tags; sort by price/new/popular.

### US-SEARCH-3 — Global search `MVP` · Est. L
Customer searches across businesses (business + product discovery) — top of the discovery funnel.

### US-SEARCH-4 — AI/semantic search `P2` · Est. L · **US-SEARCH-5 Voice search `FUT`**

---

## Epic K — Customer CRM  *(FR-CRM)*  — consent-gated, business-facing

### US-CRM-1 — CRM record & enrichment `MVP` · Est. L
**As an** admin, **I want** a CRM record per consenting customer — name, phone, email, city, plus behavior (products viewed, wishlist, inquiries, last visit, visit count, favourite categories, notification prefs, follow status) — **so that** I can understand and serve my customers.
**Acceptance criteria**
- A CRM record exists only where the customer has **consented** (following + consent flow); no shadow profiles (PRD §13).
- Behavioral fields update from real events (views, favourites, inquiries) subject to consent.
- Admin can view, search, and segment records within their business only (XC-3).

### US-CRM-2 — Consent management (customer side) `MVP` · Est. M · **Compliance-critical**
**As a** customer, **I want** to see what data a business holds about me and revoke consent / request deletion, **so that** I stay in control.
**AC:** consent is explicit and revocable; revocation halts enrichment and messaging; data export & deletion honored (DPDP/GDPR, NFR-15).

### US-CRM-3 — VIP / segment tagging `MVP` · Est. S
Manual VIP/segment tags that power targeted notifications (US-NOTIF-2).

### US-CRM-4 — Auto-segments `P2` · Est. L (engaged-30d, lapsed, etc.)

---

## Epic L — Customer App (consumption)  *(FR-CUST)*

### US-CUST-1 — Manage my profile `MVP` · Est. S
Customer edits own profile (name, city, avatar, contact), manages account & privacy.

### US-CUST-2 — Discover & browse `MVP` · Est. M
Browse/search businesses, scan QR, browse catalogues, view collections/offers/announcements — no login required to browse.

### US-CUST-3 — Favourites / wishlist `MVP` · Est. S
Save/remove favourites; view wishlist; (with consent) enriches CRM.

### US-CUST-4 — Share a product `MVP` · Est. S
Share generates a deep link opening in-app or web fallback; share events tracked.

### US-CUST-5 — Contact business `MVP` · Est. S
One-tap call/WhatsApp/email/map from product or profile.

### US-CUST-6 — Request a quotation / inquiry `MVP` · Est. M
**As a** customer, **I want** to request a quote/inquiry on a product, **so that** I can start a conversation.
**AC:** inquiry captured against the product & customer; surfaces to admin (and CRM); admin notified; status trackable (new/seen/responded). *(Non-transactional — precursor seam for Orders, FUT.)*

### US-CUST-7 — Download brochure / view media `MVP` · Est. S
Download product/collection PDFs; view images/video inline.

### US-CUST-INVARIANT — Consume-only enforcement `MVP` · Est. S · **Security**
The customer app exposes **no** admin capability; server rejects any admin action from a customer principal (covered by US-AUTH-5 tests). Restated here so it appears in the customer epic's test plan.

---

## Epic M — Analytics  *(FR-ANALYTICS)*  — business-facing

### US-ANALYTICS-1 — Core analytics dashboard `MVP` · Est. L
**As an** admin, **I want** a dashboard of profile views, catalogue views, product views (most/least viewed), followers & growth, feed engagement (likes/comments/shares/bookmarks), and notification open rate & CTR, **so that** I know what's working.
**Acceptance criteria**
- Metrics derived from the event pipeline (XC-4); date-range selectable; trends shown.
- Reads are pre-aggregated/cached so the dashboard is fast at scale (NFR-2); degrades gracefully if analytics lags (NFR-5).
- Scoped strictly to the caller's business (XC-3).

### US-ANALYTICS-2 — Campaign performance, funnel & cohorts `P2` · Est. L
### US-ANALYTICS-3 — Exports `P2` · **US-ANALYTICS-4 Predictive insights `FUT`**

---

## Epic N — Campaigns & Marketing  *(FR-CAMP)*

### US-CAMP-1 — Campaign builder `P2` · Est. XL
Compose content + audience segment + channels + schedule with reporting. *(MVP already delivers the primitive via targeted notifications from posts/offers, US-NOTIF-2.)*

---

## Epic O — Subscription & Billing  *(FR-BILLING)*

### US-BILLING-1 — Plans, limits & gating `MVP` · Est. L
**As the** platform, **I want** plan tiers that gate features/usage, **so that** we monetize while offering a free entry.
**Acceptance criteria**
- Free/Starter/Growth/Business/Enterprise tiers with server-enforced limits (product cap, notification/WhatsApp volume, staff seats, branding removal, advanced analytics, multi-location, API access) — PRD §15.
- Hitting a limit blocks the action with a clear upgrade path (never silently drops data).

### US-BILLING-2 — Subscribe / upgrade / downgrade `MVP` · Est. L
**As an** Owner, **I want** to view my plan, usage vs limits, and change plans, **so that** I pay for what I need.
**Acceptance criteria**
- Subscription payment via a payment provider (subscriptions only — **not** customer checkout, PRD §9.15 note).
- Upgrade is immediate; downgrade handles over-limit state gracefully (e.g., excess products become read-only/archived with warning, never deleted).
- Billing events audited; invoices/receipts available.

---

## Epic P — Settings & Platform Admin  *(FR-SET / FR-PLAT)*

### US-SET-1 — Business settings `MVP` · Est. M
Branding defaults, notification policy & auto-post defaults, team, integrations, danger zone (with confirmations). Changing standing policy is audited.

### US-PLAT-1 — Super-admin console `MVP` · Est. XL
**As** platform staff, **I want** onboarding/verification, plan/billing oversight, platform-level moderation & abuse tools, feature flags, support tooling, and **audit-log** access, **so that** I can operate the platform safely.
**Acceptance criteria**
- Strictly `SUPER_ADMIN`; every sensitive action audited (NFR-14).
- Feature flags allow safe, gradual rollout of new modules (supports NFR-17 extensibility).

---

## 17. Cross-cutting / Non-functional stories

- **US-NFR-SEC-1 `MVP`** — Security baseline: HTTPS/TLS, encryption at rest, encrypted device storage, secure upload, rate limiting, OWASP Top-10 mitigations, dependency scanning in CI.
- **US-NFR-OBS-1 `MVP`** — Observability: centralized logs, metrics, tracing, alerting; error budgets.
- **US-NFR-I18N-1 `MVP`** — i18n/multi-currency scaffolding present even in single-locale launch (NFR-19).
- **US-NFR-PERF-1 `MVP`** — Caching + CDN strategy for catalogue/feed/profile; load/perf test gates against NFR-2 targets.
- **US-NFR-PRIV-1 `MVP`** — Data export & deletion ("right to be forgotten") self-serve flow (NFR-15).
- **US-NFR-CI-1 `MVP`** — CI/CD gates: tests, lint, security scan, RBAC negative tests required to merge.

---

## 18. Backlog snapshot (P2 / FUT — captured, not detailed)

| Priority | Stories |
|---|---|
| **P2 (fast-follow)** | AUTH-6 granular perms · BIZ-4 multi-location · CAT-8 variants/stock, CAT-9 related, CAT-10 reviews · OFFER-2 coupons · QR-3 scan analytics · FEED-7 rich post types · COMM-4 announcement channels · SEARCH-4 AI search · CRM-4 auto-segments · ANALYTICS-2/3 · CAMP-1 campaign builder · iOS customer app |
| **FUT (future modules)** | AI chatbot & product descriptions · ranked feed · Inventory → Orders → Payments (checkout) → Shipping · Loyalty · Affiliate · Marketplace/Vendor · Live/video commerce · AR preview · voice search · Telegram/SMS channels · full multi-language |

---

## 19. Traceability & Next Phase

- Every story traces to a PRD `FR-*`; MVP stories will decompose into Phase 3 feature breakdown and Phase 9 tasks.
- **This document is the approval gate.** On approval, I proceed to **Phase 3 — Feature Breakdown** (decomposing MVP epics into concrete features, dependencies, and a build order), and not before.

---

*End of Phase 2 — User Stories (Draft v0.1).*
