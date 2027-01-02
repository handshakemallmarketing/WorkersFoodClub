# WFC-CAI traceability matrix

**WFC-CONS-005A baseline review (2026-12-30):** main was
`21c081f9b1cdb31cd7add57001259f44207e74c9`; the rows below remain historical
assessments, not a complete exact-head reclassification. The survey source and
local characterization tests have since been merged under `workers/survey` and
`tests/node/cai-survey-worker-characterization.test.mjs`; this corrects the
older source-control statement below, not any live-readiness claim. UC-14 and
CAI-R04 both describe survey non-commitment, but concern distinct survey
surfaces. Their common policy must not be used to infer integration or
certification. Eligibility definitions in CAI-R01 remain in conflict; the
System Owner is the decision authority, and no resolution is recorded here.
CAI-R01 points to DEC-CAI-01, but `REGISTERS.md` uses that ID for the approved
database architecture decision, not eligibility. The correct decision reference
is unresolved and must be reconciled by the decision owner.
Engineering and data ownership for individual surfaces remains unresolved
unless evidenced in the disposition register.

**Row-review status: UNREVIEWED for complete current-head reconciliation.**
This pass refreshed selected Worker evidence notes (CAI-R11, R12, R15, R21,
R23, R24, R33, R41-R43 and R48) against tracked source and characterization
tests. CAI-R13, R14, R17, R22, R26, R27 and R40 were subsequently reviewed
against tracked source at `965aa57ed18819dd89d96f25f8640342084ace06`; their
individual notes distinguish source from test evidence. CAI-R02, R03, R28,
R35, R36, R44 and R45 were reviewed against tracked source at `25ff2e3`;
CAI-R30, R31, R34, R37, R38 and R47 were reviewed against tracked source at
`d158eaa`. CAI-R05, R06, R07, R08, R10, R25, R32, R39 and R46 were
reviewed against the tracked audit, design and decision register at `30cb8b5`.
CAI-R01, R09 and R29 were reviewed against the tracked audit, decision register
and Worker schema at `f6ebe55`. CAI-R11, R12, R15, R21, R23, R24, R33,
R41, R42, R43 and R48 were further checked against Worker source and local
test assertions at `1d9d4d3`. Their notes do not establish deployment parity.
CAI-R16, R18, R19 and R20 were rechecked at `1d9d4d3`. All 48 rows now
have a scoped repository source review, but their classifications remain
historical and unchanged. External requirement authority, exhaustive test
coverage and the complete 48-row current-head reconciliation remain
UNREVIEWED. Historical operational observations require
separate private revalidation and are not asserted in these row edits. Tracked
Worker source and local tests do not establish which version is live, deployment
parity, or a named accountable engineering/data owner. Do not treat this table
as newly certified or as resolving any open owner decision.

Maps approved business requirements to existing and proposed capabilities. Companion to `CAI-001A-AUDIT.md`; open items are in `REGISTERS.md`.

Classification values: **IMPL** implemented, **PART** partially implemented, **MISS** missing, **DEF** defective, **DEC** dependent on an unresolved decision. Historical rows use "Worker" for the separately operated survey Worker and "Repo" for `main` at `cc03c66f`. The recovered Worker source is now tracked and locally characterized; those facts do not establish deployment parity or canonical identity integration.

Sources: `M§` is a section of the WFC-CAI-001 mandate. `BP§` is a section of WFC-BP-002 v2.0. `CAW` and `CAS` are the Customer Acquisition Workflow and Strategy documents, which were not available; any requirement that would come from them is absent from this matrix and listed as missing input M-1 and M-2.

**Business-positioning correction (2026-12-30):** The original WorkersFoodClub BizPlan
(chapters 1–2), WFC-BP-002 (chapters 1–2, 4–7), and the Customer Acquisition
Workflow were consulted for this correction. The enterprise is not merely a
retailer, supermarket, bulk buying club, delivery service or ordering application.
Membership, survey participation, preference, intent, qualified commitment,
allocation and fulfilment remain distinct. The enterprise purpose, demand-led
sourcing and evidence-backed member value govern UI copy and acquisition design.
Do not infer changed eligibility, commercial launch, price guarantees or expanded
consent from this clarification. Existing classifications are not recertified.

