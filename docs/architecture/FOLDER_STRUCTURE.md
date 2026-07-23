# SmartCatalogue AI — Folder Structure & Code Organization

> **Phase:** 8 of 10 — Folder Structure
> **Status:** DRAFT — awaiting stakeholder approval
> **Depends on:** [ARCHITECTURE.md](ARCHITECTURE.md) · [DATABASE.md](DATABASE.md) · [API_DESIGN.md](API_DESIGN.md) · [UI_UX.md](../design/UI_UX.md) (approved)
> **Scope:** repository topology, per-app internal structure, shared packages, code-generation pipeline, and the conventions that keep the modular monolith modular.

---

## 1. Repository strategy — one polyglot monorepo

**Decision: a single monorepo** containing backend, worker, web, both Flutter apps, shared packages, infra, and docs.

**Why monorepo (given our architecture):**
- **Atomic contract changes.** The OpenAPI spec (API §16) is the source of truth; a change regenerates the **Dart SDK** (for Flutter) *and* the **TypeScript SDK** (for web) in the same commit — no cross-repo version drift between backend and clients.
- **Single design-token source → three surfaces** (UI §17). One `tokens.json` change ships to both apps and the web in one PR.
- **One CI, shared tooling, shared config** — right for a small team (D7); enforceable import boundaries (§4) keep it from becoming a "big ball of mud."

**Trade-off accepted:** heterogeneous tooling (Node/TS + Dart/Flutter) under one roof. Handled by per-workspace tools — **pnpm workspaces + Turborepo** for the JS/TS side, **Melos** for the Dart/Flutter side — each with its own cache/pipeline, orchestrated by root scripts.

---

## 2. Top-level layout

```
smartcatalogue/
├─ apps/
│  ├─ backend/            # NestJS modular monolith (API tier)
│  ├─ worker/             # NestJS worker/consumer tier (fan-out, media, imports, projections)
│  └─ web-admin/          # Next.js (React) responsive dashboard + super-admin
├─ mobile/                # Flutter workspace (Melos-managed)
│  ├─ apps/
│  │  ├─ admin_app/       # Admin Android app (iOS-ready)
│  │  └─ customer_app/    # Customer Android app (iOS-ready)
│  └─ packages/
│     ├─ design_system/   # tokens → ThemeData + component library (Flutter package)
│     ├─ api_client/      # GENERATED Dart SDK (from OpenAPI)
│     ├─ core/            # networking, auth, storage, errors, result types
│     └─ analytics/       # client event tracking wrapper
├─ packages/              # shared JS/TS packages
│  ├─ contracts/          # OpenAPI 3.1 spec (source of truth) + shared JSON schemas
│  ├─ api-sdk-ts/         # GENERATED TypeScript SDK (for web-admin)
│  ├─ design-tokens/      # tokens.json + build → CSS vars (web) & Dart theme (mobile)
│  ├─ config-eslint/      # shared lint config
│  └─ config-ts/          # shared tsconfig bases
├─ infra/
│  ├─ terraform/          # AWS (ap-south-1): VPC, Aurora, ElastiCache, S3, ECS, Cloudflare
│  ├─ docker/             # Dockerfiles, docker-compose (local stack)
│  └─ k8s/                # (LATER) EKS manifests/helm — empty seam for the Fargate→K8s move
├─ tools/                 # codegen scripts (openapi→sdk, tokens→theme), db maintenance
├─ docs/                  # ← the phase documents live here (product/, architecture/, design/)
├─ .github/workflows/     # CI/CD pipelines
├─ pnpm-workspace.yaml
├─ turbo.json
├─ melos.yaml
├─ .env.example
└─ README.md
```

**Why `worker` is a sibling app, not folded into backend:** it deploys and scales independently (ARCH §2, D2). It *reuses* the backend's domain modules as a library (§3.3), so there's no logic duplication — only a different entrypoint (queue consumers instead of HTTP).

---

## 3. Backend — NestJS modular monolith (`apps/backend`)

### 3.1 Structure — module per bounded context
The 12 Phase-4 bounded contexts become 12 NestJS modules under `modules/`, each self-contained. Cross-cutting concerns live in `common/`.

