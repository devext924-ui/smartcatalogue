# SmartCatalogue AI — System Architecture & Tech Stack

> **Phase:** 4 of 10 — Architecture
> **Status:** DRAFT — awaiting stakeholder approval
> **Depends on:** [PRD.md](../product/PRD.md) · [USER_STORIES.md](../product/USER_STORIES.md) · [FEATURE_BREAKDOWN.md](../product/FEATURE_BREAKDOWN.md) (approved)
> **This phase decides:** architecture style · the full tech stack (with justification) · module/service boundaries · data, async, security, scalability & deployment design.

---

## 1. Architecture drivers (what the requirements force on us)

Every decision below is justified against these drivers, extracted from the PRD's NFRs — not from fashion.

| # | Driver | Source | Architectural consequence |
|---|---|---|---|
| D1 | **Read-heavy, media-heavy** (browsing ≫ writing) | NFR-2/3 | Cache-first, CDN-first; separate read paths |
| D2 | **Massive async fan-out** (1 post → 100k × 4 channels) | NFR-4, US-NOTIF-1 | Queue + worker tier; nothing heavy inline |
| D3 | **Strict multi-tenant isolation + RBAC** | NFR-9, US-AUTH-5 | Tenancy + authz as shared infrastructure, defense-in-depth |
| D4 | **Millions of users, scale without rewrite** | NFR-1 | Horizontal scale, stateless services, clear seams |
| D5 | **Modular — future modules attach cleanly** | NFR-17 | Bounded contexts, versioned APIs |
| D6 | **One backend, many clients** | NFR-18 | API-first; no per-client backend |
| D7 | **Startup velocity with a small team** | PRD §17 | Prefer boring, managed, one-language-per-tier; avoid premature distribution |
| D8 | **India-first, global-ready** | PRD A1/§13 | Region choice, WhatsApp-first, DPDP/GDPR, i18n/multi-currency |

**The central tension is D4/D5 (build to scale) vs D7 (ship fast with few engineers).** The whole architecture is a deliberate resolution of that tension: **a modular monolith with a separate async worker tier, on managed cloud services, extractable into microservices along pre-drawn seams when — and only when — scale or team size demands it.** Microservices-first with a small team is the most common way this class of product dies.

---

## 2. Architecture style — Modular Monolith + Worker Tier (not microservices, yet)

**Decision:** A **modular monolith** for the API (one deployable, internally partitioned into strict bounded-context modules) **+ a separately deployable worker/consumer tier** for async work (notification fan-out, media processing, imports, event projection).

**Why not microservices now?**
- A 3–8 engineer team cannot afford the ops tax of 12 services (distributed tracing, network failure modes, per-service deploys, data consistency across services) *while also* shipping the flywheel.
- Our bounded contexts are cohesive and share the same tenant/RBAC concerns — cheap to keep in one process, expensive to split prematurely.
- **The monolith is modular *by construction*** (NestJS modules = bounded contexts, no cross-module DB reads, module-to-module only via defined interfaces/events), so extraction later is mechanical, not a rewrite. This directly satisfies D5 without paying the microservices tax on day one.

**Why a separate worker tier now (the one early split)?** Because it scales on a *different axis* than the API (D2). Notification fan-out to 100k recipients must scale independently of user-facing request traffic, and must never share a request thread. This is the one boundary worth crossing the process line for immediately.

**Extraction triggers (documented so we split for reasons, not vibes):** a module gets extracted into its own service when it (a) needs independent scaling, (b) needs an independent deploy cadence, (c) is owned by a dedicated team, or (d) has a fundamentally different data/availability profile. Notifications and Media are the first candidates; Commerce (when built) starts life as its own service by design.

---

## 3. Tech stack — decisions with justification

> Format per decision: **options considered → scoring against drivers → decision → why → risk/mitigation.** These become ADRs (§13).

