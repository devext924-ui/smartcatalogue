# ADR-012 — ORM: Drizzle (on postgres.js), not Prisma

- **Status:** Accepted — implemented in milestone M0.2a
- **Context:** ADR-04 (PostgreSQL + RLS) and ADR-10 (defense-in-depth multi-tenancy: app RBAC → query scoping → Row-Level Security)
- **Decision owner:** backend

## 1. The decision

Use **Drizzle ORM** over the **`postgres.js`** driver as the data-access layer for the
NestJS backend. Do **not** use Prisma.

This is driven almost entirely by one hard requirement: **PostgreSQL Row-Level
Security must bind on every tenant query**, and RLS binds through a
*per-connection session variable* that the ORM must let us set **on the same
connection, inside the same transaction** as the query.

## 2. The requirement that forces the choice

Our tenant isolation (ADR-10, third wall) works like this:

```sql
-- policy on every business-owned table
USING (business_id = nullif(current_setting('app.current_business_id', true), '')::uuid)
```

For that to return the right rows, each request must, on the connection it is
about to query with:

```sql
SELECT set_config('app.current_business_id', $1, true);  -- is_local = true (SET LOCAL)
```

`is_local = true` scopes the variable to the current **transaction**, so it is
automatically cleared on commit/rollback and can never leak to the next request
that borrows the pooled connection. This means the ORM must give us:

1. an explicit **transaction** we control, and
2. the guarantee that the `set_config` call **and** every subsequent query in
   that unit of work run on the **same physical connection**.

## 3. Why not Prisma

| Concern | Prisma | Consequence for us |
|---|---|---|
| Per-connection session state | Prisma manages its own connection pool; `$executeRaw('SET …')` is **not guaranteed to hit the same connection** as the next query unless wrapped in `$transaction`, and interactive-transaction semantics have historically fought with `SET LOCAL`. | RLS GUC could be set on connection A and the query run on connection B → **wrong tenant or zero rows**. The failure is silent and intermittent — the worst possible failure mode for a security control. |
| RLS as a first-class pattern | Community pattern is "wrap every call in `$transaction` + `$executeRawUnsafe('SET LOCAL …')`", i.e. you bypass the nice Prisma client and hand-roll raw SQL anyway. | We'd pay Prisma's weight and still write the raw plumbing. |
| Engine / driver | Separate query engine (historically a Rust binary; newer driver adapters help but add surface area). | More moving parts between us and `set_config`; harder to reason about connection identity. |
| Migrations vs roles | Prisma Migrate assumes it owns the schema and runs as a privileged role; wiring a **separate non-superuser, `NOBYPASSRLS` app role** is against the grain. | We need owner-runs-migrations / app-connects-as-least-privilege (see §5). |

Prisma is excellent for app-level data access; it is simply not aligned with a
**database-enforced** tenancy model built on session GUCs.

## 4. Why Drizzle + postgres.js

- **Thin, SQL-first.** Drizzle is a typed query builder, not an engine. What we
  write maps directly to SQL, so reasoning about *which connection* and *which
  transaction* a statement runs on is straightforward.
- **Transactions give a bound handle.** `db.transaction(async (tx) => …)` yields
  a `tx` that is pinned to one connection. We run `set_config(..., true)` and all
  tenant queries through that same `tx` — exactly what RLS needs. This is
  implemented once in `DatabaseService.runInTenantScope()` and every repository
  simply reads `DatabaseService.db` (the active `tx` if scoped, else the root
  client), so isolation is automatic and not per-query boilerplate.
- **`postgres.js` driver.** Fast, well-maintained, first-class Drizzle support,
  and `prepare: false` keeps us compatible with transaction-mode poolers
  (PgBouncer / RDS Proxy) we'll want at scale.
- **Migrations are plain SQL.** `drizzle-kit generate` emits readable `.sql`, and
  `generate --custom` lets us hand-write the RLS policies as a first-class,
  version-controlled migration — no ORM abstraction hiding the security rules.
- **AsyncLocalStorage fit.** The `tx` lives in an `AsyncLocalStorage` store for
  the request, so nested service/repository calls transparently share the
  tenant-scoped connection.

## 5. Consequences

- The app connects as a **non-superuser role (`app_user`) with `NOBYPASSRLS`** —
  a superuser or the table owner bypasses RLS, which is the #1 reason RLS
  "silently doesn't work". Migrations run separately as the owner
  (`DATABASE_ADMIN_URL`); the app only ever uses `DATABASE_URL` (`app_user`).
- We own a small amount of plumbing (`DatabaseService`, tenant context) instead
  of getting it from a framework — but it is ~100 lines, fully tested, and the
  thing it guarantees is a security boundary we must understand anyway.
- RLS correctness is **proven in CI**: `test:int` boots an embedded PostgreSQL
  (no Docker) and asserts cross-tenant reads and writes are blocked. This is a
  required security gate.
- Trade-off accepted: Drizzle's relational-query ergonomics are younger than
  Prisma's. For our schema (explicit joins, cursor pagination, JSONB) this is a
  non-issue; where we want richer loading we add it explicitly.

## 6. Revisit if

- We drop database-enforced RLS in favour of application-only tenant scoping
  (we won't — it's an ADR-10 pillar), **or**
- Drizzle can no longer keep pace with the schema's needs. In that case the
  `*.schema.ts` + `DatabaseService` seam is the single place that changes;
  repositories depend on `DatabaseService`, not on Drizzle directly.
