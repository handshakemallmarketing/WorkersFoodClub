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
