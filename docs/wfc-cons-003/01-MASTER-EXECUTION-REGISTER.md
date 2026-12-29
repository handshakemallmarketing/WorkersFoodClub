# WFC-CONS-003 Master Execution Register

Status: **NOT CERTIFIED — EVIDENCE OR DECISIONS OUTSTANDING**
Baseline taken: 2026-12-29 ~18:30 UTC. Update this file as work advances. Never write credential values here.

Evidence levels: DO directly observed · HR historically reported · LV locally verified · CI CI verified · HV hosted verified · IR independently reviewed · PV production verified · UV unverified.

## Baseline (refreshed 2026-12-29)
| Observation | Audit said | Now | Level |
|---|---|---|---|
| `main` | `cc03c66` | `cc03c66` (#184, 2026-12-27 22:14Z) | DO |
| #179, #183, #184 | merged | merged | DO |
| #185 backoffice | open | open, ready; head `6dbaa5d`, 13 commits, 29 files; mergeable state "unstable" (a `Vercel` status = failure; conformance and enrollment-contract success) | DO |
| #186 integrated experience | open | open, draft, base `feat/backoffice-foundation`; head `19e0f4d`, 40 commits, 91 files; checks success | DO |
| #187 CAI-001A audit | not listed | new, draft, base `main`, 1 commit, 5 files | DO |
| Survey recovery branch | exists | `feat/cai-001b-survey-recovery` tip `bf66e83` (2026-12-29 18:16Z), 5 ahead of `main`, 14 files | DO |
| Latest hosted candidate | `e8fe6ce` | see D-01: not an ancestor-descendant match of the #185 head | DO |
| Club Worker | v42 | v42 (`7535c8dd`), last upload 2026-12-26 23:14Z, source `api` | DO |
| Survey Worker | v5 | v5 (`75e16c48`), uploaded 2026-12-29 16:17Z by Wrangler | DO |
| Railway test | 7 services | 7 services | DO |
| Railway Live | 3 services, no web | 3 services (`live-postgres`, `live-db-backup`, `live-backup-watch`), no web | DO |
| Branches | n/a | 236 remote branches | DO |

## Unresolved discrepancies
- **D-01 hosted candidate vs #185 head.** `e90b4c4` < `6dbaa5d` (#185 head, 11 ahead) < `e8fe6ce` (38 ahead of #185 head). Railway recorded `e8fe6ce` on `feat/backoffice-foundation` but that branch tip is `6dbaa5d`, so the branch was reset/force-pushed or `e8fe6ce` lives elsewhere. `web-pr185` currently runs `e90b4c4` (redeployed 2026-12-29 16:18Z), 11 commits behind the #185 head. **No hosted evidence exists for the exact #185 head.**
- **D-02 Vercel status.** Vercel is retired but a `Vercel` commit status still reports on PR heads (failure on #185). Disconnect the Vercel Git integration (owner action) so it cannot mask real failures.
- **D-03 survey source is moving.** The survey Worker and its recovery branch changed today; reconcile only against a captured, hashed snapshot (see 04).

## Workstream status
| ID | Workstream | Status | Next step |
|---|---|---|---|
| A | Repository consolidation | Baseline done; `railway-move` has nothing unique (all backup/ and runbook files byte-identical on `main`; worker-app superseded by #184) | Complete the activity register (02) for the other 230+ branches |
| B | Backoffice (#185/#186) | Not started | Pull current-head review findings; reproduce defects; decide hosted re-certification need after D-01 |
| C | Survey consolidation | Not started | Capture survey Worker source hash; diff against recovery branch; read D1 schema read-only |
| D | Identity ownership | Specification drafted (05); not implemented | Confirm crosswalk rules against #185 code |
| E | Credential remediation | Register drafted (06); **owner declined rotation/revocation on 2026-12-29** | None until owner re-authorizes |
| F | Disaster recovery | Report drafted (07); **owner declined restore exercises on 2026-12-29** | None until owner re-authorizes |
| G | Railway readiness | Register drafted (08) | Read-only deploy-SHA verification |
| H | Commercial readiness | Scorecard skeleton (09) | Reconcile against WFC-BP-002 and #187 once readable |
| I | Migration / rollback | Runbook skeleton (11) | Needs D, F, G first |

## Gates
G01 partial · G02 partial · G03 not met · G04 not met · G05 not met · G06 not met · G07 not met (declined) · G08 not met (declined) · G09 not met · G10 not met · G11 not met · G12 not met · G13 not met · G14 not met · G15 not met.
