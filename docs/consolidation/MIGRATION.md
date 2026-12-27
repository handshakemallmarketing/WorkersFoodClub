# D1 to PostgreSQL migration and identity crosswalk

Tool: `worker-app/tools/migrate-d1.mjs`. Rehearsal data: `worker-app/tools/synthetic-d1.mjs` (fake, deterministic). Tests: `worker-app/test/migration.test.mjs`.

## Rules the tool enforces

| Rule | Behaviour |
|---|---|
| Forward-only, repeatable | Rows are inserted with their D1 ids (`ON CONFLICT DO NOTHING`). A row that already exists is compared, never overwritten. A difference is reported as **drift** and fails the run. |
| One transaction | A dry run (default) does everything and rolls back. `--apply` commits only if reconciliation is clean. A failure part-way (tested with an injected one) leaves nothing behind. |
| Ids and clocks | Ids and the D1 timestamp text are preserved. Identity sequences are moved to `max(id)+1` so new rows never collide. |
| Sessions and one-time tokens | **Not migrated, deliberately.** Everyone signs in again; pending verify/reset/confirm links must be requested again. |
| Passwords | `pw_hash`/`pw_salt` are carried unchanged: same PBKDF2-SHA256 algorithm and parameters run in both places, so members keep their passwords and authentication is not weakened. They are never printed, logged or put in the report (tested). |
| `is_admin` | Imported as `0`; the column can only hold 0. Former admins are listed in `legacy_admin_review` for the governance process. Club administration comes from the employee path (canonical grants checked per request), never from this flag, and needs no membership. |
| Canonical tables | Read-only. The crosswalk writes only `club.identity_crosswalk`. A club signup never creates or edits a membership. |
| Reconciliation | Per table: source rows, inserted, already present, drift; relationship checks (votes -> items, login history -> accounts, audit actors, member votes -> accounts); a content digest per table over the source's primary keys. Any problem fails the run. The report contains counts only, no emails. |
| Images | Rows keep `image_v`; objects stay at key `items/<id>`. See the R2 decision in README. |

## Crosswalk states

`NO_MATCH` (club-only login), `PROPOSED` (exactly one non-ended canonical membership came from a **verified** application with the same email, compared case-insensitively), `QUARANTINED` (club email unverified, or more than one membership shares the email), `CONFIRMED` / `REJECTED` (human decision; `CONFIRMED` requires `reviewed_by` and `reviewed_at` by database constraint, and re-runs never overwrite either).

## Rehearsal evidence (synthetic data, PostgreSQL 16, this branch)

`pnpm --filter wfc-club-site test`: 34 tests pass, including: dry run changes nothing; failure after three tables rolls everything back; second run inserts 0 and reports no drift; renamed source item is reported and not applied; vote pointing at a missing item fails the run; sequences continue at 8 / 6; crosswalk against the **real** canonical schema (all 46 migrations applied by `scripts/migrate.mjs`): case-insensitive unique match PROPOSED, two memberships sharing an email QUARANTINED, ended membership and same-name/admin accounts NO_MATCH, canonical `application_membership` byte-identical before and after, confirmation without a reviewer rejected by the database, a human CONFIRMED survives a re-run. (The test copies the canonical rows it created into the club test database because the two scratch databases are separate; production has them in one database.)

## Running it against real data (not done; needs approval)

Minimum needed: a D1 export of the seven tables (today: 1 account, 15 items, 1 vote), read once, by the owner, kept off GitHub. Steps: dry run, read the report, `--apply` on the **test** environment first, then repeat on Live during cutover (CUTOVER.md). No export or credential was requested or used in this work.
