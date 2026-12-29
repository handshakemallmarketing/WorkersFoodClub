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
