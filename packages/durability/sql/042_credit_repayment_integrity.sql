-- Credit repayment integrity, enforced by the database so no caller can bypass it (portal, backoffice, scheduler, SQL).
-- PROPOSED RULE, awaiting owner ratification (docs/remediation/CREDIT-REPAYMENT-ALLOCATION.md). Do not apply to a live
-- database before ratification and the read-only preflight (scripts/preflight/042-credit-repayment-integrity.sql).
-- Forward-only. Invariants:
--   1. an allocation never exceeds the outstanding amount of its receivable (serialized by a row lock);
--   2. repayment evidence belongs to the same member and to this receivable, is reconciled, and equals the allocation amount;
--   3. outstanding_minor = principal_minor - sum(allocations), maintained by the database; PAID if and only if it is zero;
--   4. allocations are history: never edited or deleted, a correction is a new entry;
--   5. received money that is not applied stays visible in credit_repayment_unapplied_evidence.
-- A history that already breaks invariant 1 or 3 makes this migration stop; reconcile those rows by hand and retry.

BEGIN;

LOCK TABLE item_credit_receivable, item_credit_repayment_allocation, electronic_payment_evidence IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM item_credit_receivable r
    WHERE r.principal_minor < (SELECT COALESCE(sum(a.amount_minor),0) FROM item_credit_repayment_allocation a WHERE a.receivable_id = r.receivable_id)
  ) THEN RAISE EXCEPTION 'receivables with allocations above principal require reconciliation before migration 042'; END IF;
  IF EXISTS (
    SELECT 1 FROM item_credit_receivable r
    WHERE r.outstanding_minor <> r.principal_minor - (SELECT COALESCE(sum(a.amount_minor),0) FROM item_credit_repayment_allocation a WHERE a.receivable_id = r.receivable_id)
  ) THEN RAISE EXCEPTION 'receivables whose balance differs from principal minus allocations require reconciliation before migration 042'; END IF;
  IF EXISTS (
    SELECT 1 FROM item_credit_receivable r
    WHERE (r.state = 'PAID') <> (r.outstanding_minor = 0)
      AND NOT (r.outstanding_minor = 0 AND r.state = 'CLOSED')
  ) THEN RAISE EXCEPTION 'receivables with invalid paid state require reconciliation before migration 042'; END IF;
END $$;

CREATE OR REPLACE FUNCTION guard_credit_repayment_allocation() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE rec item_credit_receivable%ROWTYPE; ev electronic_payment_evidence%ROWTYPE; already bigint;
BEGIN
  SELECT * INTO rec FROM item_credit_receivable WHERE receivable_id = NEW.receivable_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'credit repayment receivable not found'; END IF;
  SELECT * INTO ev FROM electronic_payment_evidence WHERE evidence_id = NEW.evidence_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'credit repayment evidence not found'; END IF;
  IF ev.membership_id IS DISTINCT FROM rec.membership_id THEN RAISE EXCEPTION 'credit repayment evidence belongs to another member'; END IF;
  IF ev.obligation_id IS DISTINCT FROM rec.receivable_id THEN RAISE EXCEPTION 'credit repayment evidence belongs to another obligation'; END IF;
  IF ev.state <> 'RECONCILED' OR ev.reconciled_at IS NULL OR ev.reconciled_at > now() THEN RAISE EXCEPTION 'credit repayment evidence is not reconciled'; END IF;
  IF ev.amount_minor <> NEW.amount_minor THEN RAISE EXCEPTION 'credit repayment amount must equal the evidence amount'; END IF;
  SELECT COALESCE(sum(amount_minor), 0) INTO already FROM item_credit_repayment_allocation WHERE receivable_id = NEW.receivable_id;
  IF already + NEW.amount_minor > rec.principal_minor THEN RAISE EXCEPTION 'credit repayment exceeds the outstanding amount'; END IF;
  RETURN NEW;
END $$;

-- The name sorts before item_credit_repayment_evidence_claim_trg, so the guard runs before the evidence is claimed.
DROP TRIGGER IF EXISTS item_credit_repayment_a_guard_trg ON item_credit_repayment_allocation;
CREATE TRIGGER item_credit_repayment_a_guard_trg
BEFORE INSERT ON item_credit_repayment_allocation FOR EACH ROW
EXECUTE FUNCTION guard_credit_repayment_allocation();

CREATE OR REPLACE FUNCTION apply_credit_repayment_to_balance() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE item_credit_receivable
     SET outstanding_minor = outstanding_minor - NEW.amount_minor,
         state = CASE WHEN outstanding_minor - NEW.amount_minor = 0 THEN 'PAID' ELSE state END
   WHERE receivable_id = NEW.receivable_id;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS item_credit_repayment_balance_trg ON item_credit_repayment_allocation;
CREATE TRIGGER item_credit_repayment_balance_trg
AFTER INSERT ON item_credit_repayment_allocation FOR EACH ROW
EXECUTE FUNCTION apply_credit_repayment_to_balance();

CREATE OR REPLACE FUNCTION reject_credit_repayment_allocation_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'credit repayment allocation is immutable; record a correction as a new entry';
END $$;

