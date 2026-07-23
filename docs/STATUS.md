# SmartCatalogue AI — Project Status / Resume Point

> **Last updated:** 2026-07-24 (end of session 1)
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
| 10 | Implementation — **slice M0.1** | 🟡 **Built & verified — awaiting review** |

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

**Deliberately NOT built yet:** database/ORM layer, auth, RBAC, tenancy/RLS, queue, storage, design system, Flutter apps, web admin.

---

## 4. How to restart the environment

```bash
cd "/Users/devanshchauhan/Desktop/mobile application"   # quotes required — path has a space
pnpm install                 # only if node_modules is missing
pnpm stack:up                # needs Docker Desktop running (macOS: open -a Docker)
pnpm --filter @smartcatalogue/backend dev
curl http://localhost:3000/api/health
```

**Environment notes**
- Root scripts (`stack:*`, `build`, `lint`, `test`) live on the workspace root. From a subdirectory use `pnpm -w <script>`; `-w` fails outside the repo entirely.
- A separate **Supabase stack** (`supabase_*_lazydev`) from another project may be running. No conflict — it uses ports `54321–54327`; ours use `5432 / 6379 / 9000 / 9001 / 1025 / 8025`.
- `pnpm stack:reset` destroys local volumes if the DB needs a clean slate.
- **Open suggestion:** rename the project folder to remove the space (e.g. `smartcatalogue`). Spaces cause quoting pain and are known to break Android/iOS toolchains — relevant once the Flutter apps land in M0.4.

---

## 5. Bugs found & fixed during M0.1 (context for future debugging)

1. **`exactOptionalPropertyTypes`** caught an optional field set to `undefined` instead of omitted (error filter) — fixed with conditional spread.
2. **`incremental: true` + `deleteOutDir`** produced a *partial* `dist/` (2 of 11 files) because `tsc --noEmit` from `typecheck` poisoned the buildinfo. **Disabled `incremental` in `apps/backend/tsconfig.json` — do not re-enable without addressing this.**
3. Missing `class-validator` / `class-transformer` peers for `ValidationPipe`.
4. `pnpm stack:up` from a subdirectory gave a misleading `ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL` — solved via `tools/stack.sh` + `-w` documentation.
5. Port 3000 conflicts now emit actionable remediation instead of a raw stack trace.

---

## 6. Next up — slice M0.2 (Auth, RBAC, Tenancy & Database)

Scope for the next session:

1. **ORM decision with justification** — Prisma vs Drizzle, weighed specifically against our **RLS session-GUC** needs (`app.current_user_id`, `app.current_business_id` per request) and migration ergonomics.
2. **Initial migrations** — Identity & Access + Business contexts (see [DATABASE.md](architecture/DATABASE.md) §3–4): `users`, `oauth_identities`, `memberships`, `refresh_tokens`, `otp_challenges`, `team_invitations`, `businesses`, `business_settings`.
3. **RLS policies** as part of migrations, plus the connection-pooler GUC reset.
4. **Auth**: OTP + Google OAuth, JWT access tokens, **rotating refresh with reuse detection** (family revocation).
5. **RBAC**: `@Roles()` decorator + guard resolving business-scoped role from `memberships`.
6. **Tenancy middleware**: resolves `/businesses/{businessId}` scope → sets Postgres GUCs.
7. **🔒 RBAC negative-test suite** — customer token → `403` on every admin route, cross-tenant access → `403/404`; wired as a **required CI gate** (replaces the `security-gates` stub in `.github/workflows/ci.yml`).

**Exit gate for M0.2:** a customer principal is provably unable to reach any admin capability or another tenant's data, enforced at three layers (guard → query scoping → RLS) and proven by automated tests in CI.

---

## 7. Git

- Branch: `feat/m0.1-foundation-scaffold` (trunk-based; short-lived feature branches per [FOLDER_STRUCTURE.md](architecture/FOLDER_STRUCTURE.md) §8).
- `.env` files, `node_modules/`, `dist/`, and `infra/docker/.data/` are git-ignored. Only `.env.example` is tracked.
