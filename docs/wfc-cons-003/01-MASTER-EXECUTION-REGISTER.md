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

## Pre-#214 PR reconciliation and workstream ownership — verified 2026-12-30

All five open predecessors reviewed against main `bfe8a032e366fd3fef645fc5fddce7d45aab8f8d`. Issue/PR closure is administrative disposition, not certification or policy ratification; retain original branches/history and do not merge obsolete content. Two documentation candidates are consolidated into the pending #219 governance baseline, not main yet. Their unique evidence and role mapping are preserved, so they are selected for administrative supersession, with direct closure state verified separately. No pending work is silently lost.

| PR / exact head | Exact-head CI and review state | Disposition / owner of remaining work |
|---|---|---|
| #163 `d0cf4754491886f8aa8c14900f043eb481717789` | Historical conformance and Production Access v2 success; draft, merge conflict, no approved review | **HOLD—superseded** by merged #164/#167 and other main containment/subscription lineage, #189 migration 041 and #194 migration 042 candidate. Don't merge/rebase. Close after #189 accepted/merged and explicit remaining obligation mapping below retained in register and #209. |
| #189 `017d170c097a974732b1b1495568b85833f3dac1` | [conformance PASS](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52662537110); PR186-only skip, ready/clean in GitHub, no exact-head approving review (bot comment references older head) | **Review next**; policy-neutral immutable consumed evidence and normalized references, serialization, dirty-history refusal and redacted preflight. Require WFC-BPC-001, re-review against current main and exact-head/merge-candidate CI before merge; no live 041 application. |
| #194 `ec9c51e25a6e30b7b75bc98c9aecc51f614377bb` | [conformance PASS](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52662562009); PR186-only skip, draft and no approving review | **Policy HOLD**; stacked on #189. After #189 merges, reconcile duplicate 041 and manifest changes; owner ratifies balance, state, excess/unapplied receipts, reversal/refund/acceleration before acceptance. Preserve existing branch and evidence; do not activate/pay or merge pending ratification. |
| #191 `c04a955fe3638d1390d2771b6b54d58a55f9ed94` | Conformance PASS; draft, no approving review | Documentary substance consolidated into #219 register 01 and report 07; 13 role table absorbed here, not a duplicate file. Close as superseded after confirming replacement commit. Restore and watchdog gaps remain open under L/#212. |
| #199 `f412642372402aa3db5071888d0addc302e96a02` | Conformance PASS; draft, no approving review | Documentary substance consolidated into #219 register 01 and CERTIFICATION.md. Close as superseded after confirming replacement commit; retain all historical evidence. |

Verified #186 merged at `21c081f9b1cdb31cd7add57001259f44207e74c9`, head `bd1b7188b4da844948b4531ec4cb2ff113b78930`; direct exact-head constitutional conformance, enrollment, Production Access v2, isolated browser success and independent APPROVED review. #196 merged as `2e00532bd000402d3be36d8179e2b2c49bda14d3`, #197 as `c85559e06cdcac0b6dcc9730709cf065b9f155f7`; #214 merged as current main. Historical Request 10 was older runtime `e8fe6ce`, not hosted proof for R2 or M05. See [CERTIFICATION.md](../consolidation/CERTIFICATION.md).

### Ownership (from #191, updated for current recovery; roles, not new authority)

