# WFC-CAI registers

Requirements, decisions, defects, risks, missing inputs and authorizations for Track B. Evidence date 2026-12-29 (UTC). The requirements register is `TRACEABILITY.md`; its counts are in section 1.

## 0. Decisions needed from the owner, in one request

Each has a recommended default. Items marked "blocks" stop a named PR; everything else proceeds on the default unless the owner objects.

| # | Decision | Recommended default | Blocks |
|---|---|---|---|
| 1 | DEC-CAI-01: Worker stays as intake edge, PostgreSQL is the relationship store, no separate outreach application | Accept | CAI-1, CAI-2 |
| 2 | DEC-CAI-07: May the survey Worker source, including its admin page, be committed to the public `WorkersFoodClub` repository? | Yes, after the owner confirms nothing in it is private. Admin token and settings stay out | CAI-1 |
| 3 | M-5: Who deployed the survey Worker and who changed it at 16:17 UTC today? | Owner answers; if it was a tool the owner ran, supply the source or authorize an export of the deployed bundle | CAI-1 |
| 4 | DEC-CAI-03: Is the `employee-pilot` campaign meant to be live now (public hostname, reward on, 1,000 codes)? Confirm GH₵10 participation, and say whether the GH₵4 referral reward (two per referrer) and the GH₵11,000 budget cap are approved | Treat only GH₵10 as approved until told otherwise | CAI-9 |
| 5 | DEC-CAI-04: Definitions of "qualified prospect", "loyal customer" and the dormant window | Propose from the Customer Acquisition Workflow once supplied | CAI-4 |
| 6 | M-1, M-2, M-3: Provide the Customer Acquisition Workflow, the Customer Acquisition Strategy and the financial model files | Upload to the `WorkersFoodClub` Drive folder | Traceability completeness |
| 7 | DEC-CAI-06: Data controller, Data Protection Commission registration status, retention period for survey phone numbers | Owner to state; proposal is deletion of contact values 12 months after the last interaction | CAI-3 on real data |
| 8 | DEC-CAI-02: What counts as a household when counting demand | Keep counting respondents; add a household-size answer and report households only for verified contacts | CAI-5 |
| 9 | DEC-CAI-08: Retire the legacy v1 submit path | Retire | CAI-1 |

## 1. Requirements register (counts)

Forty-eight requirements, CAI-R01 to CAI-R48, in `TRACEABILITY.md`. By class: implemented 5 (R04, R34, R38, R43, R47), partial 29, missing 11, defective 1 (R41), decision-dependent 2 (R01, R48). R42 is classed partial and also waits on DEC-CAI-03. The class column in `TRACEABILITY.md` is the authority if the two ever differ.

## 2. Decision register

| ID | Decision | Status | Owner | Notes |
|---|---|---|---|---|
| DEC-CAI-01 | Architecture: Worker as intake edge, PostgreSQL authoritative, no `outreach` application | Proposed | Owner | `DESIGN.md` §1 |
| DEC-CAI-02 | Household definition for aggregation | Proposed | Owner | Worker already warns it counts respondents |
| DEC-CAI-03 | Reward terms and whether the employee pilot should be live | Open | Owner | Mandate approves GH₵10 only |
| DEC-CAI-04 | Lifecycle definitions | Open | Owner | Needs the Workflow document |
| DEC-CAI-05 | Use BP-002 evidence gates (100 qualified household responses, 50 worker interviews, 30-SKU price book, 2 to 3 RFQs per priority SKU) as the pre-order gates | Proposed | Owner | BP-002 marks these PROPOSED, not RATIFIED |
| DEC-CAI-06 | Controller, registration, retention | Open | Owner and counsel | BP-002 §16 lists registration as a launch blocker |
| DEC-CAI-07 | Publish Worker source in the public repository | Open | Owner | |
| DEC-CAI-08 | Retire legacy v1 path | Proposed | Owner | |
| DEC-CAI-09 | Create `outreach.workersfoodclub.com` | Deferred | Owner | Only if a public preference page is wanted |

Existing ratified decisions that bind this work (from BP-002 Appendix A): PR-01 to PR-09 default-deny access and identity separation; PR-15 to PR-18 offer-specific qualification of demand by confirmed settlement; PR-19 and PR-20 member credit and payroll deduction withheld; LIVE lock (no live payments, communications or production mutations without separate owner authorization).

## 3. Defect register

