# WFC-CAI-001A: commercial requirements and capability audit

Status: first delivery, read-only audit. Nothing in this document was deployed, merged, sent or paid. No production data was changed.

Evidence date: 2026-12-29 (UTC). Every fact below carries its source. Anything not read is listed under "Not read" at the end of each section.

## 1. What the audit covered

| Source | Read | Result |
|---|---|---|
| WFC-BP-002 Master Business Plan v2.0 (Drive `1Qkfv3HB…`) | Whole document | Used for requirements and gates |
| WFC-BP-002 duplicate `(1).docx` (Drive `1dqunVa5…`) | Size and timestamps only | Same byte size as the original (61,174); not diffed |
| Customer Acquisition Workflow | Not found | See `REGISTERS.md`, missing input M-1 |
| WFC Customer Acquisition Strategy | Not found | See `REGISTERS.md`, missing input M-2 |
| Existing financial models, approved commercial assumptions | Referenced by BP-002 only (sources S3, S3b are ChatGPT library links) | Not retrievable from here; missing input M-3 |
| Repository `handshakemallmarketing/WorkersFoodClub`, `main` at `cc03c66f` | Survey, intent, communications, demand, catalog, inventory, fulfilment code and SQL | Section 3 |
| Live survey: Cloudflare Worker `foodclub-survey` and D1 `foodclub-survey` | Deployed code (all three parts, partly skimmed, see below) and D1 schema plus aggregate counts | Section 2 |
| DNS for `workersfoodclub.com` | Read-only record list | Section 2 |

The Drive folder `WorkersFoodClub` holds five files: the BizPlan, the Operating System document, the 22 September review summary and the two copies of BP-002. A Drive-wide title and full-text search for "Acquisition Workflow" and "Acquisition Strategy" returned nothing relevant (it returned an unrelated "Hookmint - Acquisition Engine" document and a US market-entry strategy, neither of which is a WorkersFoodClub document). The BizPlan (460 KB) and the Operating System document were not read in this pass.

## 2. Current-state architecture

```mermaid
flowchart LR
  subgraph Edge["Cloudflare"]
    S["survey.workersfoodclub.com<br/>Worker foodclub-survey"]
    D1S[("D1 foodclub-survey<br/>responses, codes, consents,<br/>demand_lines, payouts ...")]
    W["workersfoodclub.com<br/>Worker workersfoodclub"]
    D1N[("D1 workersfoodclub-signups")]
  end
  subgraph Rail["Railway (test env only for this work)"]
    APP["WorkersFoodClub app<br/>(PRs #185 / #186 not merged)"]
    PG[("PostgreSQL<br/>canonical identity, membership,<br/>offers, orders, communications")]
  end
  S --- D1S
  W --- D1N
  APP --- PG
  S -. "no link: phone and invite code only" .-x APP
```

Facts behind the diagram:

- `survey.workersfoodclub.com` is a proxied AAAA record (`100::`) in the zone, modified 2026-12-29 04:07 UTC. That is the usual placeholder for a Worker route, and the Worker `foodclub-survey` (created 2026-12-29 04:06 UTC, last modified 2026-12-29 16:17 UTC) is the only survey Worker in the account, so the link is inferred; the route binding itself was not read. The apex and `www` carry the same kind of record, and the account has a Worker named `workersfoodclub`. There is no `outreach.workersfoodclub.com` record.
- The survey Worker uses its own D1 database (500d5e57…, created 2026-12-29 04:05 UTC). It has no connection to the repository's PostgreSQL schema.
- The repository contains no source for the survey Worker, no deploy workflow for it and no tests of it. The only copy of its source that this audit found is the deployed bundle. Answer to "is the live survey connected to the authoritative repository": **no**.
- The Worker has five versions, all created on 2026-12-29 through `wrangler` (04:07, 11:35 twice, 15:59 and 16:17 UTC). This audit read the bundle at about 17:00 UTC, so it describes version 5. Attribution is in `CAI-001B-EXPOSURE.md` section 2: the account's own identity made every change; the log does not name the tool. Correction: the hash prefixes first printed here did not reproduce and were withdrawn. The verified hashes are in `workers/survey/PROVENANCE.json`.
- The repository already holds a second, separate prospect surface: `offer_intent_response` and `guest_intent_lead` (migration `040_offer_intent.sql`, endpoints `api/offer-intent*.js`). Guests there are identified by a typed name and a phone number, verified by a one-time code, and every response carries `economic_classification = 'NON_COMMITMENT'`. So there are now two prospect identity stores keyed on phone: D1 `responses.phone` and Postgres `guest_intent_lead.phone_normalized`, with no crosswalk.

