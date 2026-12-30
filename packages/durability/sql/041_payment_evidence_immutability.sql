-- Payment evidence immutability. Forward-only. Migration 037 froze evidence and consumption rows that belong to
-- membership subscriptions. This extends the same protection to every consumer type (including the item-credit
-- deposit and repayment consumers), and closes a second gap: a provider reference could repeat with different
-- letter case or padding.
-- It changes no item-credit, payroll (CAGD) or membership-subscription policy. The credit balance equation and
-- the freezing of credit and payroll records wait for owner ratification (docs/remediation/PR-163-RECONCILIATION.md).
-- A conflicting history makes this migration stop with an exception; operators reconcile the named rows and retry.

BEGIN;

LOCK TABLE electronic_payment_evidence, electronic_payment_evidence_consumption IN SHARE ROW EXCLUSIVE MODE;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM electronic_payment_evidence
    WHERE provider_reference IS NOT NULL AND length(btrim(provider_reference)) > 0
    GROUP BY rail, lower(btrim(provider_reference))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'normalized duplicate provider references require reconciliation before migration 041';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS electronic_payment_evidence_provider_event_normalized_uq
  ON electronic_payment_evidence(rail, lower(btrim(provider_reference)))
  WHERE provider_reference IS NOT NULL AND length(btrim(provider_reference)) > 0;

CREATE OR REPLACE FUNCTION reject_consumed_payment_evidence_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM electronic_payment_evidence_consumption WHERE evidence_id = OLD.evidence_id) THEN
    RAISE EXCEPTION 'consumed payment evidence is immutable';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS consumed_payment_evidence_update_immutable_trg ON electronic_payment_evidence;
CREATE TRIGGER consumed_payment_evidence_update_immutable_trg
BEFORE UPDATE OF evidence_id, membership_id, obligation_id, rail, state, reconciled_at, amount_minor, currency, provider_reference, created_at
ON electronic_payment_evidence FOR EACH ROW
WHEN (OLD.evidence_id IS DISTINCT FROM NEW.evidence_id
   OR OLD.membership_id IS DISTINCT FROM NEW.membership_id
   OR OLD.obligation_id IS DISTINCT FROM NEW.obligation_id
   OR OLD.rail IS DISTINCT FROM NEW.rail
   OR OLD.state IS DISTINCT FROM NEW.state
   OR OLD.reconciled_at IS DISTINCT FROM NEW.reconciled_at
   OR OLD.amount_minor IS DISTINCT FROM NEW.amount_minor
   OR OLD.currency IS DISTINCT FROM NEW.currency
   OR OLD.provider_reference IS DISTINCT FROM NEW.provider_reference
   OR OLD.created_at IS DISTINCT FROM NEW.created_at)
EXECUTE FUNCTION reject_consumed_payment_evidence_mutation();

DROP TRIGGER IF EXISTS consumed_payment_evidence_delete_immutable_trg ON electronic_payment_evidence;
CREATE TRIGGER consumed_payment_evidence_delete_immutable_trg
BEFORE DELETE ON electronic_payment_evidence FOR EACH ROW
EXECUTE FUNCTION reject_consumed_payment_evidence_mutation();

CREATE OR REPLACE FUNCTION reject_payment_evidence_claim_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'payment evidence consumption is immutable';
END $$;

DROP TRIGGER IF EXISTS payment_evidence_consumption_immutable_trg ON electronic_payment_evidence_consumption;
CREATE TRIGGER payment_evidence_consumption_immutable_trg
BEFORE UPDATE OR DELETE ON electronic_payment_evidence_consumption FOR EACH ROW
EXECUTE FUNCTION reject_payment_evidence_claim_mutation();

-- All claim paths, including a direct ledger INSERT, serialize with evidence updates.
CREATE OR REPLACE FUNCTION lock_payment_evidence_for_claim() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM 1 FROM electronic_payment_evidence WHERE evidence_id = NEW.evidence_id FOR UPDATE;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS payment_evidence_claim_lock_trg ON electronic_payment_evidence_consumption;
CREATE TRIGGER payment_evidence_claim_lock_trg
BEFORE INSERT ON electronic_payment_evidence_consumption FOR EACH ROW
EXECUTE FUNCTION lock_payment_evidence_for_claim();

COMMIT;
