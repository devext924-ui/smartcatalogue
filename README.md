# SmartCatalogue AI

> One QR. One Business. Unlimited Customers.

A commercial B2B2C digital business platform: a QR-first product catalogue, an engagement Feed, a customer CRM, and cross-channel notifications — across an Admin app, a public Customer app, a Web dashboard, and one backend.

This repository is a **monorepo**. Design and planning documents live in [`docs/`](docs/); the phased build is tracked there.

## Repository layout

```
apps/
  backend/      NestJS modular monolith (API tier)
  worker/       async worker tier            (added M0.3)
  web-admin/    Next.js dashboard            (added later)
mobile/         Flutter workspace (Melos)     (added M0.4)
packages/
  config-eslint/  shared ESLint flat config
  contracts/      OpenAPI spec (source of truth)   (added Phase-10 API work)
  ...
infra/
  docker/       local dev stack (Postgres, Redis, MinIO, Mailhog)
  terraform/    AWS ap-south-1 (added later)
docs/           product & architecture documents (Phases 1–9)
```

See [`docs/architecture/FOLDER_STRUCTURE.md`](docs/architecture/FOLDER_STRUCTURE.md) for the full rationale.

## Prerequisites

- Node `>=20.11.0` (see `.nvmrc`)
- pnpm `9.7.0` — `corepack enable && corepack prepare pnpm@9.7.0 --activate`
- A container engine (Docker or Colima) — only for the **live** local stack. The database/RLS tests do **not** need it (they boot an embedded Postgres).

## Verify tenant isolation (no Docker required)

The fastest way to prove the backend works end-to-end against a real database:

```bash
pnpm install
pnpm --filter @smartcatalogue/backend test:int
```

This boots a throwaway PostgreSQL (via `embedded-postgres`), applies the real
migrations + Row-Level-Security policies, and asserts that cross-tenant reads and
writes are blocked at the database layer.

## Quickstart (live API + stack)

> Requires a running container engine before `stack:up` (Docker Desktop: `open -a Docker`, then wait ~30s; or Colima: `colima start`).

```bash
# 1. Install workspace dependencies
pnpm install

# 2. Start local infrastructure (Postgres, Redis, MinIO, Mailhog)
pnpm stack:up

# 3. Configure environment (app_user + owner/admin DB URLs)
cp .env.example apps/backend/.env

# 4. Create tables, the app_user role, and RLS policies (runs as the DB owner)
pnpm --filter @smartcatalogue/backend db:migrate

# 5. Run the backend in watch mode
pnpm --filter @smartcatalogue/backend dev

# Health checks
curl http://localhost:3000/api/health         # liveness
curl http://localhost:3000/api/health/ready    # readiness (DB probe)
```

The app connects as a non-superuser `app_user` so RLS binds; migrations run as the
owner (`DATABASE_ADMIN_URL`). See [ADR-012](docs/architecture/ADR-012-orm.md).

### Every command runs from inside the repo

All `pnpm` commands must be run from within the repository. From a fresh terminal:

```bash
cd "/Users/devanshchauhan/Desktop/mobile application"   # quotes required: the path contains a space
```

Running from outside gives `ERROR --workspace-root may only be used inside a workspace`.

### Running root scripts from a subdirectory

`stack:*`, `build`, `lint`, `test` etc. are defined on the **workspace root**. Running
`pnpm stack:up` from inside a package (e.g. `apps/backend`) fails with a confusing
`ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL  Command "stack:up" not found`.

Use the `-w` (workspace-root) flag, which works from any directory:

```bash
pnpm -w stack:up
```

## Common tasks

| Command | What |
|---|---|
| `pnpm test` | run all workspace unit tests |
| `pnpm lint` | lint all packages |
| `pnpm typecheck` | type-check all packages |
| `pnpm build` | build all packages |
| `pnpm stack:up` / `stack:down` | start / stop local infra |
| `pnpm --filter @smartcatalogue/backend test:int` | RLS tenant-isolation tests (embedded Postgres, no Docker) |
| `pnpm --filter @smartcatalogue/backend db:generate` | generate SQL migration from the Drizzle schema |
| `pnpm --filter @smartcatalogue/backend db:migrate` | apply migrations + provision `app_user` (runs as DB owner) |

## Build status

Implementation follows the [roadmap](docs/product/ROADMAP.md). Completed slices:
- **M0.1** — monorepo scaffold, typed config, health endpoint, CI, local stack.
- **M0.2** — three-wall security foundation, all proven Docker-free in CI (`test:int`, 24 checks):
  - **a** database layer (Drizzle) + Row-Level-Security tenant isolation;
  - **b** auth — OTP + Google OAuth, JWT access + rotating refresh with reuse detection;
  - **c** RBAC guard + HTTP tenancy interceptor + RBAC/cross-tenant negative-test gate.

## License

Proprietary — © SmartCatalogue AI. All rights reserved.
