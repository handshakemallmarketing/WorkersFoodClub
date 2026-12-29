# Production Migration and Rollback Runbook (skeleton)

Not executable yet. Prerequisites: G06 (identity), G08 (restore proven), G09, G14. Existing Cloudflare services and records stay untouched until migration and recovery are proven.

Sections to complete: source/destination inventory; frozen input with checksums; export; isolated rehearsal; identity reconciliation; integrity checks; write-freeze or change capture; idempotent execution; production verification; DNS transition; monitoring; rollback.

**Rollback rule:** DNS rollback alone is insufficient once the new application has accepted customer writes, payments, orders or identity changes. The plan must include reverse reconciliation of records created after cutover.

Any DNS change, live data migration or cutover requires the owner's explicit approval.