DROP TRIGGER IF EXISTS credit_repayment_allocation_immutable_trg ON item_credit_repayment_allocation;
CREATE TRIGGER credit_repayment_allocation_immutable_trg
BEFORE UPDATE OR DELETE ON item_credit_repayment_allocation FOR EACH ROW
EXECUTE FUNCTION reject_credit_repayment_allocation_mutation();

-- Checked at commit, so the balance can be changed only together with the allocations that explain it.
CREATE OR REPLACE FUNCTION verify_credit_balance() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE rec item_credit_receivable%ROWTYPE; allocated bigint; rid text;
BEGIN
  rid := COALESCE(NEW.receivable_id, OLD.receivable_id);
  SELECT * INTO rec FROM item_credit_receivable WHERE receivable_id = rid;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT COALESCE(sum(amount_minor), 0) INTO allocated FROM item_credit_repayment_allocation WHERE receivable_id = rid;
  IF rec.outstanding_minor <> rec.principal_minor - allocated THEN
    RAISE EXCEPTION 'credit balance must equal principal minus allocations';
  END IF;
  IF (rec.state = 'PAID') <> (rec.outstanding_minor = 0) AND NOT (rec.outstanding_minor = 0 AND rec.state = 'CLOSED') THEN
    RAISE EXCEPTION 'credit state PAID must match a zero balance';
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS credit_balance_verify_alloc_trg ON item_credit_repayment_allocation;
CREATE CONSTRAINT TRIGGER credit_balance_verify_alloc_trg
AFTER INSERT ON item_credit_repayment_allocation DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION verify_credit_balance();

DROP TRIGGER IF EXISTS credit_balance_verify_receivable_trg ON item_credit_receivable;
CREATE CONSTRAINT TRIGGER credit_balance_verify_receivable_trg
AFTER INSERT OR UPDATE ON item_credit_receivable DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION verify_credit_balance();

CREATE OR REPLACE VIEW credit_repayment_unapplied_evidence AS
SELECT e.evidence_id, e.membership_id, e.obligation_id, e.amount_minor, e.currency, e.reconciled_at
FROM electronic_payment_evidence e
WHERE e.state = 'RECONCILED'
  AND EXISTS (SELECT 1 FROM item_credit_receivable r WHERE r.receivable_id = e.obligation_id)
  AND NOT EXISTS (SELECT 1 FROM electronic_payment_evidence_consumption c WHERE c.evidence_id = e.evidence_id);

-- The only sanctioned way to create repayment evidence for a receivable (preview-only caller: api/item-credit-repayment-sandbox.js).
-- The obligation is derived from the receivable the member owns; a caller cannot name an obligation. Receipt is recorded
-- here and allocation stays a separate step: an amount above the balance is a receipt that allocation will refuse, and it
-- then shows up in credit_repayment_unapplied_evidence. No verified-provider pathway exists yet (see the remediation document).
CREATE OR REPLACE FUNCTION record_credit_repayment_evidence(
  requested_membership_id text, requested_receivable_id text, requested_rail text,
  requested_amount bigint, requested_request_id text
) RETURNS TABLE(evidence_id text, created boolean)
LANGUAGE plpgsql AS $$
DECLARE rec item_credit_receivable%ROWTYPE; eid text; inserted integer; found_row electronic_payment_evidence%ROWTYPE;
BEGIN
  IF requested_membership_id IS NULL OR requested_receivable_id IS NULL OR requested_request_id IS NULL
     OR length(btrim(requested_request_id)) = 0 OR requested_amount IS NULL OR requested_amount <= 0
     OR requested_rail IS NULL OR requested_rail NOT IN ('MOBILE_MONEY','BANK_TRANSFER','CAGD_PAYROLL') THEN RETURN; END IF;
  SELECT * INTO rec FROM item_credit_receivable
    WHERE receivable_id = requested_receivable_id AND membership_id = requested_membership_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  eid := 'evidence:credit-repayment:' || md5(requested_membership_id || '|' || requested_request_id);
  INSERT INTO electronic_payment_evidence(evidence_id, membership_id, obligation_id, rail, state, amount_minor, currency, provider_reference, reconciled_at)
  VALUES (eid, rec.membership_id, rec.receivable_id, requested_rail, 'RECONCILED', requested_amount, 'GHS', 'sandbox-credit-repayment:' || md5(requested_membership_id || '|' || requested_request_id), now())
  ON CONFLICT ON CONSTRAINT electronic_payment_evidence_pkey DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  IF inserted = 0 THEN
    SELECT * INTO found_row FROM electronic_payment_evidence e WHERE e.evidence_id = eid;
    IF found_row.membership_id <> rec.membership_id OR found_row.obligation_id IS DISTINCT FROM rec.receivable_id
       OR found_row.amount_minor <> requested_amount OR found_row.rail <> requested_rail THEN
      RAISE EXCEPTION 'request id was already used with different content';
    END IF;
  END IF;
  RETURN QUERY SELECT eid, inserted = 1;
END $$;

COMMIT;
