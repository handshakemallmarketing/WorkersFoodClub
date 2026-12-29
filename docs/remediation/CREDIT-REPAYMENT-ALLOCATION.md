# Credit repayment allocation: tested behavior and proposed rule (G04)

Status: **Proposed; implementation prepared, not ratified.** Migration 042 (draft PR) implements the rule below. It is not to be merged or applied until the owner ratifies it. Item credit stays withheld and the repayment endpoint stays blocked in production (`ITEM_CREDIT_REPAYMENT_NOT_LIVE_AUTHORIZED`).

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

## Proposed rule (for the owner to ratify or change)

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
