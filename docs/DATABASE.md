# Database access

Every `/api` function reads `DATABASE_URL` (PostgreSQL, hosted on Railway) and queries it through `lib/pg-sql.js`, a tagged-template wrapper over the standard `pg` driver. Endpoints still write ``sql`SELECT ... ${value}` `` and `sql.transaction([...])`; tests keep injecting their own `sql` through `options.sql`.

- TLS is on for remote hosts and off for `localhost` and `*.railway.internal`. Certificates are not pinned by default (Railway's proxy presents a self-signed one); set `DATABASE_SSL_REJECT_UNAUTHORIZED=true` to require a verified certificate. `sslmode=disable` in the URL turns TLS off.
- Each function instance keeps a small pool (3 connections; `DATABASE_POOL_MAX` changes it). Use Railway's private hostname if the function runs where it can reach it, otherwise the public proxy URL.
- To run the live-database check for the wrapper: `PG_SQL_TEST_URL=postgresql://... node --test tests/node/pg-sql.test.mjs` (it creates and drops a table named `pg_sql_t`).
- Migrations are the plain SQL files in `packages/durability/sql/`, applied in order with `psql`; `pnpm migrations:verify` checks them against `MANIFEST.sha256`.
