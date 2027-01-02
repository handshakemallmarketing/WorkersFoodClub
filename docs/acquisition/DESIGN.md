# WFC-CAI design: database, API, dependencies, PR plan, acceptance

Proposal only. Nothing here is implemented or approved. Each section names the decision it waits on in `REGISTERS.md`.

## 1. Architecture decision proposed (DEC-CAI-01)

Keep the Cloudflare Worker as the **intake edge** for `survey.workersfoodclub.com`, because it exists, is mobile-first and costs nothing to run. Move its source into the authoritative repository (`workers/survey/`) with tests and a CI check, and make PostgreSQL the single store for the **relationship**: prospect identity, consent, lifecycle, demand, campaigns, rewards and attribution. D1 becomes a buffer that is drained into PostgreSQL by an idempotent batch, then treated as a replica for reconciliation, not as a second source of truth.

`outreach.workersfoodclub.com` is not built as a separate application. Campaign drafting, approval and suppression live in the existing backoffice and PostgreSQL; the hostname, if wanted, is only the public opt-out and preference page. No send path is enabled until M4 delivers a certified scheduler and email provider.

Rejected alternatives: rebuilding the survey inside the Railway app now (discards working, mobile-tuned intake and delays the pre-order evidence BP-002 §20 asks for); leaving D1 as the system of record (permanent identity island, contrary to M§5).

## 2. Proposed database changes (PostgreSQL, new migration range)

All tables are additive. No existing table changes. Prospect rows never reference `member` identity directly.

| Table | Purpose | Key constraints |
|---|---|---|
| `acq_prospect` | One row per distinct prospect | `prospect_id` PK; `source_system` (`survey_d1`, `guest_intent`, `backoffice`); `source_ref`; unique `(source_system, source_ref)` |
| `acq_contact_point` | Phone or email with verification state | unique `(kind, value_hash)`; `verified_at`; value stored encrypted, hash for lookup; no merge across prospects without a recorded evidence row |
| `acq_identity_link` | Evidence-based link from a prospect to a member or another prospect | `evidence_kind` in (`verified_contact`, `invite_code`, `staff_confirmed`); `status` in (`proposed`, `confirmed`, `rejected`); a link is never created from a name |
| `acq_consent_event` | Append-only consent per purpose and channel | purposes `survey_admin`, `airtime`, `followup_product`, `marketing`; carries wording text and version; current state is derived from the latest event; no update or delete |
| `acq_suppression` | Opt-outs and bounces | keyed on contact point; a row blocks all drafts for that contact regardless of lifecycle state |
| `acq_survey_response` | Survey header | `survey_version`, `campaign_id`, `incentivized`, flags, `economic_classification` fixed to `NON_COMMITMENT` by CHECK |
| `acq_demand_line` | Product-level stated demand | references a price-book product; `qty_basis`, `buy_window`, cluster, fulfilment preference; `UNIQUE (response_id, product_id)`; no foreign key to orders or commitments |
| `acq_lifecycle_state` and `acq_lifecycle_transition` | Current state and append-only history | allowed transitions enforced by a table of pairs; each transition has actor, reason, timestamp |
| `acq_campaign`, `acq_message_draft`, `acq_message_approval` | Draft, approve, hand off | approver differs from author; frequency and suppression checked at approval and again at hand-off |
| `acq_reward_entitlement`, `acq_reward_liability_event`, `acq_reward_fulfilment_event` | Reward eligibility, liability and fulfilment as three independent append-only records | provider reference unique; fulfilment cannot exist without a liability event |
| `acq_attribution` | Link of an order to a campaign touch | many-to-one; recorded with the rule used; unmatched orders stay unmatched |
| `acq_supplier`, `acq_supplier_quote`, `acq_quote_price_break` | Quotes with validity, minimum order, lead time, price breaks | one quote row per supplier, product, pack and date |
| `acq_price_observation` | Market price observations for the savings calculation | SKU or equivalent grade, pack, location, date, source |
| `acq_forecast_assumption`, `acq_forecast_run` | Explicit assumptions and dated runs | no default values; a run without assumptions is rejected |
| `acq_metric_definition` | Versioned definitions for the thirteen metrics in M§12 | numerator, denominator and exclusions as text and as a tested query |

Retention and personal data: phone and name sit only in `acq_contact_point` and in the consent event's channel fields. Demand and reporting views use `prospect_id`. A purge job honours withdrawal by deleting contact values and keeping the hashed suppression record.

## 3. Proposed API changes

