# WFC-CAI registers

Requirements, decisions, defects, risks, missing inputs and authorizations for Track B. Evidence date 2026-12-29 (UTC). The requirements register is `TRACEABILITY.md`; its counts are in section 1.

## 0. Owner direction and what is still open

### Direction received with WFC-CAI-001B

| Subject | Direction | State |
|---|---|---|
| Survey Worker | Keep as an intake service | Applied; source recovered into `workers/survey` |
| Canonical customer database | PostgreSQL | Applied to the design (DEC-CAI-01) |
| D1 | Transitional store or controlled intake buffer, never an authority for identity, consent, rewards or orders | Applied to the design |
| Survey source | Into the authoritative repository after a security review | Done for the recovered copy: scans clean (`CAI-001B-EXPOSURE.md` §1) |
| Outreach | A separate interface, `outreach.workersfoodclub.com`, on a shared backend | Replaces the earlier "no outreach application" proposal (DEC-CAI-09) |
| Worker deployment | GitHub-controlled CI/CD | Not built: needs a Cloudflare token as an environment secret and an approver (see `workers/survey/README.md`) |
| Employee pilot | Verify authorization and exposure at once | Exposure assessed; authorization not found (M-6) |
| GH₵10 airtime reward | Keep, subject to eligibility controls | Applied; the legacy path that bypassed consent is closed in the repository copy only |
| GH₵4 referral reward | Not active without separate approval | Not approved. The live setting is non-zero; it only takes effect when an administrator approves responses |
| Reward budget cap | Needs explicit financial authorization | Not given. The live cap is not an authorized figure |
| Default conversion assumption | Remove | Removed in the repository copy; the live Worker still sets it |
| Missing business documents | Recover | Workflow located in the owner's ChatGPT history; transfer pending (M-1) |

### Still open, in order of effect

| # | Question | Why it matters |
|---|---|---|
| 1 | Approve the containment steps in `CAI-001B-EXPOSURE.md` §6, or say the campaign is meant to run as it is | The live legacy path can queue a reward with no consent record |
| 2 | Done: `survey.workersfoodclub.com` was allowed and the public routes checked (`CAI-001B-EXPOSURE.md` §5). Remove the host from the Default environment if you want it closed again | Live checks |
| 3 | Which assistant or script used the Cloudflare account today | Settles change attribution (DEF-CAI-01) |
| 4 | Were the 1,000 invite codes given to anyone, and who authorized the campaign | M-6 |
| 5 | Provide the Workflow document (and any Strategy and financial model files) | Traceability completeness |
| 6 | Controller, Data Protection Commission registration status, retention period for survey phone numbers | CAI-3 on real data |
| 7 | Definitions of "qualified prospect", "loyal customer" and the dormant window | CAI-4 |
| 8 | What counts as a household when counting demand | CAI-5 |
| 9 | Approve a deployment path and an approver for the Worker | Replacing the live script |

## 1. Requirements register (counts)

Forty-eight requirements, CAI-R01 to CAI-R48, in `TRACEABILITY.md`. By class: implemented 5 (R04, R34, R38, R43, R47), partial 29, missing 11, defective 1 (R41), decision-dependent 2 (R01, R48). R42 is classed partial and also waits on DEC-CAI-03. The class column in `TRACEABILITY.md` is the authority if the two ever differ.

## 2. Decision register

