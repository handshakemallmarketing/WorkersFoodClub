# Failure injection for the hosted logout cases (exact DDL, scope, bounds, cleanup)

Used only by hosted certification request 4, in the **test** database, for one synthetic member of one run. Source: `scripts/failure-injection.mjs`. Tests: `tests/node/failure-injection.test.mjs` (and the journey in `tests/e2e/member-session-browser.mjs`).

## Exact DDL
Run inside one transaction that starts with the three timeouts below. Values are illustrative here (label `synthetic-0123456789`, expiry 2026-12-28 12:00 UTC, an example session id); the real run substitutes its own generated label, an expiry 10 minutes after install, and the live member session id. A test renders this block from the code and fails if this document differs.

```sql
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '5s';
SET LOCAL idle_in_transaction_session_timeout = '10s';
-- also verified first: SELECT 1 FROM public.application_membership WHERE membership_id = '<the synthetic member>'
-- case (a): revocation fails
CREATE FUNCTION public.wfc_inject_0123456789_revoke_fn() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF now() < '2026-12-28T12:00:00.000Z'::timestamptz AND OLD.membership_id = 'synthetic-0123456789-sj2-m' THEN
    RAISE EXCEPTION 'injected logout failure (synthetic-0123456789)';
  END IF;
  RETURN NEW;
END $fn$;

CREATE TRIGGER wfc_inject_0123456789_revoke_trg BEFORE UPDATE ON public.member_session FOR EACH ROW WHEN (OLD.membership_id = 'synthetic-0123456789-sj2-m') EXECUTE FUNCTION public.wfc_inject_0123456789_revoke_fn();
-- case (b): the club session delete fails after revocation (installed separately, after case (a) has been dropped)
CREATE FUNCTION public.wfc_inject_0123456789_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF now() < '2026-12-28T12:00:00.000Z'::timestamptz AND EXISTS (SELECT 1 FROM public.member_session ms WHERE ms.session_id = OLD.member_session_id AND ms.membership_id = 'synthetic-0123456789-sj2-m') THEN
    RAISE EXCEPTION 'injected logout failure (synthetic-0123456789)';
  END IF;
  RETURN OLD;
END $fn$;

CREATE TRIGGER wfc_inject_0123456789_delete_trg BEFORE DELETE ON club.sessions FOR EACH ROW WHEN (OLD.member_session_id = 'member-session:abababababababababababababababababababababababababababababababab') EXECUTE FUNCTION public.wfc_inject_0123456789_delete_fn();
COMMIT;
```

## Why it can only affect this run's synthetic rows
1. The installer accepts only a membership id of the form `synthetic-<10 hex>-sj<1-6>-m` that starts with the run's own generated label; anything else (another run's member, a real member, a quoted-string trick) is refused before any SQL is built.
2. The trigger's `WHEN` clause names that one membership id (case a) or that one member session id (case b), so PostgreSQL does not even call the function for any other row.
3. The function body repeats the check, so the guard does not rest on `WHEN` alone.
4. The injection is inert after its expiry (`now() < expiry`), so a forgotten trigger cannot fail anything after ten minutes.
5. Tests show: another run's member, a non-synthetic member and the same run's other member all update and delete normally while the target row fails.

## Bounded waits
Install and cleanup both run in a transaction with `lock_timeout = 2s`, `statement_timeout = 5s` and `idle_in_transaction_session_timeout = 10s`; a lock timeout or statement timeout retries at most 3 (install) or 4 (cleanup) times with 0.4 s steps, so neither can wait longer than about 10 seconds, and a failure rolls back completely (a test holds an `ACCESS EXCLUSIVE` lock and shows that no function or trigger is left behind).

## Cleanup that does not depend on the runner
Three independent ways, any one sufficient. All are idempotent and touch only objects named `wfc_inject_*`.
1. The run's own `cleanupRun` (first step, before it deletes anything).
2. A separate one-off service from the same image: `RUNNER_MODE=cleanup`, `CLEANUP_LABEL=<label or all>`. It refuses unless it runs in the test project and environment, prints `CLEANUP_OK {...}` or `CLEANUP_FAILED`, and needs only that service's `DATABASE_URL`. A test runs the same tool in a separate process with only `DATABASE_URL` and the label.
3. Plain SQL for the owner's database console (replace `<hex>` with the 10 hex digits of the run label; for stray objects of unknown runs list first with `SELECT tgname, tgrelid::regclass FROM pg_trigger WHERE tgname LIKE 'wfc\_inject\_%';`):
```sql
BEGIN; SET LOCAL lock_timeout = '2s'; SET LOCAL statement_timeout = '5s';
DROP TRIGGER IF EXISTS wfc_inject_<hex>_revoke_trg ON public.member_session;
DROP TRIGGER IF EXISTS wfc_inject_<hex>_delete_trg ON club.sessions;
DROP FUNCTION IF EXISTS public.wfc_inject_<hex>_revoke_fn();
DROP FUNCTION IF EXISTS public.wfc_inject_<hex>_delete_fn();
COMMIT;
```
Even if none of them runs, the injection is inert after ten minutes.