## Business and governance requirements

| ID | Requirement | Source | Class | Where it lives today | Proposed home |
|---|---|---|---|---|---|
| CAI-R01 | WorkersFoodClub is a member-centered food purchasing, supply-orchestration and price-resilience enterprise. Its purpose is durable improvement and stabilization of member household food purchasing power; online ordering is a channel. Workplaces are acquisition, demand and possible distribution channels | BizPlan ch. 1–2; BP§1–2, 5, 7 | DEC | Business positioning is reconciled to the original plan and WFC-BP-002; government-worker households are the initial market, not the permanent constitutional boundary. This correction is not a change to eligibility policy; the historical conflicting mandate and decision reference still require resolution. `REGISTERS.md` DEC-CAI-01 concerns architecture, not eligibility. System Owner must reconcile eligibility and the decision reference without treating the design as ratification. | Decision reference unresolved |
| CAI-R02 | One authoritative customer identity and relationship model | M§5, BP§14 | MISS | `workers/survey/schema/0001_baseline.sql` and `packages/durability/sql/040_offer_intent.sql` define distinct survey and guest-intent stores. `DESIGN.md` proposes an evidence-based crosswalk; it is not evidence that integration or authority is implemented or deployed. | CAI-2 |
| CAI-R03 | No identity merge on names or unverified contacts | M§9, BP§5 | PART | `api/offer-intent-verify.js` records guest verification; `tests/node/offer-intent-verify.test.mjs` uses a fake SQL world to check success and refusal. `api/offer-intent-summary.js` uses a verified guest phone to categorize counts; this is not proof of an authoritative identity crosswalk. Worker contact validation is not proof of contact ownership. | CAI-2 crosswalk rules |
| CAI-R04 | A survey response is never an order, payment authorization or stock reservation | M§7, BP§7 | IMPL | `api/product-request-survey.js` and `packages/durability/sql/012_wave2_engagement.sql` declare NON_COMMITMENT; `tests/node/business-logic-v2-a8-survey-noncommitment.test.mjs` checks those source texts and behaviorally tests preference validation, not a persisted end-to-end survey. The distinct Worker has local characterization, not integrated hosted proof. | Keep; test any new tables and establish exact-head integration evidence |
| CAI-R05 | Separate states: commercial lifecycle, membership, survey participation, reward eligibility, consent, orders and payments | M§8 | MISS | `docs/acquisition/DESIGN.md` proposes lifecycle and transition tables; `workers/survey/schema/0001_baseline.sql` separately defines responses, consents, payouts and orders. Those separate tables do not establish an integrated prospect lifecycle. | CAI-4 |
| CAI-R06 | Owner, next action, dates and auditable transition history per prospect | M§8 | MISS | `docs/acquisition/CAI-001A-AUDIT.md` records prospect lifecycle as missing; `docs/acquisition/DESIGN.md` proposes transition history. The reviewed Worker schema does not establish a canonical owner/next-action lifecycle; accountable data and system ownership remain unresolved. | CAI-4 |
| CAI-R07 | Evidence before scale: 100 qualified household responses, 50 worker interviews, 30-SKU matched price book, 2 to 3 RFQs per priority SKU | BP§4, BP§5, BP§20 (G30) | MISS | `docs/acquisition/REGISTERS.md` DEC-CAI-05 labels these evidence gates proposed, not ratified; the owner is the recorded decision role. Neither the historical audit nor this repository review establishes that the inputs are complete. | CAI-6 and field work; owner decision DEC-CAI-05 |
| CAI-R08 | Acquisition funnel measured per first fulfilled buyer, not per registration | BP§5 | MISS | `docs/acquisition/DESIGN.md` proposes attribution and metric definitions and depends on integrated order data. No verified current first-fulfilled-buyer metric or reconciliation is established by that proposal. | CAI-8 |
| CAI-R09 | No employer may enroll or bind a worker without consent; employer is not owner of the member relationship | BP§2, BP§5 | PART | `workers/survey/schema/0001_baseline.sql` associates an invite code with a workplace; this association is not member consent or authority to enroll. `docs/acquisition/REGISTERS.md` R-CAI-02 records the workplace privacy risk; employer-facing paths and hosted enforcement remain unverified. | CAI-5 privacy rules |
| CAI-R10 | Data Protection Act 843 controller registration, lawful basis, minimization, data-subject rights process | BP§16 | MISS | `docs/acquisition/REGISTERS.md` records M-7 and DEC-CAI-06 as unresolved; Owner and counsel are the recorded decision roles. Source review is not legal advice or proof of current registration or lawful basis. | M-7, DEC-CAI-06 |

