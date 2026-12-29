# WFC-CONS-003 Master Execution Register

Status: **NOT CERTIFIED — EVIDENCE OR DECISIONS OUTSTANDING**
Baseline taken 2026-12-29 ~18:30 UTC; refreshed after the merges listed below. Update this file as work advances. Never write credential values here.

Evidence levels: DO directly observed · HR historically reported · LV locally verified · CI CI verified · HV hosted verified · IR independently reviewed · PV production verified · UV unverified.

## Baseline (refreshed after the 2026-12-29 merges)
| Observation | Earlier baseline | Now | Level |
|---|---|---|---|
| `main` | `cc03c66` | `3c261fe` (merge of #187, after #185 as `fa03a7d`) | DO |
| #185 backoffice | open | **merged** as `fa03a7d` at head `6dbaa5d`; exact-head CI green; independent exact-head approval; three outdated review threads resolved with test evidence (14 of 14 and 9 of 9 browser checks at that head) | DO, LV, CI, IR |
| #186 integrated experience | open, draft | open, draft; head `19e0f4d`, runtime identical to hosted candidate `e8fe6ce` (docs-only difference); base retarget to `main` pending | DO |
| #187 CAI-001A audit and 001B exposure documents | draft | **merged** as `3c261fe` | DO, CI |
| #163 payment evidence hardening | open, draft | open, draft; not mergeable as is (see 12) | DO |
| Survey recovery branch | exists | `feat/cai-001b-survey-recovery`: Worker source, 17 tests, two repository-only defect fixes; code PR not yet opened | DO |
| Club Worker | v42 | v42, unchanged | DO |
| Survey Worker | v5 | v5 (16:17 UTC), unchanged; every change came from this account's own credentials | DO |
| Railway Live | 3 services, no web | 3 services (`live-postgres`, `live-db-backup`, `live-backup-watch`), no web service, no migration command | DO |

## Resolved or corrected discrepancies
- **D-01 hosted candidate vs #185 head: resolved.** `6dbaa5d` is an ancestor of `e8fe6ce`, and `e8fe6ce` is an ancestor of the #186 head. Between `6dbaa5d` and `e8fe6ce` the backoffice code (`api/backoffice.js`, `public/backoffice.js`, `lib/backoffice*`) is byte-identical, one line of `public/backoffice.html` differs, and no migration differs. The hosted run on `e8fe6ce` therefore covers #185's code by inclusion. No standalone hosted run of `6dbaa5d` exists and none is required while the code reaches production only through the #186 chain. An earlier version of this register said the branch was reset or force-pushed; the evidence does not support that.
- **D-02 Vercel status: open.** A `Vercel` commit status still reports failure on PR heads ("Deployment was blocked"). It is not a required check. Disconnecting the Git integration is an owner action.
- **D-03 survey source: reduced.** The recovered source is hashed and its HTML assets are verified against the deployed assets (see `docs/acquisition/CAI-001B-EXPOSURE.md`).

## Workstream status
| ID | Workstream | Status | Next step |
|---|---|---|---|
| A | Repository consolidation | #185 and #187 merged; `railway-move` has nothing unique | Classify the remaining branches |
| B | Backoffice (#185/#186) | #185 merged; #186 review and retarget in progress | Retarget #186 to `main`, verify diff and exact-head CI |
| C | Survey consolidation | Source recovered on a branch; exposure assessed | Open the code PR; deployment path needs owner approval |
| D | Identity ownership | Specification drafted (05) | Confirm crosswalk rules against the merged #185 code |
| E | Credential remediation | Tracked privately (06); no rotation has been authorized | Owner decision |
| F | Disaster recovery | Report drafted (07); no restore exercise authorized | Owner decision |
| G | Railway readiness | Register updated (08) | Owner action on Live backup service trigger branch |
| H | Commercial readiness | Scorecard skeleton (09) | Reconcile against WFC-BP-002 |
| I | Migration / rollback | Runbook skeleton (11) | Needs D, F, G first |

## Gates
G01 partial · G02 partial · G03 not met · G04 not met · G05 not met · G06 not met · G07 not met (declined) · G08 not met (declined) · G09 not met · G10 not met · G11 not met · G12 not met · G13 not met · G14 not met · G15 not met.
