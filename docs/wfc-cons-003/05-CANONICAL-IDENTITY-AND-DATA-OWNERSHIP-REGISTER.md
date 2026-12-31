# Canonical Identity and Data Ownership Register (draft)

Principles: preserve member numbers and history; never merge identities on email, phone or unverified survey answers alone; administrative authority is independent of membership.

| Entity | System of record (proposed) | Link rule | Status |
|---|---|---|---|
| Canonical customer identity | PostgreSQL | verified crosswalk only | UV, verify against #185 code |
| Membership and member numbers | PostgreSQL (migrated from club D1) | member number is immutable | UV |
| Employees and operators | PostgreSQL employee-access tables | separate from membership | exists on `main` (`employee-access.mjs`); review UV |
| Legacy club accounts | club D1 (until cutover) | crosswalk with review queue (`crosswalk-review.mjs` on `main`) | UV |
| Survey participants | survey D1 | never auto-merged into members | UV |
| Guest buying-intent records | PostgreSQL (from #179/#182) | guest cookie only; no identity until verified | UV |
| Referral relationships | UV | attributable, auditable | UV |
| Orders and payments | PostgreSQL | out of scope until owner authorizes | not started |
| Product and inventory | PostgreSQL | | not started |
| Consent / communication prefs | per system; unify later | | UV |

Required capabilities to implement or verify: verified crosswalks, duplicate detection, quarantine and manual reconciliation, referential integrity, role-based access, idempotent migration, audit history, conflict resolution. Status of each: UV.

## Target authority and preservation rules (2026-12-30)

This is the approved integration direction, not a claim all migrations or implementations are complete. Authoritative enterprise Railway/PostgreSQL: verified member/household relationship and Member Number; canonical catalog spec/offer; lot/custody and allocated quantities; non-binding basket vs committed order vs qualified demand; payment obligations/immutable evidence, settlement, fulfillment/acceptance and audit. Employee authority and scope are separate from membership; no backoffice access merely because an account is linked. Cloudflare legacy account and survey D1 records are preserved as compatibility/intake pending verified unique crosswalk, provenance, consent, conflict quarantine, reconciliation and restore. R2 is media not catalog authority. No identity merge based on unverified phone/email/name alone, no competing write paths. One authority is the design requirement; independently prove E3–E6, reject cross-member and stale/duplicate events and verify isolated mapping/rollback. See [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md). No data migration, live financial activity or new policy authorized.