```
apps/backend/src/
├─ main.ts                      # bootstrap (helmet, versioning, global pipes/filters)
├─ app.module.ts                # composition root — imports common + all feature modules
├─ common/                      # SHARED infrastructure (no business logic)
│  ├─ auth/                     # JWT strategy, refresh rotation, OAuth, guards
│  ├─ rbac/                     # @Roles() decorator + RolesGuard (role+scope)
│  ├─ tenancy/                  # business-scope middleware; sets Postgres RLS GUCs
│  ├─ database/                 # ORM client, migrations, RLS policy definitions, base repo
│  ├─ cache/                    # Redis module (read-through helpers, counters, rate-limit)
│  ├─ queue/                    # BullMQ producers + queue registry
│  ├─ events/                   # in-process domain event bus (→ outbox → queue)
│  ├─ http/                     # response-envelope interceptor, error filter, pagination
│  ├─ storage/                  # signed-URL / S3 abstraction
│  ├─ observability/            # OTel, logging, request-id, metrics
│  ├─ validation/              # shared zod/class-validator pipes
│  └─ config/                   # typed env config (zod-validated)
├─ modules/
│  ├─ identity/
│  │  ├─ identity.module.ts
│  │  ├─ identity.public.ts     # ← the ONLY file other modules may import (barrel/interface)
│  │  ├─ api/                   # controllers (HTTP) + DTOs (request/response)
│  │  ├─ application/           # services / use-cases
│  │  ├─ domain/                # entities, value objects, domain events
│  │  ├─ infrastructure/        # repositories (DB), external adapters
│  │  └─ __tests__/             # unit + integration (spec.ts)
│  ├─ business/                 # (same internal shape)
│  ├─ catalogue/
│  ├─ qr/
│  ├─ feed/
│  ├─ follow/
│  ├─ community/
│  ├─ crm/
│  ├─ notifications/
│  ├─ analytics/
│  ├─ billing/
│  └─ platform/
└─ webhooks/                    # provider webhook controllers (whatsapp/email/payments/deeplink)
```

### 3.2 The one rule that keeps it extractable (ADR-01)
**Modules may only import another module through its `*.public.ts` barrel** — never its internal `application/`, `domain/`, or `infrastructure/` files, and **never another module's tables directly**. Side effects across contexts go through **domain events** (e.g., `catalogue` emits `ProductPublished` → `feed` may auto-draft → `notifications` may fan out). This boundary is **enforced by ESLint import rules** (`no-restricted-imports` / boundary plugin) and fails CI on violation. Result: when we later extract `notifications` into its own service, we cut along a seam that already exists — mechanical, not a rewrite.

### 3.3 Worker tier (`apps/worker`)
```
apps/worker/src/
├─ main.ts                      # bootstrap consumers (no HTTP server)
├─ worker.module.ts             # imports the SAME feature modules as libraries
└─ processors/
   ├─ notification-fanout.processor.ts   # audience resolve → consent/pref join → dispatch
   ├─ media.processor.ts                 # transcode/thumbnail/validate
   ├─ import.processor.ts                # bulk CSV/XLSX
   ├─ projection.processor.ts            # events → daily_metrics rollups
   └─ scheduler.processor.ts             # scheduled posts/notifications, partition maintenance
```
Shares domain services with backend; only the entrypoint differs (D2 isolation without code duplication).

---

## 4. Web admin (`apps/web-admin`) — Next.js (React)

Feature-first, consuming the generated TS SDK and shared design tokens.
```
apps/web-admin/src/
├─ app/                         # Next.js App Router (routes = IA from UI §5/§8)
│  ├─ (auth)/                   # login
│  ├─ dashboard/ catalogue/ feed/ notifications/ crm/ analytics/
│  ├─ community/ campaigns/ team/ billing/ settings/
│  └─ platform/                 # super-admin (guarded)
├─ features/                    # feature modules (components + hooks + data)
│  └─ <feature>/{components,hooks,api,types}
├─ components/                  # shared UI (design-token-driven)
├─ lib/                         # api client wiring (packages/api-sdk-ts), auth, query cache
├─ styles/                      # CSS vars from packages/design-tokens
└─ tests/                       # component + e2e (Playwright)
```
Same **design tokens** and component semantics as the apps → one design language across surfaces (UI §17).

---

## 5. Flutter apps (`mobile/`) — clean architecture + shared packages

### 5.1 Shared packages (built once, used by both apps)
- **`design_system`** — generated `AppTheme` (Material 3 ColorScheme/TextTheme from tokens) + the component library (ProductCard, PostCard, buttons, states…). Light/dark via `ThemeMode`.
- **`api_client`** — **generated** Dart SDK from OpenAPI (typed endpoints, models, error envelope).
- **`core`** — Dio networking + interceptors (auth/refresh, request-id), secure storage, Result/Either error type, DI (get_it/injectable), env config.
- **`analytics`** — thin event-tracking wrapper (feeds Phase-5 events).