| ID | Decision | Status | Owner | Notes |
|---|---|---|---|---|
| DEC-CAI-01 | Architecture: Worker as intake edge, PostgreSQL authoritative, D1 transitional | Approved by direction in WFC-CAI-001B | Owner | `DESIGN.md` §1 |
| DEC-CAI-02 | Household definition for aggregation | Proposed | Owner | Worker already warns it counts respondents |
| DEC-CAI-03 | Reward terms and the employee pilot | GH₵10 kept; GH₵4 and the budget cap not authorized; pilot authorization not found | Owner | Mandate approves GH₵10 only |
| DEC-CAI-04 | Lifecycle definitions | Open | Owner | Needs the Workflow document |
| DEC-CAI-05 | Use BP-002 evidence gates (100 qualified household responses, 50 worker interviews, 30-SKU price book, 2 to 3 RFQs per priority SKU) as the pre-order gates | Proposed | Owner | BP-002 marks these PROPOSED, not RATIFIED |
| DEC-CAI-06 | Controller, registration, retention | Open | Owner and counsel | BP-002 §16 lists registration as a launch blocker |
| DEC-CAI-07 | Publish Worker source in the public repository | Approved by direction in WFC-CAI-001B, after scans | Owner | Scans clean; settings values and secrets excluded |
| DEC-CAI-08 | Retire legacy v1 submit path | Fixed in repository copy; not deployed | Owner | `workers/survey/src/worker.js` |
| DEC-CAI-09 | `outreach.workersfoodclub.com` as a separate interface on the shared backend | Approved by direction in WFC-CAI-001B | Owner | DNS record not created; no send path |

Existing ratified decisions that bind this work (from BP-002 Appendix A): PR-01 to PR-09 default-deny access and identity separation; PR-15 to PR-18 offer-specific qualification of demand by confirmed settlement; PR-19 and PR-20 member credit and payroll deduction withheld; LIVE lock (no live payments, communications or production mutations without separate owner authorization).

## 3. Defect register

| ID | Defect | Severity | Evidence | Proposed handling |
|---|---|---|---|---|
| DEF-CAI-01 | The live survey Worker had no source control, deploy path or test, and was redeployed twice today (15:59 and 16:17 UTC) | High | Deployment history; audit log. Attribution in `CAI-001B-EXPOSURE.md` §2 | Source and tests recovered (`workers/survey`); deploy path pending approval; tool behind the changes not identified |
| DEF-CAI-02 | A conversion factor of 0.2 with no evidence feeds the legacy segment table, and the live Worker sets `CONVERSION` explicitly to 0.2; the mandate forbids invented benchmarks | Medium | Worker settings; `summary()` | Removed in the repository copy (test pins it); live value stays until the Worker is redeployed or the setting is cleared |
| DEF-CAI-03 | Admin access is one shared bearer token; the `audit` table has no rows, so no action is attributable to a person | Medium | `handleAdmin`; D1 count | CAI-5 and M4 IdP; interim: owner holds the token |
| DEF-CAI-04 | Phone numbers sit in clear text in `responses`, `payouts`, `contact_log` and `orders` with no retention rule | Medium | D1 schema | CAI-2 encrypted contact point, CAI-3 purge |
| DEF-CAI-05 | No browser-level tests of the survey, and no CI path that deploys it | Medium | `tests/node/cai-survey-worker-characterization.test.mjs` has 17 local tests of the recovered source; no mobile or browser test | 360 px browser test with the g2 questions; deploy workflow after approval |
| DEF-CAI-06 | Survey item screens cannot offer items because `products` and `offers` are empty | Dependency, not a code fault | D1 counts | CAI-6 |
| DEF-CAI-07 | Survey g1 has no payday question and no product-specific follow-up consent | Low | Question mapping, `CAI-001A-AUDIT.md` §4 | CAI-1, version g2 |
| DEF-CAI-08 | A request without `survey_version` takes the legacy v1 path: no g1 eligibility checks, no consent rows, and a reward after approval. Live today | High | Local test against the recovered source | Fixed in the repository copy; live fix needs a deployment or containment step 1 or 2 |
| DEF-CAI-09 | An unknown invite code and a used invite code get different replies, so codes can be probed | Low to medium | Local test | Decide on one reply; randomness of the issued codes not assessed |
| DEF-CAI-10 | No per-client throttling or bot challenge in the Worker, and none confirmed at the zone; admin token has no lockout | Medium | Code read; zone rules not inspected | Edge rate-limit rule (live change, needs approval); per-person admin access with M4 |

## 4. Risk register

