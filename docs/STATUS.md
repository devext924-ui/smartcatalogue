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
| 10 | Implementation — **slice M0.2a** (database + RLS) | 🟡 **Built & verified — awaiting review** |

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

**Deliberately NOT built yet:** auth (OTP/OAuth/JWT), RBAC guard, HTTP tenancy
middleware, RLS on `businesses`/auth tables, queue, storage, design system,
Flutter apps, web admin.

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

---

## 6. Next up — rest of M0.2 (Auth & RBAC)

**✅ M0.2a (done, this session):** ORM decision (ADR-012) · Identity + Business
migrations · RLS policies + GUC reset · `app_user` role · tenant-scope mechanism ·
embedded-postgres RLS proof wired as a CI gate.

**▶ M0.2b — Auth (next slice):**
1. OTP (phone/email) + Google OAuth sign-in.
2. JWT **access** tokens + **rotating refresh with reuse detection** (family revocation via `refresh_tokens.family_id`).
3. Endpoints + request/response envelopes per [API_DESIGN.md](architecture/API_DESIGN.md); hash OTP/refresh tokens at rest (columns already exist).

**▶ M0.2c — RBAC & HTTP tenancy:**
4. `@Roles()` decorator + guard resolving the business-scoped role from `memberships`.
5. **Tenancy interceptor/middleware**: resolve `/businesses/{businessId}` scope → wrap the request in `DatabaseService.runInTenantScope()` so the GUCs are set (the mechanism is already built in M0.2a).
6. RLS policies for `businesses` (public-read + owner-write) and the user-scoped auth tables.
7. **🔒 RBAC negative-test suite** — customer token → `403` on every admin route, cross-tenant access → `403/404`; added to the `security-gates` CI job (which now already runs the RLS proof).

**Exit gate for M0.2:** a customer principal is provably unable to reach any admin capability or another tenant's data, enforced at three layers (guard → query scoping → RLS) and proven by automated tests in CI. *(DB layer proven in M0.2a.)*

---

## 7. Git

- Branch: `feat/m0.1-foundation-scaffold` (trunk-based; short-lived feature branches per [FOLDER_STRUCTURE.md](architecture/FOLDER_STRUCTURE.md) §8). Holds M0.1 + M0.2a; both committed here pending review.
- `.env` files, `node_modules/`, `dist/`, and `infra/docker/.data/` are git-ignored. Only `.env.example` is tracked.