## Survey (M§7, WFC-CAI-001B)

| ID | Requirement | Class | Evidence | Proposed home |
|---|---|---|---|---|
| CAI-R11 | Preserve employee eligibility, invite codes, referrals, historical responses, airtime obligations | PART | `workers/survey/src/worker.js` validates invited codes and phones and flags referral cases; `tests/node/cai-survey-worker-characterization.test.mjs` exercises synthetic reuse and referral cases. Neither establishes historical responses, obligations or deployed behavior. | CAI-1 characterization tests |
| CAI-R12 | Rationale reflects organized household demand research in support of member purchasing power and price resilience | PART | `workers/survey/src/index.html` describes household purchasing needs and collective demand research; ordering is a channel, not the enterprise. The new wording requires exact candidate deployment and consent-version verification. DEF-CAI-08 is a separate version guard: `tests/node/cai-survey-worker-characterization.test.mjs` checks a missing version is rejected for a synthetic later-version campaign. Neither proves deployed content. | CAI-1; deployment parity remains unverified |
| CAI-R13 | Capture frequently purchased products | PART | Source: `workers/survey/src/worker.js` defines 15 staples, place and frequency options and validates selections; `workers/survey/src/index.html` asks the corresponding questions. `tests/node/cai-survey-worker-characterization.test.mjs` submits a synthetic response but does not independently prove every option or hosted use. | CAI-1, CAI-6 (price-book keyed) |
| CAI-R14 | Capture current locations and expenditure | PART | Source: `workers/survey/src/index.html` asks where selected items are bought and for a four-week spend band; `workers/survey/src/worker.js` validates selected places and the band. Complete actual expenditure and hosted use are not established. | CAI-1 |
| CAI-R15 | Capture preferred products, pack sizes, quantities | PART | `workers/survey/src/index.html` builds item, pack and quantity questions from configured products; `workers/survey/src/worker.js` validates demand lines. The reviewed characterization tests do not establish actual configured products or hosted browser completion. | CAI-6 |
| CAI-R16 | Capture buying windows and frequency | PART (historical) | `workers/survey/src/worker.js` validates a buying window and quantity basis and stores them on demand lines; `workers/survey/src/index.html` asks the window and per-item frequency. The reviewed characterization tests do not establish full frequency coverage or current deployment. | CAI-1 |
| CAI-R17 | Capture payday-related behaviour | MISS | Reviewed `workers/survey/src/index.html` survey definition: no payday question identified. No affirmative implementation or synthetic test for this requirement was found in the reviewed survey sources; this is not a claim about unreviewed systems. | CAI-1 (new question, versioned g2) |
| CAI-R18 | Capture pickup and delivery preferences and ordering channel | PART (historical) | `workers/survey/src/index.html` asks ordering method and fulfilment preferences; `workers/survey/src/worker.js` validates a supplied pickup point against configuration. The reviewed characterization tests do not establish complete channel coverage or deployed configuration. | CAI-1 |
| CAI-R19 | Capture reasons for switching | PART (historical) | `workers/survey/src/worker.js` defines `motive` values; whether they capture reasons for leaving a current seller remains unresolved. The reviewed characterization tests do not establish that distinction or hosted wording. | CAI-1 (g2) |
| CAI-R20 | Capture trust, price, quality and fulfilment barriers | PART (historical) | `workers/survey/src/worker.js` defines `barrier` options including trust, price, quality and delivery. The reviewed characterization tests do not establish comprehensive barrier coverage or deployment. | CAI-1 |
| CAI-R21 | Capture acceptance of specific, accurately described offers | PART | `workers/survey/src/index.html` renders an offer card and answer when configured; `workers/survey/src/worker.js` checks an offer belongs to the chosen product and is in-survey. Availability, accuracy of live offer data and end-to-end offer tests remain unverified. | CAI-6 |
| CAI-R22 | Initial survey short and mobile-friendly | PART | `workers/survey/src/index.html` states an estimated 3–4 minutes; the estimate is not a measurement. `tests/node/cai-survey-worker-characterization.test.mjs` exercises the synthetic Worker, not a mobile browser or completion-time study. | CAI-1 browser test at 360 px width and timing |
| CAI-R23 | Separate survey participation, product-specific follow-up consent and ongoing marketing consent | PART | `workers/survey/src/worker.js` records separate purposes; `tests/node/cai-survey-worker-characterization.test.mjs` asserts four synthetic consent rows, including separately denied follow-up and marketing. Follow-up wording is generic, not per product; deployed consent and historical import are unverified. | CAI-2, CAI-1 (g2) |
| CAI-R24 | Preserve historical consent | PART | `workers/survey/schema/0001_baseline.sql` defines wording text and version columns; `tests/node/cai-survey-worker-characterization.test.mjs` asserts synthetic purpose and version rows. It does not test preservation or import of historical consent. | CAI-3 import must carry wording and version |

