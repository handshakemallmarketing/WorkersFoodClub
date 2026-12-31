-- Read-only preflight for migration 042 (credit repayment integrity). Run on a COPY first:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/preflight/042-credit-repayment-integrity.sql
-- Writes nothing (READ ONLY transaction); prints ids and counts only. Sections 1, 2 and 5 make migration 042 stop.
BEGIN READ ONLY;

\echo '== 1. BLOCKING: receivables whose allocations exceed principal'
SELECT r.receivable_id, r.principal_minor, COALESCE(sum(a.amount_minor),0) AS allocated
FROM item_credit_receivable r JOIN item_credit_repayment_allocation a ON a.receivable_id = r.receivable_id
GROUP BY r.receivable_id, r.principal_minor HAVING sum(a.amount_minor) > r.principal_minor;

\echo '== 2. BLOCKING: receivables whose balance differs from principal minus allocations (including those with no allocations)'
SELECT r.receivable_id, r.principal_minor, r.outstanding_minor, COALESCE(sum(a.amount_minor),0) AS allocated
FROM item_credit_receivable r LEFT JOIN item_credit_repayment_allocation a ON a.receivable_id = r.receivable_id
GROUP BY r.receivable_id, r.principal_minor, r.outstanding_minor
HAVING r.outstanding_minor <> r.principal_minor - COALESCE(sum(a.amount_minor),0);

\echo '== 3. Informational: existing allocations whose evidence names another obligation or member (will not be rewritten; new allocations are held to the rule)'
SELECT a.allocation_id, a.receivable_id, e.obligation_id AS evidence_obligation, (e.membership_id <> r.membership_id) AS other_member, (e.amount_minor <> a.amount_minor) AS amount_differs
FROM item_credit_repayment_allocation a
JOIN item_credit_receivable r ON r.receivable_id = a.receivable_id
JOIN electronic_payment_evidence e ON e.evidence_id = a.evidence_id
WHERE e.obligation_id IS DISTINCT FROM a.receivable_id OR e.membership_id <> r.membership_id OR e.amount_minor <> a.amount_minor;

\echo '== 4. Informational: allocations without a consumption row, and consumption rows for repayments without an allocation'
SELECT 'allocation_without_consumption' AS kind, count(*) FROM item_credit_repayment_allocation a
WHERE NOT EXISTS (SELECT 1 FROM electronic_payment_evidence_consumption c WHERE c.evidence_id = a.evidence_id)
UNION ALL
SELECT 'repayment_consumption_without_allocation', count(*) FROM electronic_payment_evidence_consumption c
WHERE c.consumer_type = 'ITEM_CREDIT_REPAYMENT' AND NOT EXISTS (SELECT 1 FROM item_credit_repayment_allocation a WHERE a.evidence_id = c.evidence_id);

\echo '== 5. BLOCKING: PAID receivables with a nonzero balance, and zero balances not PAID/CLOSED'
SELECT receivable_id, state, outstanding_minor FROM item_credit_receivable
WHERE (state = 'PAID' AND outstanding_minor <> 0) OR (outstanding_minor = 0 AND state NOT IN ('PAID','CLOSED'));

\echo '== 6. Informational: reconciled money tied to a receivable but not applied'
SELECT count(*) AS unapplied_rows, COALESCE(sum(amount_minor),0) AS unapplied_minor
FROM electronic_payment_evidence e
WHERE e.state = 'RECONCILED' AND EXISTS (SELECT 1 FROM item_credit_receivable r WHERE r.receivable_id = e.obligation_id)
  AND NOT EXISTS (SELECT 1 FROM electronic_payment_evidence_consumption c WHERE c.evidence_id = e.evidence_id);
ROLLBACK;
