# Commercial Readiness Scorecard

Application certification does not establish commercial readiness. No live payment, credit, settlement or incentive operation is authorized here. Evidence date 2026-12-29, `main` fcc8d88.

**Basis.** `docs/business-logic-v2/master-journey-truth-matrix.yaml` classifies 30 use cases: 0 PROVEN, 21 PARTIAL, 2 UNPROVEN, 7 MISSING. That matrix was written before several endpoints below existed (for example it lists no API for UC-13, and `api/fulfillment-release-code.js` now exists), so its counts are an upper bound on the gaps, not a current measure. Reconciling it is open work.

**How the tests prove things.** The J16 to J20 launch-journey test file reads source files and matches text patterns; it does not run the handlers. Behavioural evidence on PostgreSQL exists for membership, session, credit allocation and payment evidence (the `club-harness` suites), not for the order chain.

## Journey chain, from prospect to repeat purchase

| # | Step | Interface or API | Records | Test evidence | Status |
|---|---|---|---|---|---|
| 1 | Prospect to invitation | none in the application; outreach drafts live in the survey Worker | survey `outreach_drafts`, `contact_log` (both empty) | survey characterization tests (17) | Missing in the app; Worker only |
| 2 | Survey | survey Worker (`foodclub-survey`), source in `workers/survey` | survey `responses`, `codes`, `campaigns` | 17 characterization tests; live script equals recorded v5 | Partial; live defects open (register 01) |
| 3 | Demand intelligence | `/api/product-request-survey`, `/api/offer-intent*`, `/api/qualified-demand` (UC-14, UC-10) | `preview_member_commitment`, intent tables | tests exist per endpoint; no link from survey data into the application | Partial; no survey-to-application path |
| 4 | Customer onboarding | `/api/membership-apply`, `-application-decide`, `enrollment-verify-*`, `member-auth-*` (UC-01, UC-02) | membership, identity, session tables | PostgreSQL suites; real-browser sign-in suites; independent review of #185 | Partial; the strongest area |
| 5 | Grocery discovery | `/api/member-offers`, `/api/catalog-offers`, `/api/offer-view` (UC-05, UC-06) | offers, catalog | unit tests; club price-list in the club Worker | Partial |
| 6 | Order | `/api/commit-sandbox` (UC-07, UC-09); preview-only, fixed preview participant | `preview_member_commitment` | route-boundary tests; J16 text-pattern test | Partial; preview only |
| 7 | Payment | `/api/pay-sandbox` (UC-08); membership fee `membership-subscription-pay-sandbox` | `preview_sandbox_payment`, `electronic_payment_evidence` | unit tests; no provider path | Unproven; no real provider callback |
| 8 | Fulfillment | `/api/fulfillment-ready`, `-release-code`, `-release-redeem`, `accept-fulfillment` (UC-24, UC-13) | `preview_fulfillment`, release codes | race-safety test; operator-tier test | Partial; no stock or supplier side (UC-19 to UC-21 MISSING) |
| 9 | Customer support | `/api/support-case`, `-transition`, refunds `authorize-refund`, `complete-refund` (UC-28, UC-26) | `support_case`, `preview_refund_remedy` | endpoint tests | Partial |
| 10 | Repeat purchase | a new commitment can follow a closed one; renewals by `membership-renewal-*` | invoices, commitments | renewal concurrency test | Partial; no reorder or retention flow |

