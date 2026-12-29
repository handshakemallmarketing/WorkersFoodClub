# Disaster Recovery Certification Report

**Result: G08 NOT MET. Restore has not been demonstrated for any store.**
**Owner decision 2026-12-29: restore exercises and a survey backup job NOT authorized. Nothing below was executed.**

| Store | Backup exists | Restore proven | Notes |
|---|---|---|---|
| Test PostgreSQL | yes: nightly `pg_dump` to bucket `db-backups/test/`, ran through 2026-12-29 03:02Z | **no** | job is on a `main` commit |
| Live PostgreSQL | **no** | no | database empty; bucket `live-db-backups` empty; schedules parked to 29 Feb; no volume backup (workspace not Pro) |
| Club D1 | yes: nightly export to `db-backups/d1-live/`, ran 2026-12-29 03:31Z | **no** | export locks the database during the run; D1 Time Travel retention for this DB UV |
| Survey D1 | **no job exists** | no | created 2026-12-29 |
| R2 objects | UV | no | club items bucket had 0 images when last counted |
| App config / schema history | in git | no | |

Restore criteria to apply when authorized: integrity, checksums, schema completeness, migration manifest, record counts, referential integrity, identity consistency, app accessibility, recovery time, recovery point, alerting, cleanup. Restore only into new scratch databases, never into the original.

Distinguish: backup created ≠ restore proven; code rollback ≠ database recovery ≠ rollback after new production writes.
