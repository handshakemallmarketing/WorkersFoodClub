-- Read-only preflight for migration 041 (payment evidence immutability).
-- Run against a COPY or a read replica first:  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f scripts/preflight/041-payment-evidence-immutability.sql
-- It writes nothing (READ ONLY transaction) and prints evidence ids and counts only, no names, contacts or amounts of people.
-- Migration 041 stops with an exception when section 1 returns rows. Reconcile those rows by hand; this script never edits them.
BEGIN READ ONLY;

\echo '== 1. BLOCKING: provider references that collide after trim and case folding (same rail)'
SELECT rail, lower(btrim(provider_reference)) AS normalized_reference, count(*) AS rows, array_agg(evidence_id ORDER BY evidence_id) AS evidence_ids
FROM electronic_payment_evidence
WHERE provider_reference IS NOT NULL AND length(btrim(provider_reference)) > 0
GROUP BY rail, lower(btrim(provider_reference))
HAVING count(*) > 1
ORDER BY rail, normalized_reference;

\echo '== 2. Informational: evidence that migration 041 will freeze (already consumed), by consumer type'
SELECT consumer_type, count(*) AS consumed_rows FROM electronic_payment_evidence_consumption GROUP BY consumer_type ORDER BY consumer_type;

\echo '== 3. Informational: consumption rows whose evidence record is missing (should be 0)'
SELECT count(*) AS orphan_consumptions FROM electronic_payment_evidence_consumption c
WHERE NOT EXISTS (SELECT 1 FROM electronic_payment_evidence e WHERE e.evidence_id = c.evidence_id);

\echo '== 4. Informational: evidence with a blank provider reference (not covered by the uniqueness rule)'
SELECT rail, count(*) AS blank_reference_rows FROM electronic_payment_evidence
WHERE provider_reference IS NULL OR length(btrim(provider_reference)) = 0 GROUP BY rail ORDER BY rail;

\echo '== 5. Code paths that update or delete payment evidence after consumption will start to fail; none are expected in the repository:'
\echo '   grep -rnE "UPDATE electronic_payment_evidence|DELETE FROM electronic_payment_evidence" api lib server packages scripts'
ROLLBACK;
