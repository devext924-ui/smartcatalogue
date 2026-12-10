# SmartCatalogue AI — Project Status / Resume Point

> **Last updated:** 2026-12-10 (session 2 — slice M0.2a)
> **Purpose:** the single file to read when picking the project back up. Where we are, how to restart the environment, and exactly what comes next.

---

## 1. Where we are

| Phase | Deliverable | Status |
|---|---|---|
| 1 | [Product Requirements](product/PRD.md) | ✅ Approved |
| 2 | [User Stories](product/USER_STORIES.md) | ✅ Approved |
| 3 | [Feature Breakdown](product/FEATURE_BREAKDOWN.md) | ✅ Approved |
| 4 | [Architecture](architecture/ARCHITECTURE.md) | ✅ Approved |
| 5 | [Database Design](architecture/DATABASE.md) | ✅ Approved |
| 6 | [API Design](architecture/API_DESIGN.md) | ✅ Approved |
| 7 | [UI/UX Design](design/UI_UX.md) | ✅ Approved |
| 8 | [Folder Structure](architecture/FOLDER_STRUCTURE.md) | ✅ Approved |
| 9 | [Development Roadmap](product/ROADMAP.md) | ✅ Approved |
| 10 | Implementation — **slice M0.1** (foundation scaffold) | ✅ Built & verified |
| 10 | Implementation — **slice M0.2a** (database + RLS) | ✅ Built & verified |
| 10 | Implementation — **slice M0.2b** (auth: OTP/OAuth/JWT) | ✅ Built & verified |
| 10 | Implementation — **slice M0.2c** (RBAC + tenancy + gate) | ✅ Built & verified — **M0.2 exit gate met** |

**Working mode agreed:** implementation proceeds in small, reviewable slices; each slice is approved before the next begins.

---

## 2. Locked decisions (do not re-litigate)

- **Scope:** India-first / global-ready · Android-first (iOS fast-follow) · freemium SaaS · official WhatsApp in MVP · **commerce (orders/payments/checkout) deferred** but architected-for.
- **Stack:** Flutter (both apps) · NestJS/TypeScript · PostgreSQL (Aurora) + JSONB + RLS · AWS `ap-south-1` + Cloudflare edge + FCM push · Redis · Docker now / **Kubernetes later** (ECS Fargate first).
- **Architecture:** modular monolith + separate async worker tier, extractable along `*.public.ts` module boundaries.
- **North Star metric:** Monthly Active Engaged Businesses (MAEB).

---

## 3. What exists in code (slice M0.1)

Monorepo scaffold — pnpm workspaces + Turborepo (TS side; Melos reserved for Flutter).

```
package.json  pnpm-workspace.yaml  turbo.json  tsconfig.base.json  .env.example
packages/config-eslint/          shared ESLint flat config
apps/backend/                    NestJS skeleton
  src/main.ts                    bootstrap: helmet, /api prefix, URI versioning,
                                 CORS, strict ValidationPipe, EADDRINUSE guidance
  src/common/config/             zod-validated env, fail-fast on boot
  src/common/http/               response envelope, error filter, error codes, request-id
  src/modules/health/            /api/health + 3 unit tests
infra/docker/docker-compose.yml  Postgres · Redis · MinIO · Mailhog
tools/stack.sh                   cwd-independent stack wrapper w/ actionable errors
.github/workflows/ci.yml         lint → typecheck → test → build (+ security-gates stub)
```

**Verified working:** success envelope, error envelope, `X-Request-Id` correlation (inbound honoured), helmet headers, CI all-green, all 4 stack services healthy.

---

## 3a. What exists in code (slice M0.2a — database + RLS foundation)

ORM + tenant-isolation layer. **Drizzle on `postgres.js`** chosen over Prisma — see
[ADR-012-orm.md](architecture/ADR-012-orm.md) (ADR row added to ARCHITECTURE.md §11).

