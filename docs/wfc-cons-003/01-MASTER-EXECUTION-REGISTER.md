# WFC-CONS-003 Master Execution Register

Status: **NOT CERTIFIED — EVIDENCE OR DECISIONS OUTSTANDING**
Baseline taken 2026-12-29 ~18:30 UTC; refreshed after the merges listed below. Update this file as work advances. Never write credential values here.

Evidence levels: DO directly observed · HR historically reported · LV locally verified · CI CI verified · HV hosted verified · IR independently reviewed · PV production verified · UV unverified.

## Baseline (refreshed after the 2026-12-29 merges)
| Observation | Earlier baseline | Now | Level |
|---|---|---|---|
| `main` | `cc03c66` | `f18d565` (after #185 `fa03a7d`, #187 `3c261fe`, #188 `f18d565`); `conformance` green on each | DO, CI |
| #185 backoffice | open | **merged** as `fa03a7d` at head `6dbaa5d`; exact-head CI green; independent exact-head approval; three outdated review threads resolved with test evidence (14 of 14 and 9 of 9 browser checks at that head) | DO, LV, CI, IR |
| #186 integrated experience | open, draft | open, draft; base now `main`; head `19e0f4d`; the three findings of the earlier CHANGES_REQUESTED review are fixed and pass at this head (44 of 44 node tests, 10 of 10 browser ordering checks); merged into current `main` it equals hosted candidate `e8fe6ce` outside `docs/` and has no migration difference; **independent re-review requested, not yet given** | DO, LV, CI |
| #187 CAI-001A audit and 001B exposure documents | draft | **merged** as `3c261fe` | DO, CI |
| #163 payment evidence hardening | open, draft | open, draft, **not to be merged**; replaced by #189 (see `docs/remediation/PR-163-RECONCILIATION.md`) | DO |
| #189 payment evidence immutability (replaces #163) | n/a | open, ready; head `9097eb6`; local conformance 1180 of 1180; `conformance` green; migration 041 not applied anywhere; independent review pending | DO, LV, CI |
| Survey recovery branch | exists | `feat/cai-001b-survey-recovery`: Worker source, 17 tests, two repository-only defect fixes; code PR not yet opened | DO |
| Club Worker | v42 | v42, unchanged | DO |
| Survey Worker | v5 | v5 (16:17 UTC), unchanged; every change came from this account's own credentials | DO |
| Railway Live | 3 services, no web | 3 services (`live-postgres`, `live-db-backup`, `live-backup-watch`), no web service, no migration command | DO |

## Resolved or corrected discrepancies
- **D-01 hosted candidate vs #185 head: resolved.** `6dbaa5d` is an ancestor of `e8fe6ce`, and `e8fe6ce` is an ancestor of the #186 head. Between `6dbaa5d` and `e8fe6ce` the backoffice code (`api/backoffice.js`, `public/backoffice.js`, `lib/backoffice*`) is byte-identical, one line of `public/backoffice.html` differs, and no migration differs. The hosted run on `e8fe6ce` therefore covers #185's code by inclusion. No standalone hosted run of `6dbaa5d` exists and none is required while the code reaches production only through the #186 chain. An earlier version of this register said the branch was reset or force-pushed; the evidence does not support that.
- **D-02 Vercel status: open, dependencies verified.** A `Vercel` commit status still reports failure on PR heads ("Deployment was blocked"); it is not a required check. Verified 2026-12-29: the Vercel project has only its default `*.vercel.app` domain, every recent deployment is `BLOCKED`, and no integration is installed on the team. Still in the repository and therefore **not yet removable**: `vercel.json` (read by `server/index.mjs` and the test harness for route rewrites; keep, rename later), and eleven manual production workflows that call the Vercel CLI. Their Railway replacements arrive with #186, so those workflows are retired in a PR after #186 merges. Disconnecting the GitHub App is an owner action.
- **D-03 survey source: reduced.** The recovered source is hashed and its HTML assets are verified against the deployed assets (see `docs/acquisition/CAI-001B-EXPOSURE.md`).

## Workstream status
| ID | Workstream | Status | Next step |
|---|---|---|---|
| A | Repository consolidation | #185 and #187 merged; `railway-move` has nothing unique | Classify the remaining branches |
| B | Backoffice (#185/#186) | #185 merged; #186 retargeted, findings fixed, waiting for independent re-review | Independent re-review of #186, then merge |
| C | Survey consolidation | Source recovered on a branch; exposure assessed | Open the code PR; deployment path needs owner approval |
| D | Identity ownership | Specification drafted (05) | Confirm crosswalk rules against the merged #185 code |
| E | Credential remediation | Tracked privately (06); no rotation has been authorized | Owner decision |
| F | Disaster recovery | Report drafted (07); no restore exercise authorized | Owner decision |
| G | Railway readiness | Register updated (08) | Owner action on Live backup service trigger branch |
| H | Commercial readiness | Scorecard skeleton (09) | Reconcile against WFC-BP-002 |
| I | Migration / rollback | Runbook skeleton (11) | Needs D, F, G first |

## Gates
G01 partial · G02 partial · G03 not met · G04 not met · G05 not met · G06 not met · G07 not met (declined) · G08 not met (declined) · G09 not met · G10 not met · G11 not met · G12 not met · G13 not met · G14 not met · G15 not met.

## Merge log (2026-12-29, standing merge policy)
| PR | Merged as | Method | Head merged | Exact-head CI | Review |
|---|---|---|---|---|---|
| #185 | `fa03a7d` | merge commit | `6dbaa5d` | conformance success | independent approval at this head |
| #187 | `3c261fe` | merge commit | `58a73ed` | conformance success | reviewed by the merging session after corrections; no independent approval (documents only) |
| #188 | `f18d565` | squash | `5babca1` | conformance success | reviewed and redacted by the merging session; no independent approval (documents only) |

| #192 | `28bec54` | squash | `d2730fd` | conformance success (earlier heads were red on a test assertion about bigint type, fixed) | automated review only; superseded in part by #194 |
| #193 | `3440ae9` | squash | `c88b55d` | conformance success | automated review only; source is not deployed or wired into any build |

Merging authorized no deployment, migration, DNS change, message or payment, and none occurred.

### Open work after `3440ae9`
| PR | State | Gate |
|---|---|---|
| #186 | green; waiting for independent re-review of `19e0f4d` | G01 |
| #189 | green at `804ba71`; waiting for independent review; includes the 041 preflight | G02 |
| #194 | draft, stacked on #189: migration 042 credit repayment integrity, 16 PostgreSQL tests; needs owner ratification, not to be applied | G04 |
| #163 | open; obligations tracked in `docs/remediation/PR-163-RECONCILIATION.md` | G03 |

### Survey reconciliation (read-only, 2026-12-29)
The live `foodclub-survey` Worker was last modified at `2026-12-29T16:17:42Z`, the time of version 5 recorded in `workers/survey/PROVENANCE.json`. No change since recovery. The deployed script is not byte-identical to the repository copy: the two import lines differ (hashed asset names), and the repository carries two fixes the live Worker lacks (legacy path, conversion default). Not yet done: a fresh content hash of the deployed script, the live campaign status and survey D1 backup coverage.

### Survey reconciliation, second pass (read-only, 2026-12-29 22:30Z)
| Check | Result |
|---|---|
| Active deployment | one deployment at 100 %, created 2026-12-29 16:17:42Z, uploaded with wrangler; two earlier deployments the same day |
| Deployed `worker.js` checksum | `41fae98a…` (SHA-256 of the module part, computed from the live script today); equals the checksum recorded in `workers/survey/PROVENANCE.json`. The live script is exactly the recorded version 5 |
| Repository comparison | repository `worker.js` differs from live in the two import lines recorded in `PROVENANCE.json`; the two later fixes are not deployed |
| Bindings | one D1 database, one secret (admin token, value not read), seven plain-text settings; no scheduled triggers; logging off |
| Settings read | participation airtime GH₵10, referral reward GH₵4, referral limit 2, budget cap GH₵11,000, conversion assumption 0.2, hold 24 h, outreach minimum 14 days |
| Campaigns | `employee-pilot`: **live**, audience employee, access code required, **rewards enabled**, survey version g1. `prospect-research`: draft, rewards off |
| Data present | 1,000 access codes, 1 response (status rejected, campaign `employee-pilot`, consent version c2), 0 consent rows, 0 payouts, 0 orders, 0 offers, 0 audit rows |
| Backup coverage | none: no export job exists for this database |

**Findings**
1. The settings carry a referral reward (GH₵4) and a GH₵11,000 budget cap that the owner has not authorized; only the GH₵10 airtime is directed. The values sit in the live Worker's configuration; they were not changed.
2. The `employee-pilot` campaign is live with rewards enabled and no payout controls verified (0 payouts, 0 audit rows). Whether it should be contained is owner decision O-08.
3. The one response records consent version c2 but the consents table is empty. Either the consent record is written elsewhere or the legacy path stores the version without the record. This needs the survey source read against the data before any live use.
4. Version validation and the legacy-path defect are covered by the characterization tests in the repository; their behaviour on the live script is that of recorded version 5 and has not been exercised against live data.

Deployment and rollback package: not prepared in this pass. It needs the Cloudflare deploy credential and the database binding identifier, neither of which is in the repository (decision O-08).

## Superseding M05 enterprise recovery snapshot — 2026-12-30 ET

Current GitHub baseline verified at `bfe8a032e366fd3fef645fc5fddce7d45aab8f8d`; #186 already merged at `21c081f9`, #214 inventory merged, #201 closed (working baseline, not independent certification). Older dated statuses above and parallel historic records do not establish present readiness. Owner mandate and complete implementation/dependency/acceptance matrix: [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md). Current status **NOT CERTIFIED / NO LIVE CUTOVER**.

| Scope | State at inspection | Next evidence |
|---|---|---|
| #202/#217 retired provider | draft; no merge | Railway parity, authorized release/containment proof |
| #203/#216 API authority | draft; no merge | manifest and default-deny functional tests |
| #204/#215 survey | draft; no merge | consent/policy/provenance and source/runtime reconciliation |
| #218 business positioning | draft | business conformity review |
| #219 governance | draft | independent digest-bound approval and exact-head CI; rule activation/read-back pending |
| #220 workspace recovery | draft `0be642b8b5fa83853a686fe00a7f62ffd648ceef` | 29/29 focused local tests reported; exact-head conformance and Production Access v2 success; PR186-only skip; [fixture Chromium fail 0/4](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52878365566) at initial visible CTA wait; no substantive browser journey proved; rectify, rerun, independently review |
| #205–#211 | open dependencies | prospect/consent, qualified demand, supplier/catalog/inventory, canonical multi-member checkout/settlement, deferred financial controls, duplicate retirement and commercial measures as specified in baseline |
| #212–#213 | open | freeze combined SHA and independently certify exact staging, recovery, parity and financial/stock reconciliation |

Do not duplicate #189/#194/#191/#199, repeat 780-path inventory, or start another authority. Keep distinct workstreams; next assignment after dependency/ownership check. Update this snapshot in each material increment with exact SHA and evidence. No production, live data, funds, DNS, deployment or paid overage from this documentation.
