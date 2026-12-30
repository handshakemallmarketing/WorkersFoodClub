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
  IF clock_timestamp() < '2026-12-28T12:00:00.000Z'::timestamptz AND OLD.membership_id = 'synthetic-0123456789-sj2-m' THEN
    RAISE EXCEPTION 'injected logout failure (synthetic-0123456789)';
  END IF;
  RETURN NEW;
END $fn$;

CREATE TRIGGER wfc_inject_0123456789_revoke_trg BEFORE UPDATE ON public.member_session FOR EACH ROW WHEN (OLD.membership_id = 'synthetic-0123456789-sj2-m') EXECUTE FUNCTION public.wfc_inject_0123456789_revoke_fn();
-- case (b): the club session delete fails after revocation (installed separately, after case (a) has been dropped)
CREATE FUNCTION public.wfc_inject_0123456789_delete_fn() RETURNS trigger LANGUAGE plpgsql AS $fn$
BEGIN
  IF clock_timestamp() < '2026-12-28T12:00:00.000Z'::timestamptz AND EXISTS (SELECT 1 FROM public.member_session ms WHERE ms.session_id = OLD.member_session_id AND ms.membership_id = 'synthetic-0123456789-sj2-m') THEN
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
4. The injection is inert after its expiry, judged on the wall clock: the function compares `clock_timestamp()` (the real time of each row operation) with the expiry. `now()` is fixed at the start of a transaction, so it could never expire inside a long one; a test runs a transaction that began before the expiry and shows the injection inert after it. A forgotten trigger cannot fail anything after ten minutes.
4a. Exclusivity: the installer refuses unless ANOTHER database session holds the certification run lock (the advisory lock the certifier takes before touching any shared table and holds for the whole run; PostgreSQL releases it when that connection dies), and refuses when any other run's injection already exists. Without the run lock nothing is installed.
5. Tests show: another run's member, a non-synthetic member and the same run's other member all update and delete normally while the target row fails.

## Bounded waits
Install and cleanup both run in a transaction with `lock_timeout = 2s`, `statement_timeout = 5s` and `idle_in_transaction_session_timeout = 10s`; a lock timeout or statement timeout retries at most 3 (install) or 4 (cleanup) times with 0.4 s steps, so install cannot wait longer than 7.2 seconds (3 x 2 s plus 0.4 s and 0.8 s of back-off) and cleanup longer than 10.4 seconds (4 x 2 s plus 0.4, 0.8 and 1.2 s), excluding connection setup; the bounds are exported as `MAX_WAIT_MS` and a test measures real elapsed time against them, and a failure rolls back completely (a test holds an `ACCESS EXCLUSIVE` lock and shows that no function or trigger is left behind).

## Cleanup that does not depend on the runner
Three independent ways, any one sufficient. All are idempotent and touch only objects named `wfc_inject_*`.
1. The run's own `cleanupRun` (first step, before it deletes anything).
2. A separate one-off service from the same image: `RUNNER_MODE=cleanup`, `CLEANUP_LABEL=<the exact run label>` (`all` and patterns are refused). It first takes the certification run lock, which proves the run that installed the objects is no longer executing, and refuses with `RUN_STILL_ACTIVE` otherwise. It refuses unless it runs in the test project and environment, prints `CLEANUP_OK {...}` or `CLEANUP_FAILED`, and needs only that service's `DATABASE_URL`. A test runs the same tool in a separate process with only `DATABASE_URL` and the label, shows it refusing under a live run and working after the run's lock holder is gone. Removing strays of unknown runs is a separate owner-confirmed operation (`drop-strays --confirm-no-other-run`) that also refuses while a run is active; it is never part of ordinary cleanup.
3. Plain SQL for the owner's database console (replace `<hex>` with the 10 hex digits of the run label; use this only after confirming no certification is running, i.e. `SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND objid=7204099` is 0; for stray objects of unknown runs list first with `SELECT tgname, tgrelid::regclass FROM pg_trigger WHERE tgname LIKE 'wfc\_inject\_%';`):
```sql
BEGIN; SET LOCAL lock_timeout = '2s'; SET LOCAL statement_timeout = '5s';
DROP TRIGGER IF EXISTS wfc_inject_<hex>_revoke_trg ON public.member_session;
DROP TRIGGER IF EXISTS wfc_inject_<hex>_delete_trg ON club.sessions;
DROP FUNCTION IF EXISTS public.wfc_inject_<hex>_revoke_fn();
DROP FUNCTION IF EXISTS public.wfc_inject_<hex>_delete_fn();
COMMIT;
```
Even if none of them runs, the injection is inert after ten minutes.