```
apps/backend/
  drizzle.config.ts                drizzle-kit config (offline generate)
  drizzle/0000_*.sql               8 tables: Identity (users, oauth_identities,
                                   memberships, refresh_tokens, otp_challenges,
                                   team_invitations) + Business (businesses,
                                   business_settings)
  drizzle/0001_rls_policies.sql    RLS: ENABLE+FORCE + tenant_isolation policy on
                                   memberships / business_settings / team_invitations
  src/common/ids/uuid.ts           UUIDv7 generator (+ 4 unit tests)
  src/common/database/
    enums.ts schema.ts             pgEnums + schema barrel (drizzle-kit entry)
    database.types.ts              Database type + DRIZZLE token
    tenant-context.ts              AsyncLocalStorage store (per-request tx)
    database.service.ts            db getter + runInTenantScope() + ping()
    database.module.ts             @Global; app connects as app_user; clean shutdown
    migrate.ts                     runMigrations(): provisions app_user + runs SQL
  src/scripts/db-migrate.ts        `db:migrate` CLI (owner runs migrations)
  src/modules/health/              + /api/health/ready (DB probe, 503 if down)
  test/integration/                embedded-postgres harness + RLS proof (6 checks)
```

**Three-wall tenancy (ADR-10), DB wall implemented:** app connects as a
**non-superuser `app_user` (`NOBYPASSRLS`)**; `runInTenantScope()` opens a
transaction and sets `app.current_business_id` via `set_config(..., is_local=true)`;
RLS policies filter every tenant query. Owner runs migrations (`DATABASE_ADMIN_URL`);
app only uses `DATABASE_URL`.

**Verified working (`pnpm --filter @smartcatalogue/backend test:int`, Docker-free):**
cross-tenant SELECT → 0 rows · cross-tenant INSERT → rejected by `WITH CHECK` ·
no-scope → default-deny · in-tenant write succeeds and stays isolated. Lint,
typecheck, 9 unit tests, build all green. **Wired as a required CI security gate.**

---

## 3b. What exists in code (slice M0.2b — authentication)

```
apps/backend/src/modules/identity/
  application/
    crypto.util.ts            random tokens, SHA-256, HMAC, constant-time compare
    token.service.ts          HS256 access tokens (jose) + spec
    refresh-token.service.ts  rotating refresh + reuse detection (family burn) + spec
    otp.service.ts            HMAC+pepper OTP, attempt-capped, const-time + spec
    google-verifier.ts        Google JWKS verifier port + jose adapter
    auth.service.ts           flows: OTP, Google, refresh, logout; token issuance
  infrastructure/identity.repository.ts   users/oauth/refresh/otp data access (root client)
  interface/auth.controller.ts + auth.dto.ts   /api/v1/auth/{otp/request,otp/verify,oauth/google,refresh,logout}
  identity.module.ts          factories wire config + adapt repo to store ports
```

- Access tokens are identity-only (authz resolved per request → instant revocation).
- Refresh rotation with **reuse detection**: replay of a rotated token burns the family.
- OTP codes: random, HMAC-with-pepper at rest, bound to challenge, attempt-capped, const-time.
- jose pinned to **v5** (dual CJS/ESM) — v6 is ESM-only and breaks the CJS build on Node 20.
- `OTP_DEV_ECHO` returns the code in non-prod; env validation forbids it in production.

## 3c. What exists in code (slice M0.2c — RBAC + HTTP tenancy)

```
apps/backend/src/common/auth/
  principal.ts            Principal, request augmentation, @CurrentUser
  roles.decorator.ts      @Roles(...) + ROLES_KEY (owner|manager|staff)
  jwt-auth.guard.ts       authN: Bearer -> verify -> req.principal (401)
  roles.guard.ts          authZ: resolve membership in :businessId, enforce roles (403)
  tenancy.interceptor.ts  wraps handler in runInTenantScope -> RLS-scoped queries
apps/backend/src/modules/identity/application/access.service.ts   RLS-scoped role resolver
apps/backend/src/modules/business/                 MembersService + MembersController
  interface: GET /api/v1/businesses/:businessId/members  (owner|manager only)
```

**M0.2 exit gate — MET & proven in CI:** the `test:int` suite (embedded Postgres,
Docker-free) runs **26 checks** across three walls — RLS isolation (6), auth incl.
refresh reuse detection + concurrency (10), and RBAC/tenancy negatives (10): a
customer and any cross-tenant actor are denied admin access; a manager is denied
owner-only routes; missing/invalid tokens → 401. Wired as a required CI security gate.

