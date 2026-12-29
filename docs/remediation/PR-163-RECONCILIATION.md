# PR #163 reconciliation and replacement

PR #163 (`fix/payment-evidence-hardening-037`, draft since 2026-09-27) is not merged. It was written against a `main` that has since gained migrations 037 to 040 and the containment work of #164. Its own description says it must not be merged as is. This document sorts its changes, states the accounting requirements it left open, and names the replacement.

Evidence: the files of #163 at `d0cf475` compared with `main` at `f18d565`. Status words follow `docs/acquisition/README.md`.

## Disposition of each change

| #163 change | State on `main` | Disposition |
|---|---|---|
| Remove the push-to-main workflow that rewrote the production authorization SHA | Removed by #164; no `sha-gate-sync` workflow exists | Superseded |
| Production-mutation workflow allowlist check | `scripts/check-production-authorization-workflows.mjs` and `production-authorization:check` in CI | Superseded |
| SHA-256 manifest of all migrations, checked in CI | `MANIFEST.sha256`, `scripts/verify-migration-manifest.mjs`, `migrations:verify` in CI | Superseded |
| Exact lineage and immutability for PAID subscription invoices; fail closed on several overdue invoices when restoring renewal standing | Migration 037 (`paid_subscription_*_trg`, `reject_paid_subscription_reversal`, `other_due` check) | Superseded |
| Migration number 037 | Taken by a different migration; `main` is at 040 | Cannot be reused |
| Provider-reference uniqueness after trim and case folding | Migration 032 indexes `(rail, provider_reference)` only | **Replaced here**: migration 041 |
| Evidence consumed by any consumer (including item-credit deposit and repayment) cannot be edited or deleted; consumption rows cannot be edited or deleted | Migration 037 covers subscription consumers only | **Replaced here**: migration 041, with behavioural tests |
| Freeze of claimed credit receivable bindings and of credit repayment allocations | Not present | Deferred: needs the ratified credit equation (below) |
| Freeze of claimed CAGD payroll enrollments | Not present; 037 states it leaves CAGD policy unchanged | Deferred: policy decision |
| Tighter lineage checks inside `claim_credit_payment_evidence` | Migration 032 version | Deferred with the credit equation |
| 247 added lines in `scripts/test-postgres-durability.sh` | Script has since changed | Not carried over; replaced by `tests/node/payment-evidence-immutability.test.mjs`, which runs on a migrated database |
| `tests/node/consumed-payment-evidence-hardening.test.mjs` | Tests the SQL text with patterns | Not carried over: a pattern match on SQL proves nothing about behaviour |

## Replacement (this PR)

Migration `041_payment_evidence_immutability.sql` and `tests/node/payment-evidence-immutability.test.mjs`. It stops with an exception if normalized duplicate provider references already exist, and it changes no credit, CAGD or subscription policy. The tests were run twice: they pass with the migration and fail without it for the three behaviours above (the fourth, the preflight, is checked as a query).

Not claimed: credit-economic certification, a fresh rehearsal on production-shaped data, or a hosted run. Production history was not read.

## Financial accounting requirements still open

Observed in the code on `main`:

- A receivable is created with `principal_minor = outstanding_minor = purchase price minus the required deposit`. The deposit is paid first and recorded as consumed evidence (`ITEM_CREDIT_DEPOSIT`).
- A repayment inserts an allocation row and sets `outstanding_minor = GREATEST(0, outstanding_minor - amount)`; the state becomes `PAID` when the result is zero or less.
- Interest is fixed at zero and the receivable is not transferable (`CHECK` constraints).

**Correction and tested behavior.** The repayment endpoint refuses a repayment larger than the outstanding amount (`amount_minor <= outstanding_minor` in its statement), so the `GREATEST(0, ...)` clamp is not reachable through it. The open gap is in the database: it has no balance rule of its own, so allocations can exceed principal if the endpoint's guard is bypassed, and obligation lineage of repayment evidence is not compared. Details, tests and the proposed rule: `docs/remediation/CREDIT-REPAYMENT-ALLOCATION.md` (separate PR).

**Proposed, not ratified.** These are candidates for the owner to confirm or change:

1. Balance rule: `outstanding_minor = principal_minor - sum(allocation.amount_minor)` for every receivable, checked by a deferred constraint or a verification query run in CI.
2. Overpayment rule: reject a repayment that exceeds the outstanding amount (the simplest choice), or define where the excess goes.
3. State rule: `PAID` if and only if the balance is zero.
4. Reversal rule: a reversed repayment is a new compensating row, never an edit or delete of an allocation.
5. Acceleration (`ACCELERATED` on separation) changes state only and never changes the balance.

Until the owner ratifies a rule set, no credit-balance trigger, allocation freeze or backfill should be written, and member credit stays withheld.

## What this does not authorize

Merging this PR applies nothing to any database. Running migration 041 on a live database, a hosted test and any change to credit or payroll behaviour each need their own approval.