Not covered by any endpoint: referral reward (UC-15), delivery notification (UC-18), supplier quote and procurement (UC-19, UC-20), grower supply (UC-21), item credit (UC-11 and UC-12 partly built in #194 and #163, not live).

## Shortest legitimate path to one simulated grocery order (WFC-PILOT-001 preparation)

All steps use synthetic data in the isolated test environment, simulated payment only, no real customer and no live money.

1. Seed one synthetic member and one operator. No seeding script exists on `main`; an earlier one lives only on the unmerged integration branches (#186). Creating a fixture for this path is work still to do.
2. Member applies, operator decides, member signs in (UC-01, UC-02).
3. Operator publishes one offer with a minimum order quantity and capacity (UC-06).
4. Member commits to the offer (`commit-sandbox`) and pays with `pay-sandbox` (UC-07, UC-08).
5. Operator inspects qualified demand (`qualified-demand` is GET only and changes nothing) and closes the offer to further commitments with `DELETE` on `catalog-offers`, which sets it to CLOSED (UC-10, UC-06).
6. Operator marks the order ready; the member requests a release code; the operator redeems it; the member accepts (UC-24, UC-13).
7. Member opens a support case about a shortfall; operator authorizes and completes a refund (UC-28, UC-26).
8. Member places a second order (repeat).

**Authentication break between steps 2 and 4.** Member sign-in issues a session token (`wfc_…`). Outside production, `lib/application-auth.js` accepts only preview tokens for the sandbox order endpoints, which are also fixed to one preview participant, and in production those endpoints are refused outright. A member who signed in cannot therefore be carried through checkout today. The simulated order has to use the separate preview credentials, and it does not demonstrate continuity from onboarding to purchase. Closing this gap is a prerequisite for a real pilot, not only for the test.

**What is missing for step 6:** a stock lot. UC-22 and UC-23 are PARTIAL, so a synthetic lot would be created by test setup, not by a supplier flow.
**What does not exist:** one test that runs steps 2 to 8 in order against a real PostgreSQL database. Building it on `tests/node/club-harness.mjs` is the next engineering step; it would convert eight PARTIAL rows into demonstrated behaviour and expose any break between endpoints.
**Not included, by design:** real payment provider, survey data feeding the application, referral reward, supplier procurement.

## Decisions that block commercial use

| Area | Decision needed |
|---|---|
| Customer acquisition | referral reward and budget cap (live Worker already carries GH₵4 and GH₵11,000), airtime procedure |
| Pricing | discount policy and margin |
| Payment | provider, rails, fees, who receives webhooks |
| Credit | repayment rule ratification, refund and unapplied-funds treatment |
| Operations | pickup versus delivery, supplier terms |

## M05 enterprise recovery commercial acceptance — 2026-12-30

The [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) governs E5 and K. The earlier single synthetic order outline is not an acceptable substitute for the combined two-distinct-member browser + real PostgreSQL journey. Reuse non-binding cart model and durable commands; verify authenticated capacity/quantity/terms, commitment, simulated settlement, qualified demand, internal supplier/quote and sourcing approvals where new procurement is required, custody/lot and allocation, pickup, receipt/acceptance, shortfall/refund and repeat purchase with wrong actor/amount/currency, replay and concurrency denials and reconciliation. Measure first fulfilled household and repeat cohorts, matched net savings after fees, comparable specification/time/place, landed cost, margin/contribution, loss, fulfillment reliability and acquisition cost; distinguish forecasts, isolated simulation and actual evidence. Never substitute survey registrations or reward claims for paying fulfilled households. Owner-approved commercial thresholds remain private. #220 is a partial workspace correction, not evidence that checkout works. Commercial readiness remains NOT CERTIFIED; no actual funds, procurement or live communications authorized.

### Owner clarification — 1 January 2027

Measure member acquisition/engagement separately from internal procurement. The member transacts only with WorkersFoodClub; no supplier/RFQ or landed-cost prerequisite for nonbinding discovery/intent/preview, and eligible stock can support sale without a new quote. Govern price, availability, capacity, terms and savings for the applicable offer/commitment. Measure forecast vs actual cost and margin from applicable internal cost/stock/sourcing evidence, not from a universal quote requirement. The integrated new-procurement journey remains required for G/H acceptance, alongside the supplier-independent preview and eligible-stock paths; no commercial readiness claim yet. See the [merchant/procurement boundary](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md#owner-approved-commercial-boundary--1-january-2027).