**Adversarial security review (14-agent workflow) — 3 findings fixed:** an OTP
attempt-cap TOCTOU (concurrent verifies bypassed the 5-try cap → brute-force), a
non-atomic refresh rotation (concurrent rotations minted two live tokens), and a
lost-update in the attempt counter. All three are now atomic single-statement
DB operations and are **regression-proven under real concurrency** (20 parallel
OTP guesses → exactly 5 reach compare; 2 parallel rotations → exactly 1 succeeds).

**Deliberately NOT built yet:** RLS on `businesses`/auth tables (public-read +
owner-write policies), rate limiting, SMS/email OTP delivery adapter, queue,
storage, design system, Flutter apps, web admin.

---

## 4. How to restart the environment

```bash
cd "/Users/devanshchauhan/Desktop/mobile application"   # quotes required — path has a space
pnpm install                 # only if node_modules is missing
```

**Run the RLS proof — needs NO Docker, NO running DB** (boots its own embedded Postgres):

```bash
pnpm --filter @smartcatalogue/backend test:int
```

**Run the API with a real DB** (needs a Postgres — see the Docker note below):

```bash
cp .env.example apps/backend/.env            # app_user + admin URLs
pnpm -w stack:up                             # Postgres/Redis/MinIO/Mailhog (needs a container engine)
pnpm --filter @smartcatalogue/backend db:migrate   # owner creates tables + app_user + RLS
pnpm --filter @smartcatalogue/backend dev
curl http://localhost:3000/api/health         # liveness
curl http://localhost:3000/api/health/ready    # readiness (DB probe)
```

**Environment notes**
- ⚠️ **Docker/Colima is no longer installed on this machine** (removed since session 1), so `pnpm stack:up` will fail until a container engine is restored (`brew install --cask docker` or `brew install colima docker && colima start`). The DB/RLS work does **not** need it — `test:int` uses embedded-postgres. Only running the live API + stack services does.
- The app connects as **`app_user`** (`DATABASE_URL`); migrations run as the **owner** (`DATABASE_ADMIN_URL`). This split is required for RLS to bind (ADR-012).
- Root scripts (`stack:*`, `build`, `lint`, `test`) live on the workspace root. From a subdirectory use `pnpm -w <script>`; `-w` fails outside the repo entirely.
- A separate **Supabase stack** (`supabase_*_lazydev`) from another project may be running. No conflict — it uses ports `54321–54327`; ours use `5432 / 6379 / 9000 / 9001 / 1025 / 8025`.
- Node: `.nvmrc` pins **20.11.0**; the `db:migrate` CLI's `.env` auto-load needs Node ≥ 20.12 and degrades gracefully below that (export the env or use `node --env-file`).
- **Open suggestion:** rename the project folder to remove the space (e.g. `smartcatalogue`). Spaces cause quoting pain and are known to break Android/iOS toolchains — relevant once the Flutter apps land in M0.4.

---

## 5. Bugs found & fixed during M0.1 (context for future debugging)

1. **`exactOptionalPropertyTypes`** caught an optional field set to `undefined` instead of omitted (error filter) — fixed with conditional spread.
2. **`incremental: true` + `deleteOutDir`** produced a *partial* `dist/` (2 of 11 files) because `tsc --noEmit` from `typecheck` poisoned the buildinfo. **Disabled `incremental` in `apps/backend/tsconfig.json` — do not re-enable without addressing this.**
3. Missing `class-validator` / `class-transformer` peers for `ValidationPipe`.
4. `pnpm stack:up` from a subdirectory gave a misleading `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL` — solved via `tools/stack.sh` + `-w` documentation.
5. Port 3000 conflicts now emit actionable remediation instead of a raw stack trace.