## Lifecycle, demand, supply (M§8 to M§10)

| ID | Requirement | Class | Evidence | Proposed home |
|---|---|---|---|---|
| CAI-R25 | Lifecycle from identified prospect to loyal customer, plus dormant, declined, withdrawn | MISS | `docs/acquisition/DESIGN.md` section 7 proposes a qualified-prospect rule and lifecycle transitions; `docs/acquisition/REGISTERS.md` DEC-CAI-04 remains open, including loyal and dormant definitions. The proposal does not establish implementation or ratification. | CAI-4, DEC-CAI-04 |
| CAI-R26 | Aggregate demand by product, pack and unit, window, cluster, fulfilment preference, campaign, maturity | PART | Source: `workers/survey/src/worker.js` `demand()` filters by campaign and groups product, pack, unit, basis, grade, location and buying window, returning preference/intent state. Cluster and fulfilment grouping are not shown in that query; the characterization tests do not establish end-to-end aggregation. | CAI-5 |
| CAI-R27 | Keep general interest, stated quantity, reconfirmed acceptance and actual orders separate | PART | Source: `workers/survey/src/worker.js` `demand()` separately queries responses, demand lines, reconfirmations and imported orders. These labels do not establish that imported orders are independently verified or integrated with canonical settlement; hosted and end-to-end evidence remains missing. | CAI-5 reuses both |
| CAI-R28 | Prevent duplicate counting | PART | `workers/survey/src/worker.js` rejects reused codes and campaign-scoped phone numbers for invited responses, flags repeated prospect contact numbers, and counts distinct response IDs in `demand()`. `tests/node/cai-survey-worker-characterization.test.mjs` checks synthetic code and phone reuse. None proves household deduplication; DEC-CAI-02 remains proposed. | CAI-5 dedupe rules, DEC-CAI-02 |
| CAI-R29 | Do not expose individual purchasing behaviour to employers or coordinators without an authorized purpose | PART | `docs/acquisition/REGISTERS.md` R-CAI-02 requires an authorized purpose and minimum cell size for employer views; `workers/survey/src/worker.js` contains admin handlers and `DESIGN.md` proposes a separate demand read-model. Neither proves current access boundaries or employer-view absence. | CAI-5 minimum cell size, role design with M4 |
| CAI-R30 | Supplier price comparison, minimum quantities, volume discounts, landed cost, lead time | PART | `workers/survey/schema/0001_baseline.sql` defines product minimum, lead-time and unit-cost fields; `workers/survey/src/worker.js` reports missing values and scenarios. This does not establish supplier comparison, a landed-cost breakdown or verified supplier quotes. | CAI-6 |
| CAI-R31 | Shelf life, existing stock, committed quantities, expected contribution margin | PART | `workers/survey/src/worker.js` `demand()` reads stock, outstanding quantity and shelf-life fields and calculates a contribution percentage from price and unit cost. Stated demand is not committed quantity; source fields do not establish current inventory or validated margin assumptions. | CAI-6 |
| CAI-R32 | Customer savings against comparable market prices; downside inventory exposure | MISS | `docs/acquisition/DESIGN.md` proposes dated matched price observations, savings and exposure calculations with worked-example tests. That proposal is not evidence that the full acquisition calculation or current market-price inputs exist. | CAI-6 |
| CAI-R33 | Transparent forecasting assumptions; forecast separate from confirmed orders | PART | `workers/survey/src/worker.js` stores scenario assumptions and separately reports imported orders. `tests/node/cai-survey-worker-characterization.test.mjs` checks the legacy segment output without a default conversion; it is not a comprehensive forecast/order reconciliation test. Hosted settings and use remain unverified. | CAI-6 |
| CAI-R34 | Never initiate procurement from survey responses | IMPL | `workers/survey/src/worker.js` describes stated quantities as non-orders in its demand output; `api/product-request-survey.js` separately records NON_COMMITMENT. `tests/node/business-logic-v2-a8-survey-noncommitment.test.mjs` checks selected source text, not an end-to-end procurement boundary. The historical classification is not proof that every integration is safe. | Keep; add end-to-end boundary evidence |