### 5.2 Per-app structure (feature-first, layered)
```
mobile/apps/customer_app/lib/
├─ main.dart
├─ app.dart                     # MaterialApp, router (go_router), theme
├─ router/                      # route table (mirrors IA)
├─ features/
│  ├─ auth/         { presentation/ application/ domain/ data/ }
│  ├─ discovery/    { ... }      # search, categories, scan
│  ├─ business_profile/
│  ├─ catalogue/    # grid, product detail
│  ├─ feed/         # home feed, post detail
│  ├─ community/
│  ├─ saved/
│  ├─ notifications/
│  └─ profile/      # me, consents, preferences, settings
└─ shared/                      # app-local widgets/helpers
```
- **Layering per feature:** `presentation` (screens/widgets + state) → `application` (state notifiers/use-cases) → `domain` (entities) → `data` (repositories over `api_client`).
- **State management: Riverpod** (recommended) — compile-safe, testable, less boilerplate than Bloc for our mostly-CRUD+feed surfaces. (Bloc is the alternative if the team prefers strict event/state formalism.)
- `admin_app/` mirrors this with its features (home/today, catalogue, create, engage, more) — **reusing `design_system`, `api_client`, `core` unchanged**, which is exactly why Flutter (ADR-02) pays off: two apps, one shared foundation.

---

## 6. Shared contracts & code generation (`packages/` + `tools/`)

The pipeline that keeps four clients in lockstep with one backend:

```
contracts/openapi.yaml  ──►  tools/gen-sdk-ts   ──►  packages/api-sdk-ts   (web)
                        └─►  tools/gen-sdk-dart ──►  mobile/packages/api_client (apps)

design-tokens/tokens.json ─► tools/build-tokens ─► CSS vars (web) + Dart theme (design_system)
```
- **Rule:** SDKs and theme files are **generated, never hand-edited** (a CI check fails if they drift from source). Backend DTOs are validated against the same OpenAPI (contract tests, API §16).
- A single command (`pnpm gen`) regenerates everything after a contract or token change.

---

## 7. Infrastructure & CI (`infra/`, `.github/`)

```
infra/terraform/        # modular: network, data (aurora/redis/s3), compute (ecs), edge (cloudflare), iam
infra/docker/           # Dockerfile.backend, Dockerfile.worker, Dockerfile.web, docker-compose.yml (local: pg+redis+minio+mailhog)
infra/k8s/              # LATER (Fargate→EKS seam)
.github/workflows/      # ci.yml (lint+test+contract+RBAC-negative-tests), build-images.yml, deploy-*.yml, mobile-build.yml
```
Local dev spins the whole backend stack via `docker-compose` (Postgres + Redis + MinIO as S3 + Mailhog as SES) so nothing external is needed to run tests.

---

## 8. Conventions (repo-wide)

| Aspect | Convention |
|---|---|
| **Naming** | TS: `kebab-case` files, `PascalCase` classes; Dart: `snake_case` files; DB: `snake_case` (DB §1) |
| **Tests** | co-located `*.spec.ts` (unit/integration) + `apps/*/test/e2e`; Dart `test/` per package; coverage gate in CI |
| **Env/secrets** | `.env.example` documents every var; real values via Secrets Manager/SSM (never committed) |
| **Commits/PRs** | Conventional Commits; PR template with the Phase-10 code-review checklist; CODEOWNERS per module |
| **Imports** | boundary lint (§3.2); no deep cross-module imports; no cross-package internals |
| **Versioning** | changesets for shared packages; API via URI version (API §15) |
| **Branching** | trunk-based with short-lived feature branches; protected `main`; CI required |

---

## 9. Why this shape maps 1:1 to everything before it

- **Bounded contexts (Phase 4)** → `modules/*` (backend) and `features/*` (clients) — same names, same seams.
- **DB contexts (Phase 5)** → each module owns its tables via `infrastructure/`; no cross-module table access.
- **API groups (Phase 6)** → controllers in each module's `api/`; OpenAPI in `contracts/` generates the SDKs.
- **Design system (Phase 7)** → `design_system` package + `design-tokens` single source → all surfaces.
- **Extraction triggers (ADR-01)** → the `*.public.ts` boundary is the pre-cut line for turning any module into a service.

---

## 10. Traceability & Next Phase

- This structure is the skeleton **Phase 9 (Roadmap)** sequences work into and **Phase 10 (Implementation)** fills in — starting with Block B0 foundation (`common/`, infra, CI, app shells) before any feature module.

**This document is the approval gate.** On approval I proceed to **Phase 9 — Development Roadmap** (sequencing Blocks B0–B4 into milestones with dependencies, workstreams, and delivery gates), and not before.

---

*End of Phase 8 — Folder Structure (Draft v0.1).*