**M0.2a:**
6. **RLS custom-GUC empty-string trap.** Once `set_config('app.current_business_id', …, true)` runs on a (pooled) connection, the variable's *reset* value becomes `''` (empty string), **not** `NULL` — a PostgreSQL quirk. A later unscoped query then evaluated `''::uuid` and raised `22P02`. **Fix:** every policy coerces with `nullif(current_setting(…, true), '')::uuid`, so "no scope" is a clean default-deny. Keep this pattern on all future tenant tables.
7. The app role **must** be non-superuser with `NOBYPASSRLS` — a superuser/table-owner silently bypasses RLS. `migrate.ts` provisions `app_user` accordingly.

**M0.2b/c:**
8. **jose v6 is ESM-only** (`"type":"module"`, no `require` export) → `ERR_REQUIRE_ESM` under the CommonJS Nest build on Node 20.11. Pinned to **jose@^5** (dual CJS/ESM). Watch this when adding any dep.
9. Nest DI needs `emitDecoratorMetadata`, which esbuild/tsx does **not** emit — so the `test:int` harness (tsx + embedded-postgres, ESM) can't bootstrap the real Nest container. The RBAC suite therefore drives the guards/services **directly** against a real RLS-backed DB (constructs `RolesGuard`/`AccessService`, calls `canActivate`) rather than via HTTP. Full-HTTP e2e would need ts-jest + a Postgres **service container** (deferred; Docker is gone locally anyway).
10. A private field and a public method both named `refresh` on `AuthService` clashed (TS2300). Field renamed to `refreshTokens`.

**M0.2 security-review fixes (concurrency/atomicity):**
11. **OTP attempt-cap TOCTOU (critical).** `verify()` did read → check-cap → compare → increment as separate awaited calls, so N concurrent verifies all read `attempts=0` and bypassed the 5-try cap (brute-force of a 6-digit code). **Fix:** a single atomic `UPDATE otp_challenges SET attempts = attempts+1 WHERE … AND attempts < max RETURNING code_hash` gates every guess; consumption is a second atomic conditional UPDATE. Proven: 20 concurrent guesses → exactly 5 reach the compare.
12. **Refresh rotation TOCTOU (high).** `rotate()` did find → revoke → issue non-atomically, so concurrent rotations of one token minted two live tokens. **Fix:** `revoke` is now conditional (`WHERE revoked_at IS NULL`) and returns affected rows; 0 rows ⇒ another request already rotated ⇒ treat as reuse and burn the family. Proven: 2 concurrent rotations → exactly 1 succeeds.
13. **Lost-update in attempt counter (high).** The old `incrementOtpAttempts` was a read-then-write; folded into the atomic `registerOtpAttempt` statement (#11).

> Review also surfaced accepted deferrals (not bugs in M0.2): `businesses`/auth-table RLS, auth-route rate limiting, access-token denylist on logout — tracked in §6 follow-ups.

---

## 6. Next up — M0.3 (Queue, Events & Storage)

**✅ M0.2 COMPLETE (this session):** database + RLS (M0.2a), auth (M0.2b), RBAC +
tenancy + the security-gate negative suite (M0.2c). Exit gate met and proven in CI.

**▶ M0.3 — async + storage foundation:**
1. BullMQ queue + Redis connection; a worker tier process; a trivial job round-trip.
2. Domain event bus (in-process now, outbox-ready) — the engagement flywheel's spine.
3. Object storage (S3/MinIO) adapter + presigned uploads.
4. Health `ready` probe extended to Redis.

**Small follow-ups carried from M0.2 (do early in M0.3 or a M0.2d):**
- RLS policies for `businesses` (public-read + owner-write) and user-scoped auth tables.
- Rate limiting on auth routes (OTP request/verify, refresh) — abuse surface.
- SMS/email OTP **delivery** adapter (currently dev-echo only); wire into notifications.
- Replace per-request DB role lookups with a short-TTL cache once Redis lands.

---

## 7. Git

- Branch: `feat/m0.1-foundation-scaffold` (trunk-based; short-lived feature branches per [FOLDER_STRUCTURE.md](architecture/FOLDER_STRUCTURE.md) §8). Holds M0.1 + M0.2a; both committed here pending review.
- `.env` files, `node_modules/`, `dist/`, and `infra/docker/.data/` are git-ignored. Only `.env.example` is tracked.