## Outreach, metrics, rewards (M§11 to M§13)

| ID | Requirement | Class | Evidence | Proposed home |
|---|---|---|---|---|
| CAI-R35 | Consent-aware segmentation and campaign drafts for nine communication types | PART | `workers/survey/src/worker.js` selects audience by consent purpose and channel and stores outreach drafts. This source review does not establish all nine types, authorized sending, deployed settings or complete segmentation test coverage. | CAI-7 |
| CAI-R36 | Approval, suppression, frequency and authorization controls | PART | `workers/survey/src/worker.js` checks consent, channel, suppression and recent contact in `audience()` and requires approval before handoff; `tests/node/cai-survey-worker-characterization.test.mjs` tests synthetic opt-out, not the complete outreach workflow. Current operational controls and independent approver evidence remain unverified. | CAI-7, M4 |
| CAI-R37 | Campaign attribution through to actual orders | PART | `workers/survey/src/worker.js` `importOrders()` imports an external reference and associates a response where found; `demand()` queries linked imported rows. These imports alone do not verify an order, settlement, comprehensive attribution or deployed behavior. | CAI-8 |
| CAI-R38 | No live sends, airtime or paid services without authorization | IMPL | `tests/node/cai-survey-worker-characterization.test.mjs` exercises synthetic approval and CSV export with outbound fetch intercepted; it does not prove all paths, external handoff or the current hosted configuration. Authorization for live sends and funds remains separately required. | Keep; enforce by tests |
| CAI-R39 | Definitions and reports for completion rate, qualified demand, offer acceptance, first-order conversion, CAC, reward-only CAC, repeat rate, contribution margin, payback, sell-through, demand realization, customer savings, referral conversion | MISS | `docs/acquisition/DESIGN.md` proposes versioned definitions and reconciliation tests for the full set. `workers/survey/src/worker.js` exposes selected counts and accepts an optional conversion setting; `tests/node/cai-survey-worker-characterization.test.mjs` verifies no default in the tracked copy. Full metrics and hosted settings remain unverified. | CAI-8 |
| CAI-R40 | Distinguish incentivized and non-incentivized cohorts | PART | Source: `workers/survey/src/worker.js` `demand()` sums `responses.incentivized` in the approved-response total and product groups; this alone does not establish cohort attribution accuracy, comprehensive reporting or hosted data. | CAI-8 |
| CAI-R41 | Do not invent activity, results or conversion benchmarks | DEF | `workers/survey/src/worker.js` reads an optional `CONVERSION`; `tests/node/cai-survey-worker-characterization.test.mjs` asserts the segment is unestimated when unset. Historical deployed settings need separate private revalidation; the historical defect class is unchanged. | DEF-CAI-02 |
| CAI-R42 | Preserve approved GH₵10 airtime commitments | PART | `workers/survey/src/worker.js` creates configured participation payout rows after approval; `tests/node/cai-survey-worker-characterization.test.mjs` checks one synthetic queued reward and a budget refusal. These do not establish live payment, deployed settings or historical liability. | DEC-CAI-03 |
| CAI-R43 | Separate reward eligibility from feedback, purchase intent and marketing consent | IMPL | `workers/survey/src/index.html` says airtime does not depend on answers or optional follow-up/marketing consent; `tests/node/cai-survey-worker-characterization.test.mjs` checks synthetic optional consents and approval gating. That is not exhaustive proof of all answer and consent combinations or deployed behavior. | Keep repository behavior; deployment remains unverified |
| CAI-R44 | Prevent duplicate or fraudulent claims | PART | `workers/survey/src/worker.js` checks repeated invite codes and phones, records review flags and uses payout idempotency keys; `tests/node/cai-survey-worker-characterization.test.mjs` exercises synthetic reuse and queued reward cases. This does not establish comprehensive fraud prevention or actual liabilities. | CAI-9 |
| CAI-R45 | Record reward liability and fulfilment independently | PART | `workers/survey/src/worker.js` records queued/exported/sent payout states; its local characterization test checks synthetic creation and export without outbound payment. A separate authoritative liability journal and actual provider settlement evidence remain unverified. | CAI-9 |
| CAI-R46 | Evaluate whether the incentive gives economically viable acquisition | MISS | `docs/acquisition/REGISTERS.md` R-CAI-03 records the risk; `DESIGN.md` proposes a viability report based on measured conversion. An illustrative risk calculation is not observed acquisition economics or an authorization to pay. | CAI-9 |
| CAI-R47 | No Hubtel transactions or reward expansion without authorization | IMPL | `tests/node/cai-survey-worker-characterization.test.mjs` checks the tracked Worker source for selected provider names and intercepts outbound fetch during a synthetic payout-export path. This limited check cannot establish absence of other provider integrations or authorize reward expansion. | Keep |
| CAI-R48 | Referral reward of GH₵4 up to two per referrer | DEC | `workers/survey/src/worker.js` uses referral reward and cap configuration; `tests/node/cai-survey-worker-characterization.test.mjs` exercises synthetic referral flags. `REGISTERS.md` DEC-CAI-03 records referral reward and budget authorization as open; defaults are not authorization. | DEC-CAI-03 |

