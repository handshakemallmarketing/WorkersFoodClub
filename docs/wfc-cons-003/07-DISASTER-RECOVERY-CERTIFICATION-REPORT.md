# Disaster Recovery Certification Report

**Result: G08 NOT MET. Restore has not been demonstrated for any store.**
**Owner decision 2026-12-29: restore exercises and a survey backup job NOT authorized. Nothing below was executed.**
**Evidence refreshed read-only 2026-12-29 22:15Z against `main` fcc8d88 (Railway deployment records, Cloudflare D1 and R2 listings).**

| Store | Backup exists | Restore proven | Notes |
|---|---|---|---|
| Test PostgreSQL | yes: nightly `pg_dump` to a backup bucket, ran through 2026-12-29 03:02Z | **no** | job is on a `main` commit |
| Live PostgreSQL | **no** | no | database empty; backup bucket empty; schedules parked to 29 Feb; no volume backup (workspace not Pro) |
| Club D1 | yes: nightly export to a backup bucket, ran 2026-12-29 03:31Z | **no** | export locks the database during the run; D1 Time Travel retention for this DB UV |
| Survey D1 | **no job exists** | no | created 2026-12-29 |
| R2 objects | UV | no | club items bucket had 0 images when last counted |
| App config / schema history | in git | no | |

Restore criteria to apply when authorized: integrity, checksums, schema completeness, migration manifest, record counts, referential integrity, identity consistency, app accessibility, recovery time, recovery point, alerting, cleanup. Restore only into new scratch databases, never into the original.

Distinguish: backup created ≠ restore proven; code rollback ≠ database recovery ≠ rollback after new production writes.

## Refreshed inventory (2026-12-29 22:15Z, read-only)

| Item | Observed |
|---|---|
| Railway volume backups, test and Live PostgreSQL | none, no schedules (both lists empty) |
| Test dump job | daily 03:00 UTC; last recorded run 2026-12-29 03:02Z, success; retention in code is 30 days with the newest 7 always kept |
| Club D1 export job | daily 03:30 UTC; last recorded run 2026-12-29 03:31Z, success |
| Test dump watchdog | daily 15:20 UTC; **last recorded run 2026-12-28 15:20Z; no run recorded for 2026-12-29, cause unknown** |
| Club D1 watchdog | daily 15:40 UTC; **last recorded run 2026-12-28 15:41Z; none recorded for 2026-12-29, cause unknown** |
| Live dump job and Live watchdog | schedules parked at 29 Feb; last recorded runs from the 2026-12-26 move; Live database holds no business data |
| Survey D1 | 1 database, about 0.2 MB, created 2026-12-29; **no export job, no Time Travel evidence read** |
| Cloudflare R2 | 2 buckets: the club items bucket (created 2026-12-26) and one created 2026-12-29 14:34Z for a recovery test by another session; neither was read or changed here |

**Findings**
1. The watchdog is the control that tells the owner a backup is missing. Both watchdogs have no recorded run for today although their schedule has passed by about 7 hours. Until the cause is known, a silent backup failure would not be reported. Needs the service logs (owner or log access) before this can be called working.
2. Backup job trigger branches differ: the test dump and D1 export deploy from `main`, the two watchdogs from `railway-move`. The Live services' trigger branch cannot be read. A merge or a branch deletion can change what runs; one owner should fix the branch for every recurring service (see register 08).
3. The only backup copy of every store sits in one provider account family. Loss of Railway or Cloudflare access removes both the database and its backup (see the independence plan below).
4. No dump has ever been restored, so none of the rows above show a recovery point or recovery time.

## Isolated restore readiness (prepared, not executed)

Applies to each store with a backup artifact: test PostgreSQL dump, club D1 export. Survey D1 first needs an export job (owner decision O-09).

| Item | Plan |
|---|---|
| Source | newest object under the store's backup prefix, read-only; record name, size and checksum before use |
| Destination | a new scratch database that does not exist yet (a throwaway local PostgreSQL 16 for the dump, a throwaway local SQLite for the D1 export); never an existing test or Live database |
| Cost | none for the local exercise; a hosted scratch database needs owner approval for any paid resource |
| Credentials | read access to the backup bucket only; supplied by the owner as a session credential, never written to the repository |
| Integrity checks | file checksum against the recorded value; `pg_restore --list` then restore; no error output |
| Schema check | compare every `filename` and `sha256` row of the restored `schema_migration` table with `packages/durability/sql/MANIFEST.sha256`; none missing, none different. `scripts/verify-migration-manifest.mjs` only checks the repository files against the manifest and opens no database, so it stays a separate repository-integrity check |
| Data checks | row counts per table against a count taken from the source at dump time; sequence values; referential integrity (`backup/restore-checks.sql` is the existing check set) |
| Application check | start the application against the restored database in preview mode and run the read-only journeys |
| Time | record start and end of download, restore and checks: recovery time; the dump timestamp: recovery point |
| Alerts | stop the watchdog's source for a scratch bucket and confirm an alert mail arrives |
| Cleanup | drop the scratch database, delete the downloaded artifact, record the verification |

## Infrastructure-independent recovery plan (proposed; needs owner approval)

Aim: recover the business if any one of Railway, Cloudflare or GitHub is lost.
- **Second copy:** a periodic copy of each encrypted dump and D1 export to storage under a different provider and a different account, written with an append-only credential, so that a compromised job credential cannot delete history.
- **Encryption:** encrypt before copying (age or gpg); the private key is held offline by two named owners, not in any hosted service.
- **Configuration:** the repository already holds code and migrations; store a sealed, offline list of the variable names and where each value is issued, never the values. A lost secret is reissued, not restored.
- **Repository:** GitHub stays the single authoritative repository; a mirror, if wanted, is a read-only push target, not a development remote.
- **Test:** restore from the second copy into a scratch database once per quarter and record the result here.
- **Cost:** a small object store plan; no resource is created until the owner approves.

## Reconciled historic observation from PR #191 — 2026-12-30

At #191 head `c04a955fe3638d1390d2771b6b54d58a55f9ed94`, the original ownership session reported observing a D1 Time Travel bookmark for each club and survey database at about 20:00 UTC on 2026-12-29. The later 22:15Z refresh did not read those bookmarks. This is historical reported evidence, not independent confirmation, retention proof or restore proof. Missing watchdog runs (last recorded 2026-12-28; 2026-12-29 not observed) are already described in the later inventory above; recheck actual authorized metadata. No backup job, restore, provider, credential or infrastructure operation is authorized. The ownership role mapping from #191 is consolidated in [master execution register 01](01-MASTER-EXECUTION-REGISTER.md) to avoid creating a duplicate register. See E7–E9 in the standing enterprise recovery baseline.