| ID | Defect | Severity | Evidence | Proposed handling |
|---|---|---|---|---|
| DEF-CAI-01 | Live survey Worker has no source control, deploy path or test, and was modified by an unidentified actor at 16:17 UTC during this audit | High | Worker `modified_on`; repository search finds no source | CAI-1; question 3 in §0 |
| DEF-CAI-02 | The employee-campaign summary applies a default conversion factor of 0.2 ("Expected weekly orders use a conversion factor of 0.2") with no evidence behind it; the mandate forbids invented benchmarks | Medium | `config()` in the deployed `worker.js` | CAI-1: no default; show "not set" until the operator enters a measured value |
| DEF-CAI-03 | Admin access is one shared bearer token; the `audit` table has no rows, so no action is attributable to a person | Medium | `handleAdmin`; D1 count | CAI-5 and M4 IdP; interim: owner holds the token |
| DEF-CAI-04 | Phone numbers sit in clear text in `responses`, `payouts`, `contact_log` and `orders` with no retention rule | Medium | D1 schema | CAI-2 encrypted contact point, CAI-3 purge |
| DEF-CAI-05 | No automated or browser tests for any survey behaviour | High | No test files for the Worker in the repository | CAI-1 |
| DEF-CAI-06 | The legacy v1 submit path is reachable by a POST that omits `survey_version`; how rewards treat v1 rows was not verified | Low to medium, to verify | Router in `worker.js` | DEC-CAI-08; verify in CAI-1 |
| DEF-CAI-07 | Survey g1 has no payday question and no product-specific follow-up consent | Low | Question mapping, `CAI-001A-AUDIT.md` §4 | CAI-1, version g2 |
| DEF-CAI-08 | Survey item screens cannot offer items because `products` and `offers` are empty | Dependency, not a code fault | D1 counts | CAI-6 |

## 4. Risk register

| ID | Risk | Likelihood and effect | Mitigation |
|---|---|---|---|
| R-CAI-01 | Two prospect identity stores keyed on phone (D1 and `guest_intent_lead`) produce duplicate counts and unsafe merges | Likely; wrong demand and contact errors | CAI-2 crosswalk with evidence; count respondents until verified |
| R-CAI-02 | Workplace coordinators or employers see individual buying behaviour | Possible once any employer view exists; severe for trust and for the Data Protection Act | No employer view until a purpose is authorized; minimum cell size; role split |
| R-CAI-03 | Airtime reward cost exceeds acquisition value | See the illustration below | Measure conversion per first fulfilled buyer before any expansion; CAI-9 report |
| R-CAI-04 | Personal data stored without registration, lawful basis or retention | Present until DEC-CAI-06 is answered | DEC-CAI-06; purge job |
| R-CAI-05 | Another actor changes the live Worker or its data while this work is in progress | Already observed once | Source in the repository; hash check in CAI-1; owner answers question 3 |
| R-CAI-06 | Self-selected, incentivized respondents overstate demand | Likely; the Worker already warns | Keep cohorts separate; never convert intent to forecast without a measured factor |
| R-CAI-07 | Live communication or payment starts without authorization | Low while send paths are disabled | Static test that no send or provider call exists; M4 gates |
| R-CAI-08 | The business documents that define the workflow are missing, so the matrix omits requirements | Certain until supplied | M-1, M-2 |

Reward arithmetic, as an illustration from a forecast, not as evidence. BP-002 §17 gives a month-12 base contribution of GH₵100.05 per order. A GH₵10 airtime reward per approved response is recovered by one fulfilled order's contribution only if about 10.0% of approved respondents (10 divided by 100.05) place a fulfilled order, before airtime provider fees, any referral reward, handling and every other cost. The Worker's default budget cap of GH₵11,000 corresponds to 1,100 approved responses at GH₵10, assuming the live environment uses the default. No measured conversion exists, so this document makes no claim about whether the incentive is viable.

## 5. Missing inputs

| ID | Input | Why it matters |
|---|---|---|
| M-1 | Customer Acquisition Workflow (exact title; not in the `WorkersFoodClub` Drive folder, not found by title or full text elsewhere in Drive) | Lifecycle, ownership and next-action rules; the workflow diagram is inferred without it |
| M-2 | WFC Customer Acquisition Strategy (same search result) | Channel and segment priorities |
| M-3 | Financial models v2_1 and v4(1) and "approved commercial assumptions" (BP-002 sources S3 and S3b are ChatGPT library links that this environment cannot open) | Metric targets, reward economics |
| M-4 | Any earlier survey store or export (the Worker mentions an "old workplace-meal survey", version v1) and any airtime already paid | Historical responses and obligations to preserve |
| M-5 | Who deploys the survey Worker, its source, its runtime settings, and the 16:17 UTC change | Source control and reward terms |
| M-6 | Authorization record for operating the employee pilot, and how the 1,000 invite codes were issued | Reward liability exposure |
| M-7 | Data Protection Commission registration and lawful-basis record | Storing prospect personal data |
| M-8 | The 30-SKU price book, RFQs, pickup-point and cluster list | CAI-6 and survey items |
| M-9 | Hubtel integration requirements (account, API contract, sandbox) | Any future reward fulfilment; not needed now |
| M-10 | Campaign configuration in D1 (`campaigns.config`: locations, pickup points, allowed types) and the remaining admin and payout handler bodies, which this audit did not read | Completes the classification marked "to verify" |
| Unread | The BizPlan (460 KB) and Operating System documents in the Drive folder | Not missing; read on request |

## 6. Authorization register

In force for this work: read-only inspection; local and CI tests; documentation and code changes in new pull requests from `main`; no effect on PRs #185 and #186; production unchanged.

Not granted, so not done: committing the Worker source to the public repository (DEC-CAI-07); any Worker or D1 change; any production database write; any live message, airtime, Hubtel call or supplier contact; any hosted test run (each needs a new owner approval naming an exact commit); any merge; any DNS change including `outreach.workersfoodclub.com`.