| Endpoint | Purpose | Authorization |
|---|---|---|
| `POST /api/acq/ingest` (internal) | Idempotent batch from the Worker: responses, consents, opt-outs | HMAC-signed by a secret the Worker holds; rejects replays by batch id |
| `GET /api/acq/prospects` and `/:id` | Backoffice list and detail | Employee role `acq.read`; detail needs `acq.read_pii` |
| `POST /api/acq/lifecycle/:id/transition` | Move a prospect | `acq.manage`; transition table enforced |
| `GET /api/acq/demand` | Aggregated demand ladder | `acq.read`; cells under a minimum respondent count are suppressed, so a workplace cannot be profiled |
| `POST /api/acq/campaigns`, `/:id/drafts`, `/:id/approve` | Draft and approve | `acq.campaign`; approval by a different actor |
| `GET /api/acq/handoff/:draftId` | Approved audience as a file | Only after approval and a suppression re-check; **sending stays disabled** |
| `GET /api/acq/rewards` and `POST …/liability`, `POST …/fulfilment` | Ledger views and events | `acq.rewards`; fulfilment requires a recorded owner authorization id |
| `GET /api/acq/metrics` | The thirteen metrics with definitions | `acq.read` |
| Public `GET/POST /optout` | Withdrawal, hosted at the survey hostname | None; rate-limited, writes a consent event and suppression |

Roles map onto the employee authority model already in the repository (migration 015, `lib/workforce-domains.js`) and need the M4 employee identity provider before real staff are granted anything.

## 4. Dependency map between WFC-M4 and WFC-CAI

