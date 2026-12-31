# Credit repayment allocation: tested behavior and proposed rule (G04)

Status: **Owner-ratified repayment rules; implementation prepared, not certified.** Migration 042 (draft PR) implements the bounded rule below. #189 dependency, independent exact-head review and CI remain required before merge; no application to live data authorized. Item credit stays withheld and the repayment endpoint stays blocked in production (`ITEM_CREDIT_REPAYMENT_NOT_LIVE_AUTHORIZED`).

## Correction to an earlier statement

An earlier note (`PR-163-RECONCILIATION.md` as first written in PR #189) said the repayment endpoint accepts a repayment above the balance and clamps it to zero through `GREATEST(0, …)`. That is wrong for the endpoint. Its statement requires `evidence.amount_minor <= outstanding_minor`, so an oversized repayment is refused and nothing is written. The `GREATEST` is unreachable through the endpoint. The tests below show this on PostgreSQL.

## Observed behavior (`tests/node/credit-repayment-allocation.test.mjs`, 7 of 7 pass)

The tests run the statement read from `api/item-credit-repayment.js` against a fully migrated database with synthetic rows.

| Case | Result |
|---|---|
| Repayment larger than the balance | Refused; balance, state and allocations unchanged |
| Partial, then exact repayment | Balance falls; state becomes `PAID` at zero |
| Same evidence presented twice | Stopped and rolled back, but as a database error (unique key on the consumption row), so the handler answers 503, not its intended 409 |
| Another member's evidence | Refused |
| Two concurrent repayments that together exceed the balance | Exactly one applies (row lock) |

## Gaps the database itself does not close

1. **No balance invariant in the database.** A direct insert into `item_credit_repayment_allocation` above the balance succeeds, leaving allocations above principal while `outstanding_minor` is unchanged. Only the endpoint's guard prevents this today.
2. **Obligation lineage is not compared.** The endpoint accepts evidence whose `obligation_id` names a different obligation, and the claim trigger then records the receivable as the obligation, which hides the original one.
3. **Wrong error class on replay** (above): safe, but a client gets 503 and may retry.
4. **Overpayment has no recorded home.** The endpoint refuses the whole payment, so money a member already sent to the provider would have no ledger entry for the excess. Whether that can happen depends on how evidence is created; that path was not tested here.

## Ratified repayment rule (owner approval, 2026-12-30)

1. Allocated repayments never exceed the eligible outstanding balance.
2. Excess received funds are refused before collection, or recorded separately as unapplied funds or a refundable liability. A received amount never disappears from the record.
3. `outstanding_minor = principal_minor − sum(allocations)` for every receivable, enforced in the database, and `PAID` if and only if that is zero.
4. A reversal is a new compensating row; allocations are never edited or deleted.
5. Acceleration changes state only, never the balance.
6. Payment receipt (evidence) and allocation against an obligation are separate records.

## Smallest remediation after ratification

A forward-only migration: a balance-invariant trigger on the allocation table, an obligation-lineage check in `claim_credit_payment_evidence`, and replay handled before the claim trigger so it returns 409. The unapplied-funds record depends on decision 2 and is not designed here.

## Implementation prepared (migration 042, draft)

Database-enforced: allocation never above principal (row-locked, so concurrent writers serialize); evidence must be the same member's, bound to this receivable, reconciled, and equal to the allocation amount; `outstanding_minor` is maintained by the database and checked at commit; `PAID` only at zero; allocations immutable; `credit_repayment_unapplied_evidence` lists received money not yet applied. The handler statement now requires the evidence to name the receivable and skips already-consumed evidence, so a replay returns 409. Tests: `tests/node/credit-allocation-integrity.test.mjs` (15 on PostgreSQL; with the migration removed, 10 of 13 original cases fail). Read-only preflight: `scripts/preflight/042-credit-repayment-integrity.sql`.

Open: the refund and reversal flow and the legal treatment of unapplied funds (decision 2) are not designed; the view only keeps the money visible. Evidence for repayments must be created with `obligation_id` set to the receivable id; the code that creates such evidence was not found in the repository, so that dependency needs the owner's confirmation before live use.

## Repayment evidence lifecycle (traced on `main` at `fcc8d88`)

| Step | What exists | Status |
|---|---|---|
| Payment initiation for a credit repayment | none | Missing |
| Provider callback or webhook that writes PostgreSQL evidence | none; `packages/pilot-payments` (intent, webhook verifier, evidence record) keeps its records in memory, and `api/paystack-rehearsal.js` is preview-only and writes no evidence row | Missing |
| Evidence creation in `electronic_payment_evidence` | one path only: `api/membership-subscription-pay-sandbox.js`, for subscription invoices, preview-only | Exists for subscriptions only |
| Credit deposit evidence | `api/item-credit-receivables.js` reads evidence by id; nothing creates it | Missing |
| Reconciliation to `RECONCILED` | set at insert by the sandbox; no reconciliation job | Simulated |
| Obligation binding | not set by any credit path | Missing, now supplied for repayments (below) |
| Allocation | `api/item-credit-repayment.js`, blocked in production | Exists, hardened by migration 042 |
| Duplicate protection | consumption primary key plus handler guard | Exists; replay now returns 409 |

**Added in migration 042:** `record_credit_repayment_evidence(...)` derives the obligation from a receivable the member owns, so the caller cannot name an obligation, and is idempotent per request id (a reused id with different content is refused). `api/item-credit-repayment-sandbox.js` is its only caller, preview-only, and allocates nothing. Receipt and allocation stay separate steps: a receipt above the balance is recorded, refused for allocation, and listed in `credit_repayment_unapplied_evidence`. The lifecycle tests cover receipt, allocation, payoff, unapplied receipts, cross-member refusal, request-id reuse and the production block.

**Still missing for real money:** a verified provider callback that creates reconciled evidence bound to the receivable (and a deposit-evidence equivalent). This cannot be built without provider decisions (rails, reference format, webhook ownership) and stays out of scope. The database requirement is not weakened to accommodate that gap; until that pathway exists, repayments cannot proceed in any environment but preview, and the endpoint is production-blocked anyway.

## Refunds, reversals and unapplied funds (not built; needs decisions)
Because allocations are now immutable, a refund or reversal must be a new compensating entry. Open decisions for the owner: whether an unapplied receipt is refunded or held for the member (it is never treated as available credit automatically); who authorizes a refund; the ledger shape (a separate reversal table that references the allocation and the evidence); and the effect on balance and state (a reversal that reopens a PAID receivable). Design and tests follow once those rules are fixed.


## Independent review correction
The deferred constraint now checks new receivables and every receivable update (including principal-only changes); the migration/preflight reject inconsistent existing balances even without allocations and invalid PAID state. CLOSED at zero remains the explicit existing terminal-state exception. The preview evidence endpoint requires an actual Bearer token and validates its current session in the same statement as receipt creation, locking the session row against concurrent revocation. These were correctness fixes to the pre-ratification draft, not authorization for live use. See the subsequent owner ratification above/below. PostgreSQL regression evidence is pending exact-head CI.

## Owner ratification — 2026-12-30 (BLV2-DEC-051)

System Owner instruction: "#194 policy approved", approving the six rules below as presented at PR #194 head `ec9c51e25a6e30b7b75bc98c9aecc51f614377bb`. The policy gap is CLOSED-BY-POLICY for repayment integrity, not authority to originate credit, collect or move money, activate CAGD/payroll, apply migrations to a hosted/live database, deploy, or certify release. PR-19 and PR-20 initial live-operation WITHHELD boundaries remain binding.

The approval ratifies: allocation never exceeds the eligible outstanding amount; excess is refused before collection or separately accounted for as unapplied funds/refundable liability; the database enforces principal minus allocations and PAID at zero (the existing CLOSED-at-zero terminal exception in the candidate is preserved); corrections/reversals must be new compensating entries, never edits/deletions of allocations; acceleration changes state only, not balance; and receipt/evidence remains distinct from allocation.

The approval does **not** choose a specific disposition for unapplied receipts (hold versus refund), authorize an actor to refund, establish compensating-entry schema/effect/reopen design, or approve a live provider/deposit/callback/reconciliation pathway or the separate claimed deposit/receivable and CAGD enrollment freezes. Those remain gated, with existing legitimate liabilities preserved. Migration 042 implements only the bounded prospective/preview allocation integrity and receipt visibility scope. Its historical SQL comment refers to the prior unratified state; bytes/checksum unchanged in this documentation update. Validate exact-head real PostgreSQL tests, current stack with #189, independent review, and WFC-BPC-001 before merge; live authority requires separate explicit approval.


### 31 December compatibility review

The original handler returned the complete receivable via `r.*`. Preserve every existing response field and PostgreSQL column type while projecting the post-allocation balance and state from the locked pre-insert row, avoiding a stale post-trigger read. Real PostgreSQL tests compare the full statement output against the durable receivable after partial and final repayment; exact-head CI required. No change to migration bytes, live authority or ratified policy.


## I1 / #232 — post-merge financial evidence and deferred-effect reconciliation, 2026-12-31

**Status: source/test evidence only, NOT CERTIFIED.** Inspected exact main `7fcfbd5d1292b2e0c013af0cf94fa1d0c9bb358e` after #235. #189 replaced obsolete #163 with migration 041; #194 delivered 042 after BLV2-DEC-051 ratification. Those bytes and previous evidence remain intact; do not reimplement 037/041/042 or apply migrations under I1. PR-19, PR-20, PR-24, BLV2-DEC-024/051 and J26/J27/J29 continue to govern. All accountable named system/data owners remain UNKNOWN unless the owner supplies evidence; role descriptions below describe source authority, not an assignment. Actual hosted configuration, real liability balances and activation are unverified and not queried.

| Capability / policy | Canonical source, actor and permitted effect | Evidence inspected (not a fresh DB execution) | Outstanding / disposition |
|---|---|---|---|
| Evidence integrity, #189/#163, PR-19/20, J27 | `041_payment_evidence_immutability.sql`; normalized rail/reference uniqueness, consumed evidence and claim append-only; canonical PostgreSQL. Unconsumed evidence correction remains allowed. | `payment-evidence-immutability.test.mjs`: normalized duplicates, consumed fields/deletion, claim immutability, dirty history, preflight and concurrent claim lock. | Actual history/preflight and role ownership unverified; preserve genuine obligations, no backfill. |
| Credit eligibility/origination, PR-19, J26 | `api/item-credit-eligibility.js` and `api/item-credit-receivables.js` member credit scope; active membership/standing and enrollment, item exposure/deposit, evidence consumption, zero interest and nontransferable; read own receivables; source POST production-blocked. | `j26-j30-policy-contracts.test.mjs` source contracts, 023 schema and 041 consumption; no live provider deposit producer certified. | Dispatcher currently registers only GET for receivables; POST blocked even in preview. Verify scope/native member parity and actual deposit/receivable binding freeze before any future activation. |
| Repayment evidence/allocations, PR-19 and DEC-051 | `api/item-credit-repayment-sandbox.js` preview-only active member session with lock; `record_credit_repayment_evidence` 042 derives owned receivable; receipt only. `api/item-credit-repayment.js` requires member credit authority, refuses production, locks receivable and allocates only reconciled, unclaimed, exact evidence. 042 guards and deferred equation; CLOSED-at-zero exception. | `credit-allocation-integrity.test.mjs`: direct/handler excess, wrong obligation/member, replay, concurrency, immutable allocation, balance/paid state, receipt→allocation, excess receipt visibility, raw bearer denial and dirty history preflight. New I1 test invokes receipt outside preview and unauthenticated in preview with trap SQL (no calls). | Actual provider deposit/callback route, scope and historical claims not certified. No collection or activation. |
| Unapplied receipt, acceleration and reversal, DEC-051, PR-19/24 | `credit_repayment_unapplied_evidence` reports reconciled receipts not allocated; 023 separation trigger changes state only; 042 allocations immutable. | `credit-allocation-integrity.test.mjs` verifies unapplied view and immutable allocations; `j26-j30-policy-contracts.test.mjs` source-only separation. | Owner must choose hold/refund, actor and compensating-entry/reopen design. Do not create a ledger or silently erase/reclassify receipt. Test acceleration balance and existing obligations under separately bounded work. |
| CAGD/payroll, PR-20/J27 | `api/cagd-enrollment.js`, `cag_deduction_enrollment` (023), member payroll scope; GET own status, DELETE cancels mandate, handler POST creates PENDING mandate; none is payment or live deduction authority. | `j26-j30-policy-contracts.test.mjs` source checks electronic-only and mandate-not-payment. Registry test below proves POST currently denied. | Claimed enrollment freeze and separation/remittance owner/authority unresolved. Preserve legitimate obligations when enrollment ends; no actual payroll or deductions. |
| Subscription and order settlement, DEC-024, J27 | `api/membership-subscription-pay-sandbox.js` preview synthetic evidence and atomic settlement with own member session; `api/membership-subscription-settle.js` separate access, settlement authority token and member session; `api/pay-sandbox.js` preview commitment simulation. | `membership-subscription-pay-sandbox.test.mjs`, `membership-subscription-settle.test.mjs`, `pay-sandbox.test.mjs`, `payment-evidence-immutability.test.mjs`. I1 invokes subscription simulator outside preview and without credential with trap SQL. | Provider reconciliation and real money remain withheld; #208 multi-member commitment integration not certified; do not infer extra ordered quantity from settlement. |
| Refund/compensation, PR-24, DEC-024/051 | `api/authorize-refund.js`, `api/complete-refund.js` finance-capable operators with distinct refund actions; preview refund remedy, linked original exception and settlement evidence; production blocked. | `business-logic-v2-a4-refund-settlement-lineage.test.mjs` same obligation, prior allocation cap, lock, replay/rebound, production refusal; `sw1-rc3-refund-durable-semantics.test.mjs` durable replay race and production restriction. | Request/approve/execute authority thresholds, real provider refunds, credit reversal distinct from sandbox refund, remain undecided. No refunds or mutation. |
| Campaign/promotion/referral/raffle, J29 | `api/promotions.js`, `api/promotion-compliance.js`; `operator:promotions.manage` and promotion-capable roles, 023 campaign/qualification/entitlement/raffle durable tables and 026 compliance evidence; POST campaign creates DRAFT, transition requires valid evidence for raffle approval/schedule/activation, evidence revocation pauses active raffle. | `j26-j30-policy-contracts.test.mjs` source checks economics, uniqueness, entitlement and revoked compliance; registry denies promotion PATCH and compliance POST in both environments today. | No certified end-to-end activation, qualification/redemption or issuance/payout. Actual authority/consumers/legal review unknown. Do not add POST/PATCH indiscriminately or conflate with survey reward. |
| Survey participation/reward/referral, #204, distinct from J29 campaign | `workers/survey/src/worker.js`: D1 intake/admin authentication, approval/queued liabilities, caps/flags, CSV export; historical c2 preserved, c3 notices; no canonical member credit inferred. | `cai-survey-worker-characterization.test.mjs`: no payout on ordinary response, approval/queue, exact cap, sequential replays, no provider call, employee-only bulk, separate optional consent. Historical/merged tests not deployed proof. | #204 historical reward/consent and D1 continuity unresolved. No payout, incentive budget change, export, or live campaign authorized. |
| Provider callback/live rails, DEC-006/011/024/051 | `api/paystack-rehearsal.js` preview with test-key requirement and raw-body signature check; no canonical repayment evidence write in handler. Its comment assumes historic Vercel Preview authentication, not verified Railway boundary. | Prior `sw1-rc2-paystack-rehearsal.test.mjs` and provider boundary tests; no provider call or external test made here. | #203 authority/consumer gap and #202 legacy containment; current preview protection and callback ownership must be independently verified. No provider rehearsal or credentials changes. |

### Reproduced current dispatch discrepancy, handoff to #231 / I2 and #203

`config/api-capabilities.json` and the real `lib/api-capability-registry.js` were inspected at exact base. Each of the following handler source accepts the method via an array-based method guard/fallthrough, while explicit registry dispatch denies it. Actual isolated registry resolution returned 405 in preview, and the new characterizing test verified 405 also in production:

- `POST /api/item-credit-receivables` (registry GET only)
- `POST /api/cagd-enrollment` (registry DELETE/GET)
- `PATCH /api/promotions` (registry GET/POST)
- `POST /api/promotion-compliance` (registry GET/PATCH)

The current registry completeness test extracts direct `req.method ===/!==` branches, so an allowed-array method with an implicit fallthrough can be missed. That is a demonstrated parity gap, not proof that the denied methods should be enabled: I2 must first reconcile exact business requirements, actor and environment activation, protected read/negative paths, existing obligations and explicit policy (especially PR-19/20 and J29). Preserve the current denial until that reconciliation and negative behavior tests; do not simply add methods. Also review `lib/application-auth.js` native member scope list: credit/payroll scopes are not in the listed native member scopes. Existing alternate auth may apply; source inspection alone does not establish either effective authorization or a bypass. No endpoint or registry change in I1.

### Focused I1 evidence and remaining acceptance

Added `tests/node/deferred-financial-boundaries.test.mjs`. Reconstructed exact-source files locally from GitHub (Node 24.24.0); 3/3 tests passed: real sandbox handlers reject production/unknown environment before trap SQL; missing credentials likewise cause zero SQL calls; real registry characterizes 4 mismatches and the preview-only receipt denial in production. No network, database, provider or live financial effects. Existing PostgreSQL 041/042 tests were inspected, not rerun locally in this slice; prior baseline full conformance 52966246478 was green, exact candidate Node 22 CI and independent review required. The four denied routes are tracked as a reproduced gap, not proof of complete route/behavior coverage (or a reason to weaken default-deny). Remaining #203/204 authority, evidence, consumer and consent gaps and the 805 unresolved system/data owners remain. Parent #209 stays open; I2 only investigates reproduced gaps under the applicable policy, never invents a financial feature or reimplements 041/042. No live activation or hosted/commercial certification.

