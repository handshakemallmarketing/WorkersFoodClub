# Disaster Recovery Certification Report

**Result: G08 NOT MET. Restore has not been demonstrated for any store.**
**Owner decision 2026-12-29: restore exercises and a survey backup job NOT authorized. Nothing below was executed.**

| Store | Backup exists | Restore proven | Notes |
|---|---|---|---|
| Test PostgreSQL | yes: nightly `pg_dump` to a backup bucket, ran through 2026-12-29 03:02Z | **no** | job is on a `main` commit |
| Live PostgreSQL | **no** | no | database empty; backup bucket empty; schedules parked to 29 Feb; no volume backup (workspace not Pro) |
| Club D1 | yes: nightly export to a backup bucket, ran 2026-12-29 03:31Z | **no** | export locks the database during the run; a D1 Time Travel bookmark is available (observed 2026-12-29), retention period UV |
| Survey D1 | **no job exists** | no | created 2026-12-29; holds a small amount of data (2 campaigns, 1,000 codes, 1 response); a D1 Time Travel bookmark is available (observed 2026-12-29), retention period UV |
| R2 objects | UV | no | club items bucket had 0 images when last counted |
| App config / schema history | in git | no | |

Restore criteria to apply when authorized: integrity, checksums, schema completeness, migration manifest, record counts, referential integrity, identity consistency, app accessibility, recovery time, recovery point, alerting, cleanup. Restore only into new scratch databases, never into the original.

Distinguish: backup created ≠ restore proven; code rollback ≠ database recovery ≠ rollback after new production writes.

## Observed 2026-12-29 ~20:00 UTC
- Nightly runs of the test PostgreSQL and club D1 jobs completed on 2026-12-29 (about 03:02Z and 03:31Z).
- The two watchdog services were last recorded running on 2026-12-28 (15:20Z and 15:41Z). **A run on 2026-12-29 was not observed.** Cause UV; treat watchdog coverage as unproven until a run is seen. Closure: observe the next scheduled run or a manual run.
- A backup upload is not proof of recoverability; no restore has been performed.