### Live data, as counted (aggregates only; no names or phone numbers were read)

| Table | Rows | Note |
|---|---|---|
| `codes` | 1,000 | Invite codes with `roster_id` and `workplace` |
| `responses` | 1 | `employee-pilot`, status `rejected` |
| `campaigns` | 2 | `employee-pilot` (live, invite code required, reward on, survey version g1); `prospect-research` (draft, no code, no reward) |
| `consents`, `demand_lines`, `payouts`, `orders`, `suppression`, `contact_log`, `outreach_drafts`, `reconfirmations`, `scenarios`, `audit` | 0 each | |
| `products`, `offers` | 0 each | No price book is loaded, so the survey's item screens have no items to offer |

Consequences: there are no historical responses to preserve in this database beyond the one rejected row; there is no airtime liability; there are no consent records. Whether an earlier survey store exists elsewhere (the Worker's code refers to an "old workplace-meal survey", version v1) is not established; see missing input M-4.

### What the Worker does (from the deployed code)

Read in full: the `research.js` section (consent wording, option lists, `submitGrocery`), the `demand()` function and the submit router. Read by function signature and targeted search only: the admin handlers, payout handlers (`approveOne`, `exportDue`, `mark`), outreach handlers, `importOrders`, `reconfirm`, and the admin and opt-out HTML. Statements below about those are limited to what their signatures, SQL and comments show.

- **Eligibility and incentives.** Invite code (4 to 16 characters, looked up in `codes`), one response per code and per phone in the employee campaign (unique indexes `ux_resp_code`, `ux_resp_phone_employee`), 18+ and Greater Accra checks, honeypot, minimum completion time (45 seconds for g1, 60 for v1), network choice for airtime.
- **Referral.** Each approved invited response gets a code `R-xxxxxx`. A referral code supplied at entry is checked for existence, self-referral and a cap (`MAX_REFERRALS`, default 2). Failures set flags and send the response to review; they do not reject it.
- **Airtime.** A `payouts` ledger with an idempotency key, a hold period (`HOLD_HOURS`, default 24), a budget cap (`BUDGET_GHS`, default 11,000), a participation amount (`PARTICIPATION_GHS`, default 10) and a referral amount (`REFERRAL_GHS`, default 4). Statuses queued, exported, sent, failed, cancelled. Payment is a CSV export that a person executes; there is no Hubtel call in the code. On 2026-12-29 the Worker's settings were read: each value equals the default named here, and `CONVERSION` is set explicitly (see `CAI-001B-EXPOSURE.md` section 3).
- **Consent.** Four separate purposes with versioned wording (`c2`): `survey_admin` (always), `airtime` (invited only), `followup`, `marketing`, each with channels (WhatsApp, SMS, call). Stored append-only in `consents` with the wording text and version. A public opt-out page and endpoint write withdrawal rows and a `suppression` row.
- **Non-commitment.** The survey states it is not an order or reservation, and the demand report carries the caveat "Stated quantities are what people say they might buy. They are not orders, reservations or a purchasing requirement."
- **Demand ladder.** `demand()` reports preference, intent (a buying window other than "unsure"), offer-specific answer, recorded reconfirmation and imported orders as separate levels, groups by product, pack, quantity basis, grade, location and window, and states that people are counted as respondents, not households. Scenario figures appear only when the operator enters low, base and high rates; per-week and per-month quantities are excluded from scenarios.
- **Supply fields.** `products` carries stock on hand, quantity on order, lead time, minimum order, shelf life, landed unit cost, storage capacity, capacity per order and seasonality. The report lists which of these are missing per product.
- **Outreach.** Audience selection, drafts, approval, a minimum gap between contacts (`OUTREACH_MIN_DAYS`, default 14), a `contact_log`, a suppression check, a fixed footer with the opt-out address and a fixed "This is not an order" note for offers. Handoff is a CSV; the Worker sends nothing.
- **Admin.** One shared bearer token (`ADMIN_TOKEN`) compared in constant time. No per-person identity. The `audit` table exists and is empty.

### Not read in section 2

The complete bodies of the payout export and mark handlers, `importOrders`, the matching rule that links an imported order to a response, and the admin page markup beyond the two lines changed in the repository copy. The approval, budget, admin authentication and opt-out handlers were read in full for `CAI-001B-EXPOSURE.md`. Statements that depend on them are marked "to verify" in `REGISTERS.md`.

## 3. Repository inventory relevant to acquisition

Source: `main` at `cc03c66f`. PRs #185 and #186 are unmerged and are not relied on.

| Capability | Location | State |
|---|---|---|
| Member product-request survey (non-commitment) | `api/product-request-survey.js`, table `member_product_request_survey` (012), test `business-logic-v2-a8-survey-noncommitment.test.mjs` | Member-only, writes disabled when `APP_ENV=production` |
| Guest "I'd want this" intent with phone verification | `api/offer-intent*.js`, migration 040 | Non-commitment by constraint; guest = name + phone |
| Qualified demand, commitments, payment evidence | `api/qualified-demand.js`, `packages/demand`, migration 022 | Member side, money-backed; the authoritative demand ladder above "intent" |
| Catalog, offers, price versioning | `packages/catalog`, `api/catalog-admin.js`, `api/catalog-offers.js`, migrations 027, 034 | Present |
| Inventory and fulfilment | `packages/inventory`, `pilot-inventory`, `fulfillment`, `pilot-fulfillment`, `api/fulfillment-*.js` | Present, pilot scope |
| Orders and checkout | `packages/pilot-checkout`, `api/member-orders.js`, `api/operator-orders.js`, `api/pay-sandbox.js` | Sandbox payments only |
| Member communications and consent | `packages/communications`, migration 005 (`member_communication_preferences`, `member_communication_consent_event`, `communication_outbox`) | Transactional vs promotional classes; keyed by member, not prospect |
| Operator broadcast | `api/admin-broadcast.js` | `POST` returns 503 `ADMIN_BROADCAST_SENDING_NOT_CERTIFIED` by design |
| Promotions | `api/promotions.js`, `promotion-compliance.js` | Present |
| Referral, airtime, invitation codes for prospects | none | Authority invitations (`api/authority-invite*.js`) are for employees and household beneficiaries, a different purpose |
| Supplier, RFQ, quotation, landed-cost | none | Only `packages/economics` references; no supplier tables |
| Campaign, segment, suppression for prospects | none | |
| Prospect lifecycle | none | Membership lifecycle exists (migration 019) and is a separate dimension |
| Backoffice | PR #185 (unmerged) | Employee access depends on M4 |

## 4. Existing survey question mapping (live survey version g1)

Source: the deployed `index.html` and `worker.js` validation. "Mandate item" refers to section 7 of WFC-CAI-001.

| Screen | Question (short form) | Stored in | Mandate item | Verdict |
|---|---|---|---|---|
| Eligibility | Invite code; coworker referral code | `responses.code`, `referred_by` | Invitation, referral | Present |
| Eligibility | 18 or older; Greater Accra | rejection flags only | Eligibility | Present |
| Eligibility | Which describes you (employee, prospective member, WFC staff) | `respondent_type` | Segmentation | Present |
| Now items | Which of 15 staples do you buy | `answers.buy_items` | Frequently purchased products | Present |
| Now detail | Where (market, supermarket, vendor, online, wholesale) and how often, per item | `answers.bw_*`, `bf_*` | Current purchasing locations; frequency | Present |
| Spending | Spend in the last 4 weeks (band) | `answers.spend_band` | Expenditure | Present as bands |
| Spending | Household size band | `answers.hh_size` | Household context | Present |
| Spending | Hardest part of shopping | `answers.difficulty` | Barriers | Present |
| Online | "I will order online if…" (savings, convenience, quality, freshness, reliability, selection, not online) | `answers.motive` | Reasons for switching | Partial: states what would persuade, not why they leave the current seller |
| Online | What would most stop you | `answers.barrier` | Trust, price, quality, fulfilment barriers | Present |
| Items | Up to 3 items from the price book | `demand_lines` | Preferred products | Blocked: no products loaded |
| Item | Quantity, basis (purchase, week, month), grade, brand | `demand_lines` | Pack sizes, quantities | Present, blocked as above |
| Price | Would you buy at the planned price, or this exact offer; substitution rule | `demand_lines.price_response`, `offer_response` | Acceptance of specific offers | Present, blocked: no offers |
| When | First buying window; joint-round willingness | `demand_lines.buy_window`, `answers.consolidate` | Buying window | Present |
| How | Order method, payment preference, pickup or delivery | `answers.method`, `payment`, `fulfil` | Ordering channel, fulfilment | Present |
| Where | Area, pickup point, receiving window, acceptable fee | `answers.location`, `pickup_point`, `fulfil_window`, `fee_ok` | Pickup and delivery | Present |
| Airtime | Phone and network (invited only) | `responses.phone`, `network` | Airtime | Present |
| Contact | Follow-up consent; marketing consent; name; phone; channel | `consents`, `responses` | Separate consents | Present; follow-up consent is about "the items and quantities I said", not per product |
| (none) | Payday timing or pay-cycle effect on buying | | Payday behaviour | **Missing** |
| (none) | Product-specific follow-up consent | | Consent separation | **Missing** (generic follow-up only) |

Two further observations. The welcome copy already frames the survey as household grocery planning and states "There is no payment and no airtime" for non-invited campaigns, so the rationale correction in section 7 of the mandate appears to be done in g1; the older v1 code path (`decide2`) is still reachable by a direct POST that omits `survey_version`. The 3 to 4 minute completion claim and mobile behaviour were not tested here.

## 5. Customer acquisition workflow

The Customer Acquisition Workflow document was not available, so this is the workflow implied by the mandate (section 8) and BP-002 section 5, drawn so that it can be corrected when the source arrives. It is not a statement of approved process.

```mermaid
stateDiagram-v2
  [*] --> IdentifiedProspect
  IdentifiedProspect --> Invited: invitation approved and sent
  Invited --> SurveyCompleted: survey submitted
  SurveyCompleted --> QualifiedProspect: eligible, not duplicate, intent stated
  QualifiedProspect --> OfferPresented: specific offer shown
  OfferPresented --> IntentReconfirmed: prospect reconfirms
  OfferPresented --> OfferDeclined: prospect declines
  IntentReconfirmed --> FirstTimeBuyer: first order fulfilled
  FirstTimeBuyer --> RepeatBuyer: second order
  RepeatBuyer --> LoyalCustomer: threshold to be defined
  FirstTimeBuyer --> Dormant: no order within window
  RepeatBuyer --> Dormant
  LoyalCustomer --> Dormant
  Dormant --> OfferPresented: reactivation offer
  OfferDeclined --> OfferPresented: new offer
```

Six dimensions stay separate and each keeps its own history: commercial lifecycle (above), membership, survey participation, reward eligibility, communication consent per purpose and channel, and orders and payments. Withdrawal of consent is not a lifecycle state; it blocks contact in any state.

## 6. Findings that need an owner's attention first

1. The live survey had no source control, tests or deploy path, and was redeployed twice during this session by the account's own identity through a tool the log does not name (DEF-CAI-01). Recovery of the source and tests is in `workers/survey`.
2. Its data store is a second identity island keyed on phone (R-CAI-01).
3. The `employee-pilot` campaign is live, public and reward-enabled with 1,000 codes loaded (DEC-CAI-03 asks whether that is intended).
4. The employee summary applies a conversion factor of 0.2 with no evidence, and the live Worker sets it explicitly (DEF-CAI-02).
5. A request that omits `survey_version` reaches the legacy path, which records no consent and still queues a reward after approval (DEF-CAI-08, found while writing tests).

Details, severities and proposed handling are in `REGISTERS.md`.