| Workstream | Responsible role | Boundary / remaining work |
|---|---|---|
| Integrated application and backoffice | Application engineering | #185/#186 merged; #220 workspace pending browser fix and independent review, fresh hosted candidate required |
| Payment evidence | Application engineering | #189 exact-head review, no live migration |
| Credit allocation, legacy evidence and payroll | Application engineering + owner policy | #194 stacked/draft; #163 obsolete; #209 deferred controls, preserve verified existing obligations |
| Survey source, consent and prospect/demand | Acquisition engineering | #193 recovered source merged; #215 provenance, E/F later; deployment/campaign/backup authorization separate |
| Railway test and hosted certification | Application engineering prepares; owner authorizes exercise | Verify actual test service identity, exact runtime and rollback on each candidate |
| Backup/watchdogs and Live infrastructure | Infrastructure operations | Report 07 and register 08; unresolved trigger/owner/last-run and restore evidence |
| Credential remediation | Owner and authorized private operator | No rotation or scope change by this register |
| Disaster recovery | Owner and infrastructure operations | No restore authorization by register |
| Legacy Cloudflare club Worker | Infrastructure operations | Last recorded v42, no activation/cutover authorization |
| Unrelated account resources | Outside WFC | Excluded |
  
Before touching a branch read exact head and active PRs; use expected-SHA lease, no force push or branch deletion, no duplicate concurrent work. No secret/session identifiers or credential reach in public evidence. Coordinate roles in the existing register; owner authority and independent review are separate.

### Residual #163 obligations (must remain visible, not treated as done)
- Merged containment/#164–#167, manifest and subscription lineage replacement are historical verified lineage; do not reintroduce obsolete migration number 037 or workflow copies.
- #189 covers normalized provider reference and consumed evidence/claim immutability across consumers; independent review/merge still pending.
- #194 proposed repayment allocation invariants, lineage and simulated receipt path. Balance/reversal/unapplied funds and policy ratification are outstanding; deposit evidence lifecycle not delivered.
- Remaining claimed credit-deposit/receivable binding freezes, claimed CAGD enrollment freezes, credit claim-function tightening, refund/reversal and unapplied-funds disposition are **open** in M05 workstream I/#209; preserve legitimate obligations, specify ratified authority and negative PostgreSQL tests before changing behavior. No duplicate 041/042 migration; no credit/payroll/promotions/rewards expansion or production use.
- Once #189 lands, independently confirm residual items are explicitly tracked and then close #163 as superseded, not completed/merged. #194 remains isolated draft until separate owner policy decision and exact acceptance.

Current release verdict unchanged: **NOT CERTIFIED — NO CUTOVER**. No live production, DNS, funds, credentials or provider changes during reconciliation.

### Current-main candidate reconciliation (branch only)

#189 advanced to `b89a5dd11c05cf538856e972b294dd5da1a5c064`, merging current main `bfe8a032e366fd3fef645fc5fddce7d45aab8f8d` into its existing branch without force push, preserving all six original changed blobs exactly. Four added paths are accounted for in the new feature-disposition register (784 entries, all original 780 entries and 232 capabilities preserved). Tree/hash verification passed; fresh exact-head engineering CI, independent business/engineering review and merge remain outstanding. Historical 017d170c CI does not certify the new merge candidate. #194 remains at its existing stacked head until #189 accepted; no duplicate 041 or inventory edits. Both candidate PR descriptions now record business-plan conformity evidence and explicit limits. This does not authorize merge to main or live application.


## Owner continuation — 31 December 2026

#189 merged at `62fc588140f33ff2b2cd2f170e4e529d4f25266a`; no live migration. #218 merged at `e764e1d7e883857d4ab2516ff16ac26103e35d3b` after conformance. #194 repayment policy ratification is recorded in BLV2-DEC-051; live provider, refunds/reversals and payroll remain withheld. #220 initial corrected browser fixture passed 4/4 and conformance; after main changes the reconciled candidate requires fresh CI. #163 remains obsolete and residuals remain tracked by #194/I/#209. Owner no longer requires human PR approval; AI/automated independent review, exact-head CI, business evidence, material finding resolution and separate hosted/production release gates remain. Earlier rows are historical checkpoints, not live status.


## WFC-CONS-006 — post-merge execution rebaseline (31 December 2026)

