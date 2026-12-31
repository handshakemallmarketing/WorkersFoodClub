# Production Migration and Rollback Runbook (skeleton)

Not executable yet. Prerequisites: G06 (identity), G08 (restore proven), G09, G14. Existing Cloudflare services and records stay untouched until migration and recovery are proven.

Sections to complete: source/destination inventory; frozen input with checksums; export; isolated rehearsal; identity reconciliation; integrity checks; write-freeze or change capture; idempotent execution; production verification; DNS transition; monitoring; rollback.

**Rollback rule:** DNS rollback alone is insufficient once the new application has accepted customer writes, payments, orders or identity changes. The plan must include reverse reconciliation of records created after cutover.

Any DNS change, live data migration or cutover requires the owner's explicit approval.

## Mandatory M05 cutover preconditions (2026-12-30)

This runbook is still not executable. Apply E1–E9 from the [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) and detailed [cutover checklist](../consolidation/CUTOVER.md); only a frozen independently certified combined candidate plus separate exact-release and live-domain approval can start the window. Prepare source/destination lineage and all writers/schedules, approved credentials and read-only metadata privately, immutable input digests and counts, isolated export/import rehearsal, verification of Member Numbers/crosswalk/quarantine, inventory/obligations/payments/audit, source/target mapping and no drift. Prove write-freeze or change capture, idempotent preflight/migration, safe recovery, no dual writes and reverse reconciliation for any new post-cutover identity/stock/order/financial record. Specify measurable abort triggers (authorization failure, mismatched counts/checksums/invariants, stale runtime, login/checkout failure, scheduler duplicates, rollback unproven), named decision owner and restore scope/time. Preserve current Worker and its data; never use DNS rollback alone after writes. Record test, rollback and reconciliation evidence; nothing is executed by this document.