### 3.1 Mobile client — **Flutter** (Android now, iOS fast-follow) *(open decision, see §12)*

| Criterion (weight) | Flutter | Kotlin (native Android) |
|---|---|---|
| Two apps now + **iOS fast-follow** (D-scope) | ✅ one codebase → iOS ~free | ❌ iOS = a second Swift codebase (≈2× mobile cost) |
| Startup velocity, small team (D7) | ✅ one team, one language (Dart), shared UI library across Admin+Customer | ⚠️ Android-only team; iOS needs separate hires |
| Content/feed/catalogue-heavy UI (D1) | ✅ Flutter's sweet spot; consistent pixel-perfect UI | ✅ excellent, but per-platform |
| Native integrations (deep links, push, QR, camera) | ✅ mature plugins (`app_links`, `firebase_messaging`, `mobile_scanner`) | ✅ first-class, but only one platform |
| Raw performance / deep OS feel | ⚠️ excellent for our workload; not for heavy native compute (we have none) | ✅ best-in-class |

**Decision: Flutter.** Rationale: we ship **two** apps and iOS is an explicitly planned fast-follow; a single Dart codebase with a shared component library roughly halves mobile cost and guarantees UX consistency across Admin + Customer, which matters for a small team (D7). Our workload is UI/content-heavy, not compute-heavy — Flutter's exact strength. Every native capability we need (deferred deep linking, FCM push, QR scanning) has production-grade plugins.
**When Kotlin-native would win instead:** an existing Kotlin team, a need for bleeding-edge native OS features, or Android-only forever. Since none hold here, Flutter. *(This is the one stack choice I'm flagging for your explicit sign-off — it shapes your entire mobile hiring plan, §12.)*
**Risk/mitigation:** plugin gaps for niche native features → we can drop to platform channels (Kotlin/Swift) per-feature without leaving Flutter.

### 3.2 Backend framework — **NestJS (TypeScript on Node)**

| Criterion | NestJS | Spring Boot |
|---|---|---|
| Maps to our bounded contexts (D5) | ✅ Nest **modules** are literally bounded contexts + DI | ✅ strong, but heavier |
| I/O-bound, real-time, event-driven (D1/D2) | ✅ Node excels at I/O + WebSockets/fan-out orchestration | ⚠️ capable, heavier footprint |
| Velocity & hiring (D7) | ✅ fast iteration, huge ecosystem, TS end-to-end on backend | ⚠️ more boilerplate, slower iteration |
| CPU-heavy / complex transactional domain | ⚠️ Node single-thread (fine for us; workers offload) | ✅ JVM shines here |
| Ops footprint | ✅ light | ⚠️ heavier JVM |

**Decision: NestJS.** Our workload is I/O-bound and event-driven, our contexts map cleanly onto Nest modules (reinforcing the modular-monolith discipline of §2), and TypeScript maximizes small-team velocity. CPU-heavy paths are near-zero and anything expensive is offloaded to the worker tier.
**When Spring Boot would win:** a Java-heavy team or a very complex transactional core (e.g., if commerce were day-one). It isn't.
**Risk/mitigation:** Node concurrency limits → horizontal scaling (stateless) + worker offload + clustering; strict TypeScript + validation pipes to avoid dynamic-typing footguns.

### 3.3 Primary database — **PostgreSQL** (managed: Amazon Aurora PostgreSQL)

| Criterion | PostgreSQL | MongoDB |
|---|---|---|
| Highly relational domain (businesses↔teams↔products↔offers↔followers↔CRM) (D3) | ✅ native | ⚠️ manual joins/denormalization |
| Multi-tenant isolation w/ **Row-Level Security** (D3) | ✅ RLS = defense-in-depth | ❌ no equivalent |
| Transactions / integrity (billing, commerce-later) (D5) | ✅ ACID | ⚠️ weaker guarantees historically |
| Flexible/semi-structured fields (specs, feed blocks) | ✅ **JSONB** covers it | ✅ native document model |
| Analytics / complex queries | ✅ powerful SQL, window fns | ⚠️ aggregation pipeline, less ergonomic |
| Scale-out writes | ⚠️ needs read-replicas/partitioning/sharding effort | ✅ easier horizontal sharding |

**Decision: PostgreSQL as the single source of truth**, with **JSONB** for genuinely flexible sub-structures (product specs, feed post blocks, notification payloads) — so we get relational integrity *and* document flexibility in one store. **RLS enforces tenant isolation at the database layer** as a second wall behind application RBAC (D3). Managed via **Aurora PostgreSQL** for storage auto-scaling, fast read replicas, and low ops.
**MongoDB's** edge (easy write-sharding) doesn't outweigh losing relational integrity, RLS, and SQL for a domain this relational. If a specific ultra-high-write, denormalized surface ever needs it (e.g., a firehose activity log), we add a purpose-fit store for that surface only — polyglot by exception, not by default.

### 3.4 Cloud platform — **AWS (primary)** + **Cloudflare (edge)** + **FCM (push only)**

The "Firebase vs Supabase vs AWS" question is really "how much control vs how much speed," and the honest answer is **use each for what it's best at** rather than betting the platform on one:

| Option | Best at | Why not the whole platform |
|---|---|---|
| **Firebase** | FCM push (free, standard for Android), quick MVP auth/hosting | Firestore is poor for our relational/RBAC/analytics needs; lock-in; cost at scale. **We use FCM for push and nothing else.** |
| **Supabase** | Fast start: managed Postgres + auth + storage + RLS + realtime | Great accelerator, but at millions-of-users scale we want direct control of compute/DB tuning; **viable "speed-first" alternative — see §12** |
| **AWS** | Scale, control, breadth (Aurora, ElastiCache, S3, SQS/SNS, ECS/EKS, OpenSearch, SES) | Most ops overhead — mitigated by choosing **managed** services and **not** starting on Kubernetes |

**Decision: AWS as the foundation** (durable path to millions, D4), **Cloudflare at the edge** (CDN, WAF, DDoS, DNS, cheaper egress, image resizing — D1/security), **FCM for push notifications** (D2). Region: **AWS ap-south-1 (Mumbai)** for India-first latency + data residency (D8), multi-AZ; architected for multi-region later.
**Deliberately NOT starting on Kubernetes** — see §3.8.

### 3.5 Cache & in-memory — **Redis** (ElastiCache)
Used for: read-through cache of hot read paths (catalogue, profile, feed — D1); session/refresh-token blocklist; **rate limiting** (D3/NFR-12); **engagement counters** (likes/views) via atomic ops; **pub/sub** backing WebSocket scale-out; and the **job queue** (BullMQ) early on. One boring, battle-tested tool covering five needs.

### 3.6 Edge / CDN / security — **Cloudflare**
CDN + edge caching for media and cacheable API responses (D1); **WAF + DDoS + bot protection** in front of the origin (security, NFR-12); DNS; optionally **Cloudflare Images** for on-the-fly resizing and **R2** for cheap-egress object storage. Sits in front of AWS.

### 3.7 Containerization — **Docker (from day one)**
Everything (API, workers, jobs) containerized for dev/prod parity, reproducible builds, and portable deploys. Non-negotiable and cheap.

### 3.8 Orchestration — **ECS Fargate now → Kubernetes when justified**

**Decision: start on AWS ECS Fargate (managed containers, no cluster to run); adopt Kubernetes (EKS) later**, when we have (a) multi-service scale, (b) the ops maturity/headcount to run it, or (c) portability/multi-cloud needs.
**Why:** Kubernetes is the correct *destination* but the wrong *starting point* for a small team — running a cluster is a full-time job that buys us nothing at MVP scale. Fargate gives us autoscaling containers with near-zero cluster ops. Because everything is already Dockerized, the ECS→EKS move later is configuration, not rearchitecture. **Choosing K8s on day one would be resume-driven architecture, and I'm recommending against it.**

### 3.9 Supporting services (chosen, briefly justified)

| Concern | Choice | Why / alternative |
|---|---|---|
| **Object storage** | S3 (or Cloudflare R2) | Signed URLs, lifecycle tiers, CDN origin (NFR-11) |
| **Media processing** | Async workers + on-the-fly resize (Cloudflare Images / Lambda) | Never block requests (D1) |
| **Job queue / async** | **BullMQ (Redis)** now → SQS/Kafka at scale | Tight NestJS integration + velocity; managed brokers when volume demands (D2/D7) |
| **Event pipeline** | App events → queue → projections in Postgres now → **ClickHouse/OpenSearch** for analytics at scale | Start simple, scale the analytics store when read volume forces it |
| **Search** | Postgres FTS + `pg_trgm` for in-business (B1) → **Meilisearch/Typesense** for global + typo-tolerance → OpenSearch if scale demands | Cost/velocity-appropriate progression (US-SEARCH-1..3) |
| **Realtime** | NestJS WebSocket gateway (Socket.IO) + Redis adapter | Live feed/community/in-app notifications, scaled via Redis pub/sub |
| **Push** | **FCM** | Free, standard for Android/Flutter |
| **Email** | Amazon SES (or Postmark/SendGrid) | Deliverability + unsubscribe (NFR-15, US-NOTIF-4) |
| **WhatsApp** | **Official WhatsApp Business Platform (Meta Cloud API)** via a BSP (Gupshup/Twilio) | Policy-compliant templates + opt-in; unofficial automation = ban risk (US-NOTIF-6) |
| **Payments (subscriptions)** | **Razorpay** (India) + **Stripe** (global) behind a provider interface | India-first (D8); *subscriptions only, not customer checkout* |
| **Deferred deep linking** | **Branch** (or custom **Play Install Referrer** + server-side match) | ⚠️ Firebase Dynamic Links is discontinued — we must use Branch/AppsFlyer or roll our own via Install Referrer (US-QR-2) |
| **Auth building blocks** | NestJS + Passport (JWT/OAuth), Argon2 hashing, OTP via SMS provider | Standard, secure (NFR-8) |
| **IaC / CI-CD** | Terraform + GitHub Actions | Reproducible infra, gated pipelines (Phase 10) |
| **Observability** | OpenTelemetry → Grafana/Prometheus + centralized logs + Sentry | Traces/metrics/logs/alerts (NFR-20) |
| **Secrets** | AWS Secrets Manager / SSM | No secrets in code/images (NFR-11) |

---

## 4. High-level system architecture

```mermaid
graph TD
    subgraph Clients
      AA[Admin App - Flutter]
      CA[Customer App - Flutter]
      WA[Web Admin - responsive]
      SA[Super-Admin Console]
    end

    CF[Cloudflare: CDN + WAF + DDoS + DNS]

    subgraph AWS[AWS ap-south-1]
      GW[API Gateway / Load Balancer]
      subgraph API[NestJS Modular Monolith - stateless, autoscaled on Fargate]
        AUTHM[Auth + RBAC + Tenancy]
        BIZM[Business/Team]
        CATM[Catalogue/Offers]
        FEEDM[Feed]
        FOLM[Follow]
        COMM[Community]
        CRMM[CRM/Consent]
        NOTM[Notifications API]
        ANAM[Analytics API]
        BILM[Billing]
        WS[Realtime Gateway]
      end
      subgraph WORK[Worker Tier - separate deploy, autoscaled]
        FANOUT[Notification fan-out]
        MEDIA[Media processing]
        IMPORT[Bulk import]
        PROJ[Event projection]
        SCHED[Scheduler]
      end
      PG[(Aurora PostgreSQL + read replicas, RLS)]
      REDIS[(Redis: cache, queues, counters, pubsub, rate-limit)]
      S3[(S3 / R2 object storage)]
      SEARCH[(Search: PG FTS -> Meilisearch/OpenSearch)]
      ANALYTICS[(Analytics store: PG -> ClickHouse)]
    end

    subgraph ThirdParty[External providers]
      FCM[FCM Push]
      SES[Email SES]
      WABA[WhatsApp Business API]
      PAY[Razorpay / Stripe]
      BRANCH[Branch deep-link]
    end

    AA --> CF --> GW --> API
    CA --> CF
    WA --> CF
    SA --> CF
    API <--> PG
    API <--> REDIS
    API <--> S3
    API <--> SEARCH
    API -- enqueue --> REDIS
    WORK <--> REDIS
    WORK <--> PG
    WORK --> S3
    WORK --> ANALYTICS
    FANOUT --> FCM
    FANOUT --> SES
    FANOUT --> WABA
    BILM --> PAY
    CA -. deferred link .-> BRANCH
    WS <--> REDIS
    S3 --> CF
```

**Request lifecycle (read path, D1):** Client → Cloudflare (edge cache hit for public catalogue/profile where possible) → LB → NestJS → Redis read-through cache → Postgres (read replica) on miss. Media served straight from S3 via Cloudflare, never through the API.

**Write + fan-out lifecycle (D2):** Admin publishes post → API validates/authorizes (RBAC) → persists to Postgres → emits event → returns immediately. Worker tier consumes the event → resolves audience → checks per-channel preferences + plan limits → dispatches to FCM/SES/WhatsApp with retries/idempotency → records delivery events → analytics projection updates. **No fan-out work ever touches the request thread.**

---

## 5. Bounded contexts (module boundaries)

Each is a NestJS module with its **own tables, own service interface, no cross-module DB access** (only via interfaces/events) — the seams along which we'd later extract services (D5).

| Context | Owns | Key events emitted |
|---|---|---|
| **Identity & Access** | users, roles, memberships, sessions, tenancy | `UserRegistered`, `RoleChanged` |
| **Business** | businesses, teams, verification, settings | `BusinessCreated`, `BusinessUpdated` |
| **Catalogue** | categories, collections, products, media, specs, offers | `ProductPublished`, `OfferCreated` |
| **QR & Linking** | permanent QR, link resolution, scan events | `QrScanned` |
| **Feed** | posts, lifecycle, engagement | `PostPublished`, `PostEngaged` |
| **Follow (Social Graph)** | follow edges, follower counts | `Followed`, `Unfollowed` |
| **Community** | threads, replies, reactions, moderation | `CommunityPosted`, `ContentReported` |
| **CRM & Consent** | CRM records, consent, segments | `ConsentGranted`, `SegmentTagged` |
| **Notifications** | targeting, fan-out, channels, prefs, delivery | `NotificationSent`, `NotificationOpened` |
| **Analytics** | event projections, dashboards | (consumer) |
| **Billing** | plans, limits, subscriptions | `PlanChanged`, `LimitExceeded` |
| **Platform Admin** | verification, flags, platform moderation, audit | `FeatureFlagChanged` |
| **(Future) Commerce** | inventory, orders, payments, shipping | *starts as its own service* |

Modules communicate **synchronously via interfaces** for queries and **asynchronously via domain events** for side effects (e.g., `ProductPublished` → Feed may auto-draft a post → Notifications may fan out). This event backbone is what keeps the flywheel loosely coupled and the future modules attachable.

---

## 6. Multi-tenancy & security architecture (D3)

**Tenancy model:** **shared database, shared schema, `business_id` tenant key on every business-owned row**, enforced by **three walls of defense-in-depth**:
1. **Application RBAC** — shared authorization middleware resolves `(principal, role, business scope)` on every request; `CUSTOMER` principals are structurally barred from admin routes (US-AUTH-5).
2. **Query-layer tenant scoping** — a repository/ORM layer auto-injects `business_id` predicates; no raw cross-tenant query is possible from feature code.
3. **PostgreSQL Row-Level Security** — DB policies reject cross-tenant rows even if application code has a bug. The last wall.

**Why shared-schema (not schema-per-tenant or db-per-tenant):** millions of small tenants make per-tenant schemas/DBs operationally impossible (migrations, connections). Shared-schema + RLS is the standard scalable SaaS pattern; noisy-neighbor risk is handled by connection pooling, rate limits, and (later) tenant-aware partitioning of the largest tables.

**Security stack (NFR-8..14):** TLS everywhere (Cloudflare + ALB); JWT access + rotating refresh (reuse-detection revokes the family); OAuth for social; Argon2 password hashing; secrets in Secrets Manager; signed URLs for all uploads/downloads (no public write); WAF + DDoS at edge; per-identity + per-tenant rate limits in Redis; strict input validation (Nest pipes) + output encoding; OWASP Top-10 checklist in code review; **append-only audit log** for sensitive actions; automated **RBAC negative-test suite** gating CI (US-NFR-CI-1). Encrypted at rest (Aurora/S3 KMS) and encrypted storage on device (Flutter secure storage).

---

## 7. Scalability & performance playbook (D1/D4)

| Pressure | Mechanism |
|---|---|
| Read-heavy browsing | Cloudflare edge cache → Redis read-through → Postgres **read replicas**; cache invalidation on write events |
| Media load | S3 + Cloudflare CDN + on-the-fly resize; responsive variants; never via API |
| Notification fan-out | Async worker tier, horizontally scaled, batched dispatch, per-channel rate control, idempotent, DLQ |
| Write growth on hot tables (feed, events, engagement) | Partitioning (by time/tenant), append-optimized design, counters in Redis flushed to PG |
| Search scale | Progressive: PG FTS → dedicated search engine with its own scaling |
| Analytics volume | Separate analytics store (ClickHouse) so dashboards never hit the OLTP DB |
| Traffic spikes | Stateless API + workers autoscale on Fargate; queues absorb bursts (backpressure) |
| Global expansion | Multi-region-ready (stateless compute, replicate read paths, edge everywhere) |

**Performance budgets restated as SLOs:** p95 read API < 300ms (cached); public profile/catalogue FMP < 2s on mid-range Android/4G; fan-out started < 5s from publish; 99.9% core-read availability; graceful degradation (browsing survives analytics/notification outages).

---

## 8. Deployment topology & environments

- **Environments:** `local` (Docker Compose) → `dev` → `staging` → `prod`, IaC via **Terraform**, promoted through **GitHub Actions** with gates (tests, lint, security scan, RBAC negative tests, migration checks).
- **Runtime:** API and Worker services as separate Fargate services (independent autoscaling), behind ALB, behind Cloudflare. Aurora (multi-AZ) + ElastiCache (replicated) + S3.
- **Migrations:** versioned, forward-only, reviewed; zero-downtime (expand/contract) pattern.
- **Rollouts:** blue/green or rolling; feature flags decouple deploy from release (D5/NFR-17).
- **Backups/DR:** Aurora automated backups + PITR; defined RPO/RTO; runbooks. (Detailed in Phase 10 deployment docs.)

---

## 9. How the future modules attach (D5 proof)

| Future module | Attachment (no core rewrite) |
|---|---|
| Commerce (Inventory→Orders→Payments→Shipping) | **New bounded context / service**; consumes Catalogue read-model + CRM inquiry seam; owns its own tables; never mutates the Catalogue aggregate |
| AI (search, descriptions, chatbot, ranked feed) | New module consuming existing events + data via interfaces; feature-flagged |
| New channels (SMS, Telegram) | New adapter behind the Notifications channel interface |
| iOS / partner clients | New client on the same versioned API |
| Marketplace / Loyalty / Affiliate | New contexts on the Follow + CRM graphs |

---

## 10. Key trade-offs I'm consciously accepting

- **Modular monolith over microservices** → simpler ops & faster now; accept a future extraction effort (bounded, pre-seamed).
- **Node/NestJS over JVM** → velocity & I/O fit; accept it's not ideal for CPU-heavy work (we have ~none; workers absorb the rest).
- **Shared-schema multi-tenancy** → scales to many tenants; accept noisy-neighbor management burden.
- **AWS depth over BaaS speed** → control & scale ceiling; accept more setup than Firebase/Supabase (mitigated by managed services + Fargate).
- **Fargate now, K8s later** → low ops now; accept a later migration (mechanical, since Dockerized).
- **Flutter over native** → one team, iOS-ready; accept occasional platform-channel work for niche native features.

---

## 11. Architecture Decision Records (summary)

| ADR | Decision | Status |
|---|---|---|
| ADR-01 | Modular monolith + separate worker tier; extract to services on documented triggers | Proposed |
| ADR-02 | **Flutter** for Admin + Customer apps (Android now, iOS fast-follow) | Proposed — **needs sign-off (§12)** |
| ADR-03 | **NestJS/TypeScript** backend | Proposed |
| ADR-04 | **PostgreSQL (Aurora)** primary + JSONB + RLS | Proposed |
| ADR-05 | **AWS (ap-south-1)** foundation + **Cloudflare** edge + **FCM** push | Proposed |
| ADR-06 | **Redis (ElastiCache)** for cache/queue/counters/rate-limit/pubsub | Proposed |
| ADR-07 | **Docker** now; **ECS Fargate → EKS/K8s** later (not day one) | Proposed |
| ADR-08 | **BullMQ→SQS/Kafka**, **Meilisearch/OpenSearch**, **ClickHouse** on scale triggers | Proposed |
| ADR-09 | **WhatsApp official Business API via BSP**; **Branch/Install-Referrer** for deferred deep links (FDL is gone) | Proposed |
| ADR-10 | **Shared-schema multi-tenancy** with RBAC + query-scoping + RLS (defense-in-depth) | Proposed |
| ADR-11 | **Razorpay + Stripe** behind a provider interface (subscriptions only) | Proposed |
| ADR-12 | **Drizzle ORM** (over Prisma) on the `postgres.js` driver — for per-transaction RLS session GUCs. See [ADR-012-orm.md](./ADR-012-orm.md) | **Accepted (M0.2a)** |

---

## 12. Open decisions — your call

1. **Mobile: Flutter vs Kotlin-native (ADR-02)** — I recommend **Flutter** (two apps + iOS fast-follow, small team). This is the one choice that reshapes your mobile hiring. Confirm, or tell me you want Kotlin-native (Android-only, iOS deferred/separate).
2. **Cloud posture (ADR-05)** — I recommend **AWS foundation now**. If you'd rather optimize for *maximum early speed / lowest ops* and accept a scale-ceiling revisit, I'll swap the foundation to **Supabase** (managed Postgres+auth+storage) and keep the same NestJS/architecture on top. Which do you prefer: **control-first (AWS)** or **speed-first (Supabase)**?
3. **Region/data residency** — I assumed **AWS Mumbai (ap-south-1)** for India-first. Confirm.

*(1 and 2 are genuinely yours — they trade cost/speed against control/scale. My defaults stand if you just say "approved.")*

---

## 13. Traceability & Next Phase

- Bounded contexts (§5) become the schemas in **Phase 5 (Database)**; module interfaces + events become **Phase 6 (API)** contracts.
- **This document is the approval gate.** On approval (and any calls on §12), I proceed to **Phase 5 — Database Design** (schema per bounded context, tenancy keys, indexes, RLS policies, migration strategy), and not before.

---

*End of Phase 4 — Architecture (Draft v0.1).*