| ID | Risk | Likelihood and effect | Mitigation |
|---|---|---|---|
| R-CAI-01 | Two prospect identity stores keyed on phone (D1 and `guest_intent_lead`) produce duplicate counts and unsafe merges | Likely; wrong demand and contact errors | CAI-2 crosswalk with evidence; count respondents until verified |
| R-CAI-02 | Workplace coordinators or employers see individual buying behaviour | Possible once any employer view exists; severe for trust and for the Data Protection Act | No employer view until a purpose is authorized; minimum cell size; role split |
| R-CAI-03 | Airtime reward cost exceeds acquisition value | See the illustration below | Measure conversion per first fulfilled buyer before any expansion; CAI-9 report |
| R-CAI-04 | Personal data stored without registration, lawful basis or retention | Present until DEC-CAI-06 is answered | DEC-CAI-06; purge job |
| R-CAI-05 | Another actor changes the live Worker or its data while this work is in progress | Credentials of this account changed it five times today | Source and hashes in the repository; compare the live bundle before any deployment; owner question 3 |
| R-CAI-06 | Self-selected, incentivized respondents overstate demand | Likely; the Worker already warns | Keep cohorts separate; never convert intent to forecast without a measured factor |
| R-CAI-07 | Live communication or payment starts without authorization | Low while send paths are disabled | Static test that no send or provider call exists; M4 gates |
| R-CAI-08 | The business documents that define the workflow are missing, so the matrix omits requirements | Certain until supplied | M-1, M-2 |

Reward arithmetic, as an illustration from a forecast, not as evidence. BP-002 §17 gives a month-12 base contribution of GH₵100.05 per order. A GH₵10 airtime reward per approved response is recovered by one fulfilled order's contribution only if about 10.0% of approved respondents (10 divided by 100.05) place a fulfilled order, before airtime provider fees, any referral reward, handling and every other cost. The Worker's default budget cap of GH₵11,000 corresponds to 1,100 approved responses at GH₵10, assuming the live environment uses the default. No measured conversion exists, so this document makes no claim about whether the incentive is viable.

## 5. Missing inputs

| ID | Input | Why it matters |
|---|---|---|
| M-1 | Customer Acquisition Workflow: located by the owner in ChatGPT file history (dated 2026-12-29). Not yet transferred to this session | Lifecycle, ownership and next-action rules; the diagram is still inferred |
| M-2 | WFC Customer Acquisition Strategy (same search result) | Channel and segment priorities |
| M-3 | Financial models v2_1 and v4(1) and "approved commercial assumptions" (BP-002 sources S3 and S3b are ChatGPT library links that this environment cannot open) | Metric targets, reward economics |
| M-4 | Any earlier survey store or export (the Worker mentions an "old workplace-meal survey", version v1) and any airtime already paid | Historical responses and obligations to preserve |
| M-5 | Which person or tool deployed the Worker (versions 1 to 5). Source is now recovered; the deploying tool is not | Change attribution |
| M-6 | Authorization record for operating the employee pilot, and how the 1,000 invite codes were issued | Reward liability exposure |
| M-7 | Data Protection Commission registration and lawful-basis record | Storing prospect personal data |
| M-8 | The 30-SKU price book, RFQs, pickup-point and cluster list | CAI-6 and survey items |
| M-9 | Hubtel integration requirements (account, API contract, sandbox) | Any future reward fulfilment; not needed now |
| M-10 | Campaign configuration in D1 (`campaigns.config`: locations, pickup points, allowed types) and the remaining admin and payout handler bodies, which this audit did not read | Completes the classification marked "to verify" |
| Unread | The BizPlan (460 KB) and Operating System documents in the Drive folder | Not missing; read on request |

## 6. Authorization register

Granted: read-only inspection; local and CI tests; documentation and code in new pull requests from `main`; recovery of the survey Worker source into `workers/survey` after secret and personal-data scans; routine engineering under WFC-CAI-001B without a request for each step. PRs #185 and #186 are unaffected.

Not granted, so not done: any change to the live Worker, its D1 database, its settings or DNS (including the containment steps, a deployment of the repository copy and `outreach.workersfoodclub.com`); GH₵4 referral rewards; a financial cap for rewards; any live message, airtime or Hubtel call; any supplier contact; any hosted test run (each needs a new approval naming an exact commit); any merge; any commercial-launch claim while the BP-002 launch hold stands.