## Test requirements (M§14)

The Worker's source is now in the repository with 17 local characterization tests (public routes, admin authentication, submission rules, consent rows, reward gating, the budget cap, opt-out, and no outbound calls). Mobile completion, invitation and referral attribution across campaigns, historical consent import, lifecycle, aggregation, forecast and supplier calculations, outreach suppression, workplace privacy, order attribution and metric reconciliation have no coverage yet. In the repository, non-commitment (CAI-R04, `business-logic-v2-a8-survey-noncommitment`) and member communication consent and outbox behaviour (`sw1-rc2-member-communications`, `sw1-rc2-communications-durability`, `sw1-rc2-canonical-communications`) have tests; prospect lifecycle, aggregation, forecast, suppression, workplace privacy, supplier calculations, attribution and metric reconciliation have none. Test ownership by milestone is in `DESIGN.md` section 4.

## Owner clarification — 1 January 2027

CAI-R30 supplier price comparison, MOQ, volume breaks, landed cost and lead time are internal WorkersFoodClub procurement intelligence, not member-facing discovery/intent gates. CAI-R04 remains NON_COMMITMENT; verified/qualified demand claims follow existing C3 and #205/#206. CAI-R07 proposed evidence before commercial scale is not ratified by this clarification and is not a barrier to nonbinding research. Existing eligible stock can support governed sale without a fresh supplier quote. No change to recorded historical coverage or authorization. Refer to the [commercial boundary](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md#owner-approved-commercial-boundary--1-january-2027).