| CAI work | Needs from M4 | Can proceed now? |
|---|---|---|
| CAI-0 audit | nothing | Done in this PR |
| CAI-1 source import and characterization tests | nothing | Yes |
| CAI-2 prospect identity and consent schema | backup and isolated restore before any real prospect data lands in PostgreSQL | Schema and synthetic tests: yes. Real data: no |
| CAI-3 D1 to PostgreSQL ingest | same restore evidence; privacy and audit logging | Synthetic only |
| CAI-4 lifecycle | none for logic; staff attribution needs the employee IdP | Logic yes |
| CAI-5 demand read-model and backoffice view | employee IdP, role lifecycle (staff access) | Read-model yes; UI behind feature flag |
| CAI-6 price book, quotes, forecast | none for logic; quote data needs supplier input from the owner | Logic yes |
| CAI-7 outreach drafts and approval | scheduler owner, email provider, monitoring (all M4) before any send | Drafts yes; sending no |
| CAI-8 attribution and metrics | order data from the integrated release (#185/#186 merged) | Definitions yes; production reconciliation no |
| CAI-9 reward ledger on canonical identity | audit logging; owner authorization for any fulfilment | Ledger yes; execution no |

M4 items that do not depend on CAI and are not delayed by it: server-side session generation ids, employee IdP verification, restore exercise, scheduler ownership, independent review of #185 and #186.

Neither workstream's PRs share branches. CAI branches start from `main`. Until #185 and #186 merge, CAI code must not import anything introduced there.

## 5. Incremental pull-request plan

Sequence after WFC-CAI-001B, following the owner's priority order: (1) source recovery, (2) security and exposure, (3) canonical identity and consent, (4) survey integration, (5) qualified demand, (6) outreach foundation, (7) reward governance, (8) procurement intelligence, (9) integrated certification. The table keeps the PR names from the audit. Step 1 and the assessment part of step 2 are done in `feat/cai-001b-survey-recovery`; the order of CAI-6 moves after CAI-9 because quotes and a price book need supplier input that does not exist yet and no other step waits on them.

Each PR is small, starts from `main`, passes exact-head CI, and states its evidence class (local, CI, hosted, production) separately.

| PR | Content | Evidence it must carry | Blocked by |
|---|---|---|---|
| CAI-0 | This audit | Review by `basetrustlayer` or the owner | none |
| CAI-1 (done in `feat/cai-001b-survey-recovery`) | `workers/survey/` source, `wrangler` config without secrets, characterization tests of validation, referral cap, consent writing, opt-out, demand ladder; question set g2 (payday, switching reason, product-specific follow-up consent) behind a new version id | Unit tests; browser test at 360 px; a diff of the imported bundle against the hashes in the audit | DEC-CAI-01, DEC-CAI-07 (source publication), owner access to the Worker's current source |
| CAI-2 | Migration for prospect, contact, link, consent, suppression tables; crosswalk rules; tests for no-merge-by-name and append-only consent | Local PostgreSQL tests, CI | CAI-1 not required |

Status 2027-01-01: the CAI-2 schema is built as migration 043 under WFC-CONS-006 E1 (#222) with `acq_prospect`, `acq_prospect_verification`, `acq_identity_link`, `acq_consent_event`, `acq_suppression` and `acq_audit_event`. `acq_contact_point` and the lifecycle transition tables are not built; state is derived. Interfaces and open gaps are in the [identity register](../wfc-cons-003/05-CANONICAL-IDENTITY-AND-DATA-OWNERSHIP-REGISTER.md).

Status 2027-01-02: migration 043 is source-merged (#241, accepted as the E1 source foundation). A synthetic-only survey crosswalk (planner and applier, no migration, no route) is built under WFC-CONS-006 E2 (#223); it does not change the CAI-3 row below, which still needs the ingest endpoint and reconciliation report, and it imports no real data. Mapping, quarantine rules and limits are in the identity register.
| CAI-3 | Ingest endpoint and the D1 export script; reconciliation report | Synthetic end-to-end, counts reconcile | CAI-2; M4 restore evidence for real data |
| CAI-4 | Lifecycle tables, transition enforcement, API | Table-driven transition tests | DEC-CAI-04 (state definitions) |
| CAI-5 | Demand read-model, minimum-cell suppression, backoffice page behind a flag | Aggregation fixtures with duplicate and identity edge cases; privacy tests | CAI-2, CAI-4; M4 IdP for real staff |
| CAI-6 (sequenced eighth) | Price book, suppliers, quotes, price breaks, landed cost, savings, forecast with mandatory assumptions | Calculation tests with worked examples; refusal without assumptions | Supplier data; BP-002 price-book inputs |
| CAI-7 | Campaign drafts, approval by a second actor, frequency and suppression, handoff file; send disabled | Suppression and frequency tests; test that no outbound call exists | CAI-2; M4 for any send |
| CAI-8 | Attribution and the thirteen metric definitions with reconciliation tests | Reconciliation fixtures: metrics equal counts from raw rows | #185/#186 merged for real orders |
| CAI-9 | Reward ledger, viability report | Duplicate-claim and liability-versus-fulfilment tests | DEC-CAI-03; owner authorization for any fulfilment |

## 6. Acceptance criteria per commercial milestone

| Milestone | Passes when | Evidence class |
|---|---|---|
| CM1 Audit accepted | Owner confirms the classification in the traceability matrix and answers the decisions marked blocking | Review |
| CM2 Survey under control | Worker source in the repository; deploying from the repository reproduces the live bundle's behaviour on the characterization suite; no unexplained differences; g2 question set passes browser tests on a 360 px viewport and a measured median completion time is recorded | Local, CI |
| CM3 One identity | Synthetic D1 batch loads into PostgreSQL idempotently; replaying it changes nothing; no prospect is linked to a member without recorded evidence; consent history including wording version survives the load | Local, CI; hosted after M4 restore evidence |
| CM4 Lifecycle | Every allowed and every disallowed transition is tested; history is append-only; the six dimensions change independently | Local, CI |
| CM5 Demand | Aggregates reconcile to raw rows; stated, reconfirmed and ordered quantities never sum together; a workplace with fewer respondents than the minimum cell shows nothing; duplicate responses are counted once | Local, CI |
| CM6 Offers and supply | Landed cost, minimum-order, price-break, shelf-life and exposure calculations match worked examples; savings use dated matched observations; a forecast cannot run without explicit assumptions; no procurement action exists | Local, CI |
| CM7 Outreach (drafts) | Suppressed and withdrawn contacts never appear in a handoff; frequency limit holds across campaigns; approval needs a second actor; static check proves no send call | Local, CI |
| CM8 Performance | Each of the thirteen metrics has a versioned definition, a query and a reconciliation test; no figure is shown when the denominator is zero; incentivized and non-incentivized cohorts are always separate | Local, CI |
| CM9 Rewards | One reward per entitlement; liability and fulfilment independent; fulfilment impossible without a recorded authorization; viability report uses measured conversion only | Local, CI |
| CM10 Commercial readiness | Hosted verification of CM2 to CM9 on a test environment with labelled synthetic data and cleanup proof; owner authorizations for any live communication or payment; independent review | Hosted, then owner decision. **Not claimed by this plan.** |

The commercial outcome the mandate names (turning purchasing intelligence into viable offers, orders and repeat relationships) is measured only after real orders exist. Nothing in CM1 to CM9 shows it.

## 7. Lifecycle and demand definitions (proposed, pending DEC-CAI-04)

These replace the state names in `CAI-001A-AUDIT.md` section 5. They are written as rules a query can test. No threshold below is a business target; where a number would be needed, the rule says "to be set" instead.

| Stage | Enters when | Leaves when | Evidence kept |
|---|---|---|---|
| INVITED | An invitation exists for a person or a code (invite code, referral, or an outreach send). | The person opens the survey (ENGAGED) or the invitation expires or is withdrawn. | Invitation id, source, date |
| ENGAGED | The person opened the survey or replied to an invitation. | A response passes server validation (SURVEY RESPONDENT) or the engagement lapses (period to be set). | First-seen date |
| SURVEY RESPONDENT | One non-rejected response exists for a verified contact point. | The response meets the qualified-prospect rule, or an operator declines it. | Response id, survey version, flags |
| QUALIFIED PROSPECT | The response names at least one product and pack, a quantity, a buying window, a location in a served area, and a granted product-specific follow-up consent, with no open review flag. A completed survey alone does not qualify. | An offer is presented, or consent is withdrawn. | The five fields, the consent event, the reviewer |
| OFFER RECIPIENT | A specific offer (product, pack, price, fees, fulfilment date) was shown to the person, in the survey or by an approved message. | The person states intent, or declines or ignores the offer (period to be set). | Offer id, channel, time |
| PURCHASE INTENT CONFIRMED | After the offer, the person stated acceptance of that price. Reconfirmation separates this from general interest. | The person places an order, or intent lapses. | Offer id, wording, time |
| ORDERED | An order exists in the commerce system. A survey answer never creates one. | Payment settles or the order is cancelled. | Order id from the order system |
| PAID | Payment is settled in the payment system. | Fulfilment completes or the order is refunded. | Payment reference |
| FULFILLED | The order was delivered or collected. | A second fulfilled order exists (REPEAT CUSTOMER). | Fulfilment record |
| REPEAT CUSTOMER | A second fulfilled order, on a different day. "Loyal" is not defined here; DEC-CAI-04. | Dormancy (period to be set). | Order ids |

Declined, dormant and withdrawn are outcomes that can follow any stage. Withdrawal of consent blocks contact in every stage and does not erase history.

### Demand levels

Reports show these seven as separate columns. No total adds them together.

1. **General interest**: the person likes a product category or a service idea.
2. **Stated purchase intent**: a product, pack, quantity and window, without a price.
3. **Price-qualified intent**: stated intent after seeing a specific price.
4. **Non-binding reservation**: the person asked to be told when the offer opens; no obligation either side.
5. **Confirmed order**: an order record exists.
6. **Paid order**: payment is settled.
7. **Fulfilled order**: delivered or collected.

Levels 1 to 4 come from this system. Levels 5 to 7 come only from the order, payment and fulfilment systems, joined by attribution rows (`acq_attribution`).

### Forecast rules

A forecast stores its assumptions with a source and an approval status. A conversion rate with no source is rejected, not defaulted. Until measured conversion exists, a scenario run is labelled "uncalibrated" in every view and export. Downside, base and upside scenarios are three stored runs, each with its own assumptions. After offers are accepted and orders fulfilled, a comparison table shows forecast against actual per product and window.

## 8. Reward ledger states

The Worker's `payouts.status` has five values (queued, exported, sent, failed, cancelled). The canonical ledger uses the mandate's nine, recorded as append-only events:

| Ledger state | Worker equivalent today |
|---|---|
| Potential eligibility | Response exists, reward-enabled campaign |
| Pending validation | `pending` or `review` response |
| Approved liability | Approved response with a payout row in `queued` |
| Payment authorized | An owner authorization id recorded (none exists today) |
| Payment attempted | `exported` (CSV handed to a person) |
| Payment confirmed | `sent` |
| Payment failed | `failed` |
| Payment reconciled | No equivalent: needs a provider statement |
| Rejected or cancelled | `declined` response or `cancelled` payout |

The ledger runs in simulated mode until an owner authorization and verified provider documentation exist. Cost per valid response, per qualified prospect, per first fulfilled order, referral acquisition cost, fraud and rejection rates, liability and incremental contribution are computed from these events and from attribution, and show "not available" while a denominator is zero.

## M05 integration constraint (2026-12-30)

Owner-directed [enterprise recovery baseline](../consolidation/WFC-ENTERPRISE-REUSE-AND-INTEGRATION.md) makes enterprise recovery the standing target. Keep Cloudflare as useful acquisition/survey intake, map to a single canonical Railway household/prospect relationship through verified crosswalk and auditable versioned purpose consent; no parallel membership or commerce authority. Separate unverified preference, verified demand, commitment, settlement and actual fulfillment; no assumed purchase/stock, marketing permission or reward approval. D/E/F/G/H/K implementation and tests are in the baseline, extending this proposal. Preserve ratified policies and all deferred decisions; no live import, campaign, procurement, payout, outreach or activation.
