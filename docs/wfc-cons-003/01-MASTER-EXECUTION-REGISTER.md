# WFC-CONS-003 Master Execution Register

## Superseding PR reconciliation snapshot — 2026-12-29 ET (2026-12-30 UTC)

Authoritative baseline at inspection: `21c081f9b1cdb31cd7add57001259f44207e74c9`. #186 merged at this commit, head `bd1b7188b4da844948b4531ec4cb2ff113b78930`; GitHub records conformance, enrollment, production-access CI and isolated browser regression success and a later independent APPROVED review. The older entries below are historical, not current release status. #196 and #197 are merged. Hosted Request 10 applies to the older `e8fe6ce` runtime, not the merged R2 code; overall NOT CERTIFIED.

| PR | Candidate at review | Disposition |
|---|---|---|
| #163 | d0cf475 | Historical superseded draft; no merge as-is. Track outstanding CAGD, claimed deposit/receivable freezes and claim lineage before closure. |
| #189 | 017d170c097a974732b1b1495568b85833f3dac1 | Payment evidence: claim serialization, redacted preflight, migration dirty-history and concurrency tests. Exact-head CI and independent review required. |
| #194 | ec9c51e25a6e30b7b75bc98c9aecc51f614377bb | Draft stacked on #189: enforce balance on insertion, principal updates and existing history; atomic preview receipt/session binding. CI plus owner ratification required. No real provider/refunds/reversals. |
| #191 | c04a955fe3638d1390d2771b6b54d58a55f9ed94 | Resolved documentation conflict preserving later DR observations; independent confirmation pending. |

Recommended sequence: review and merge docs independently; review and merge #189 once exact-head CI is green; then reassess #194 without the 041 duplicate diff and obtain policy ratification. Close #163 only after its remaining obligations are formally accounted for. No live migration or deployment authorized. The Vercel retirement control-plane disconnect is separate; audit legacy manual workflow dependencies and Railway replacement parity in a dedicated change rather than remove safety controls by assumption.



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