This is the current tracking/status addendum for WFC-M05 (#200), not a competing milestone or change to its substantive acceptance gates. It supersedes prior dated pending-PR, old Stage 1 and assignment status below/above; retains historical records for provenance. Source baseline `146396c8ec658140f8717241655c86663d93aeff`; [post-merge constitutional conformance](https://github.com/handshakemallmarketing/WorkersFoodClub/actions/runs/52966246478) SUCCESS, kernel 1,392 pass / 0 fail / 3 skip and ported Worker 36 pass, isolated PostgreSQL backup/restore/durability and adapter race passed. Conditional hosted J20/RC2/RC3 checks skipped, no live or hosted release authorization. #189, #194, #214, #215, #216, #217, #218, #219, #220 merged; #163/#191/#199 superseded, not merged. #220 accepted source workspace/session fixture repairs (4/4 Chromium scenarios); not complete cart/settlement or hosted parity. #201 closed as working path inventory accepted; 805 distinct registered paths and 232 capabilities; 802 path and 231 capability requirements unresolved; all 805 path system/data owners explicitly unresolved. Inventory is not functional certification. Maintain unresolved requirements and actual owner/consumer evidence in touched domain PRs, #200 and final #213, no duplicate inventory. 

**Residual acceptance:** #202, #203, #204 reopened without restarting merged implementations. #202 (#217) still needs equivalent automatic failure/cancellation recovery and separately authorized private legacy enabled-state/target/decommission verification. #203 (#216) has explicit default-deny dispatch and 68 direct handler files, including preview-only repayment evidence; complete scope/policy/owner/consumer and behavior evidence. #204 (#215) has c3 consent, preserved c2 history, corrected consent validation and employee-pilot campaign scope (27 characterization tests); deployed D1 equivalence, concurrency/restore and historical reward/consent decision evidence remain open. Bounded source/design/synthetic downstream work may precede these residual certifications only as explicitly permitted; integrated and hosted acceptance cannot. #205–213 remain open; #200 records all parent/child dependencies. 

| Child | Issue | Parent | At rebaseline | Bounded deliverable |
| --- | --- | --- | --- | --- |
| E1 | #222 | #205 | Assigned to Copilot; startup unverified | Canonical prospect identity and purpose-specific consent foundation |
| E2 | #223 | #205 | Queued | Survey-to-canonical relationship crosswalk and lifecycle reconciliation |
| F1 | #224 | #206 | Queued | Verified demand measurement and deduplication |
| F2 | #221 | #206 | Queued | Demand intelligence projection and privacy-preserving reports |
| G1 | #225 | #207 | Queued | Supplier qualification, RFQ/specification and governed offer economics |
| G2 | #226 | #207 | Queued | Simulated procurement approval, receiving and lot/custody inventory |
| G3 | #227 | #207 | Queued | Canonical publishing, stock allocation and fulfillment parity |
| H1 | #228 | #208 | Queued | Canonical authenticated basket, quantity and commitment lineage |
| H2 | #230 | #208 | Queued | Simulated settlement, qualification, allocation and fulfillment cycle |
| H3 | #229 | #208 | Queued | Exact-candidate multi-member purchasing and repeat-purchase acceptance |
| I1 | #232 | #209 | Assigned to Copilot; startup unverified | Post-merge financial evidence and deferred-feature policy reconciliation |
| I2 | #231 | #209 | Queued | Evidence-driven deferred financial boundary remediation |
| L1 | #234 | #212 | Assigned to Copilot; startup unverified | Scheduler ownership and exact-candidate operational inventory |
| L2 | #233 | #212 | Queued | Isolated recovery and hosted exact-candidate evidence |

Active source-only work is #222 E1, #232 I1 and #234 L1 (Copilot assignment verified, not coding/session completion). Maximum three active implementation workstreams; queued children must not receive overlapping assignments. E2 after E1 and affected D residual; F1/F2 after E then F1; G1→G2→G3 after E/F for affected acceptance; H1→H2→H3 after affected C/E/F/G, H2 requires G3, H3 requires H1/H2/G3; I2 only reproduced gaps after I1; L2 after L1 and affected B/D residual, frozen candidate and separate authorization for hosted/recovery exercise. #210 retirement requires B/C and G/H parity, #211 commercial scorecard requires E/F/G/H, #213 final package needs all parent obligations plus E1–E9 certification gates. Do not confuse child labels E1–E2 with combined certification gate E1–E9. Do not automatically close parent when one child PR merges; close only against full acceptance, reopen premature closures. No new canonical authority, duplicate migrations 041/042, or parallel checkout/catalog/identity/settlement. 

Standing WFC-BPC-001 six fields, exact-head engineering and business checks, actual independent technical/business review (AI or automated acceptable), material finding remediation, and current base/dependency verification govern source-only PR merges. Human approval is not mandatory; native ruleset read-back remains unverified. No source-only merge proves commercial readiness or authorizes live operations. Separate release/hosted authorization and E1–E9 acceptance remain. No real customer data, real funds, procurement, messages, payouts, deployment, DNS, credentials or infrastructure mutation. No paid overages. Update affected source docs/register in each change and check current issue/PR heads, not these dated status snapshots.


## WFC-MA-001 coordinated implementation activation (31 December 2026 ET)
Owner-approved [coordination protocol](../consolidation/WFC-MA-001.md) and [dated allocation snapshot](../consolidation/WFC-MA-001-workstreams.json) supersede earlier assignment snapshots only. M05 #200 remains the single milestone. Claude owns #222/#241 after merged #238; P0 entry #242 has first integration priority when eligible, both modify the shared API capability manifest and require serial integration. Copilot remains blocked pending verified eligible startup after credit reset; no competing E1 work. #234 source accepted; #232 #237 merged, residual acceptance to verify; #240 governance mapping remains separate and does not establish 805 owners. Continue current hourly monitor and read-only native heartbeat with actual GitHub evidence. No new operational authorization or relaxed acceptance gates.

## WFC-MA-001 staffing update — 1 January 2027 ET (owner-approved)
Sunny (Muse) regular contributor; #203-R1 PR #244 exact 052582fe139bb0e48a924b7943c061a7fe3065d5, 4 targeted groups and business CI 53155082355 passed, independent review clean on current head; full kernel CI failed on shared baseline. No source acceptance or #203 closure. Active three slots: ChatGPT #242, Claude #241, Sunny #244. Coordinator fixes/reconciles common baseline and requires same-branch Sunny integration, new exact CI/review; progressive responsibility upon accepted deliveries. #225 bounded G1 source/reuse inventory and synthetic characterization queued after accepted/released #244, priority and dependency preflight, or verified urgent #203 residual first; no fourth stream or runtime/schema/financial work before applicable prerequisites. Copilot unavailable Jan 1–7, Jan 8 reassessment only, no paid overage. [Coordination decision](https://github.com/handshakemallmarketing/WorkersFoodClub/issues/200#issuecomment-8283902682). All M05 exit criteria and operational restrictions unchanged.


## WFC-MA-002 stage 1 — 2027-01-02

See [WFC-MA-002](../consolidation/WFC-MA-002.md) for the execution-first recovery, checkpoint, prepared successor packages and local reservation/acceptance prototype. The prior MA-001 snapshot is historical; live #200 and exact PRs supersede it. Maintain one coordinator, three feature streams, all WFC-BPC-001 and deployment gates and hourly fallback; no new active runner, no self-dispatch or activation.


## WFC-CI-001 — owner-approved CI efficiency (2027-01-02)
Apply [WFC-CI-001](../consolidation/WFC-CI-001.md) within the existing #243 / #200 coordination scope. Preserve full applicable PR and main checks, existing recovery/release boundaries, hourly heartbeat and three-stream cap. Record bounded Actions usage separately from billing; never treat cancelled/skipped/missing CI as acceptance. Source candidate only until exact-head review, CI and no-deploy integration gates pass. No new workflow, runner, provider action or budget change.
