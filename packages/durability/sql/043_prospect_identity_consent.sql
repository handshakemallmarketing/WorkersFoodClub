-- WFC-CONS-006 E1 (#222): durable canonical prospect identity and purpose-specific consent.
-- Forward-only, additive. Creates no participant, membership, authority grant, commitment, order or payment, and changes
-- no existing table. A prospect is a source-attributed identity of interest (NON_COMMITMENT); it becomes related to a
-- household only through an evidence-bound, reviewed, revocable link to an EXISTING participant and active membership.
-- Invariants live in triggers so that direct SQL cannot bypass the functions:
--   1. one prospect per (source system, source reference); the id is derived from that tuple, never from a name or phone;
--   2. verification needs exactly one USED guest challenge of that lead covering the verified time (survey contacts cannot
--      be verified here; that needs the E2 crosswalk);
--   3. consent events are append-only, with a per-prospect per-purpose contiguous sequence and an idempotency key;
--   4. at most one live identity link per prospect, to an ACTIVE membership owned by the named participant;
--   5. history (prospects, verifications, consent, suppression, audit) is never updated or deleted; a link is only revoked;
--   6. every insert or revocation writes an audit event carrying no contact data.
-- The decision rules (what counts as permission) stay in lib/prospect-identity-policy.js; the database stores and guards.
-- Preflight: this migration reads no existing data and needs no data repair.

BEGIN;

CREATE TABLE IF NOT EXISTS acq_prospect (
  prospect_id text PRIMARY KEY,
  source_system text NOT NULL CHECK (source_system IN ('guest_intent','survey_d1')),
  source_ref text NOT NULL CHECK (source_ref ~ '^[A-Za-z0-9:_-]{1,160}$'),
  economic_classification text NOT NULL DEFAULT 'NON_COMMITMENT' CHECK (economic_classification = 'NON_COMMITMENT'),
  created_by text NOT NULL CHECK (length(created_by) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_system, source_ref),
  CHECK (prospect_id = 'prospect:' || encode(sha256(convert_to(source_system || '|' || source_ref, 'UTF8')), 'hex'))
);

CREATE TABLE IF NOT EXISTS acq_prospect_verification (
  verification_id text PRIMARY KEY,
  prospect_id text NOT NULL UNIQUE REFERENCES acq_prospect(prospect_id),
  evidence_kind text NOT NULL CHECK (evidence_kind = 'GUEST_CHALLENGE'),
  evidence_ref text NOT NULL CHECK (evidence_ref ~ '^[A-Za-z0-9:_-]{1,160}$'),
  recorded_by text NOT NULL CHECK (length(recorded_by) BETWEEN 1 AND 200),
  recorded_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS acq_identity_link (
  link_id text PRIMARY KEY,
  prospect_id text NOT NULL REFERENCES acq_prospect(prospect_id),
  verification_id text NOT NULL REFERENCES acq_prospect_verification(verification_id),
  participant_id text NOT NULL REFERENCES application_participant(participant_id),
  membership_id text NOT NULL REFERENCES application_membership(membership_id),
  review_evidence_id text NOT NULL CHECK (review_evidence_id ~ '^[A-Za-z0-9:_-]{1,160}$'),
  confirmed_by text NOT NULL CHECK (length(confirmed_by) BETWEEN 1 AND 200),
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_by text,
  revoke_reason text CHECK (revoke_reason IS NULL OR revoke_reason IN ('CONTACT_CHANGED','HOUSEHOLD_CHANGED','ENTERED_IN_ERROR','STAFF_REVIEW')),
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL) AND (revoked_at IS NULL) = (revoke_reason IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS acq_identity_link_one_live_idx ON acq_identity_link(prospect_id) WHERE revoked_at IS NULL;

CREATE TABLE IF NOT EXISTS acq_consent_event (
  event_id text PRIMARY KEY,
  prospect_id text NOT NULL REFERENCES acq_prospect(prospect_id),
  purpose text NOT NULL CHECK (purpose IN ('followup','marketing')),
  sequence bigint NOT NULL CHECK (sequence > 0),
  granted boolean NOT NULL,
  wording_version text NOT NULL CHECK (wording_version IN ('c2','c3')),
  wording_text text NOT NULL CHECK (length(btrim(wording_text)) > 0),
  channels text[] NOT NULL CHECK (channels <@ ARRAY['whatsapp','sms','call']::text[]),
  source text NOT NULL CHECK (source IN ('survey','optout_page','backoffice_withdrawal')),
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 200),
  recorded_by text NOT NULL CHECK (length(recorded_by) BETWEEN 1 AND 200),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (prospect_id, purpose, sequence),
  UNIQUE (prospect_id, idempotency_key),
  CHECK (source = 'survey' OR granted = false),
  CHECK (NOT granted OR cardinality(channels) > 0)
);

CREATE TABLE IF NOT EXISTS acq_suppression (
  prospect_id text PRIMARY KEY REFERENCES acq_prospect(prospect_id),
  reason text NOT NULL CHECK (reason IN ('OPT_OUT','WITHDRAWAL','STAFF')),
  suppressed_by text NOT NULL CHECK (length(suppressed_by) BETWEEN 1 AND 200),
  suppressed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS acq_audit_event (
  audit_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  prospect_id text NOT NULL REFERENCES acq_prospect(prospect_id),
  action text NOT NULL CHECK (action IN ('PROSPECT_RECORDED','CONTACT_VERIFIED','CONSENT_RECORDED','LINK_CONFIRMED','LINK_REVOKED','SUPPRESSED')),
  actor_id text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS acq_audit_event_prospect_idx ON acq_audit_event(prospect_id, audit_id);

-- ---- history is never rewritten ----
CREATE OR REPLACE FUNCTION acq_reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP USING ERRCODE = 'P0001';
END $$;

DROP TRIGGER IF EXISTS acq_prospect_append_only_trg ON acq_prospect;
CREATE TRIGGER acq_prospect_append_only_trg BEFORE UPDATE OR DELETE ON acq_prospect FOR EACH ROW EXECUTE FUNCTION acq_reject_mutation();
DROP TRIGGER IF EXISTS acq_verification_append_only_trg ON acq_prospect_verification;
CREATE TRIGGER acq_verification_append_only_trg BEFORE UPDATE OR DELETE ON acq_prospect_verification FOR EACH ROW EXECUTE FUNCTION acq_reject_mutation();
DROP TRIGGER IF EXISTS acq_consent_append_only_trg ON acq_consent_event;
CREATE TRIGGER acq_consent_append_only_trg BEFORE UPDATE OR DELETE ON acq_consent_event FOR EACH ROW EXECUTE FUNCTION acq_reject_mutation();
DROP TRIGGER IF EXISTS acq_suppression_append_only_trg ON acq_suppression;
CREATE TRIGGER acq_suppression_append_only_trg BEFORE UPDATE OR DELETE ON acq_suppression FOR EACH ROW EXECUTE FUNCTION acq_reject_mutation();
DROP TRIGGER IF EXISTS acq_audit_append_only_trg ON acq_audit_event;
CREATE TRIGGER acq_audit_append_only_trg BEFORE UPDATE OR DELETE ON acq_audit_event FOR EACH ROW EXECUTE FUNCTION acq_reject_mutation();

CREATE OR REPLACE FUNCTION acq_link_guard_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'acq_identity_link is immutable append-only history: delete is not allowed, revoke instead' USING ERRCODE = 'P0001';
  END IF;
  IF OLD.revoked_at IS NOT NULL
     OR NEW.link_id IS DISTINCT FROM OLD.link_id OR NEW.prospect_id IS DISTINCT FROM OLD.prospect_id
     OR NEW.verification_id IS DISTINCT FROM OLD.verification_id OR NEW.participant_id IS DISTINCT FROM OLD.participant_id
     OR NEW.membership_id IS DISTINCT FROM OLD.membership_id OR NEW.review_evidence_id IS DISTINCT FROM OLD.review_evidence_id
     OR NEW.confirmed_by IS DISTINCT FROM OLD.confirmed_by OR NEW.confirmed_at IS DISTINCT FROM OLD.confirmed_at
     OR NEW.revoked_at IS NULL THEN
    RAISE EXCEPTION 'acq_identity_link is immutable append-only history: only a first revocation may be recorded' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS acq_link_guard_trg ON acq_identity_link;
CREATE TRIGGER acq_link_guard_trg BEFORE UPDATE OR DELETE ON acq_identity_link FOR EACH ROW EXECUTE FUNCTION acq_link_guard_mutation();

-- ---- one lock per prospect serializes every writer of that prospect ----
CREATE OR REPLACE FUNCTION acq_lock(p_prospect_id text) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('acq:' || p_prospect_id, 0));
END $$;

-- ---- guards that direct SQL cannot bypass ----
CREATE OR REPLACE FUNCTION acq_guard_prospect() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM acq_lock(NEW.prospect_id);
  IF NEW.source_system = 'guest_intent'
     AND NOT EXISTS (SELECT 1 FROM guest_intent_lead WHERE lead_id = NEW.source_ref) THEN
    RAISE EXCEPTION 'SOURCE_NOT_FOUND: no such guest lead' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS acq_prospect_guard_trg ON acq_prospect;
CREATE TRIGGER acq_prospect_guard_trg BEFORE INSERT ON acq_prospect FOR EACH ROW EXECUTE FUNCTION acq_guard_prospect();

CREATE OR REPLACE FUNCTION acq_guard_verification() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE p acq_prospect%ROWTYPE; lead_verified timestamptz; matches text[];
BEGIN
  PERFORM acq_lock(NEW.prospect_id);
  SELECT * INTO p FROM acq_prospect WHERE prospect_id = NEW.prospect_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'PROSPECT_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF p.source_system <> 'guest_intent' THEN
    RAISE EXCEPTION 'SURVEY_VERIFICATION_UNAVAILABLE: a survey contact cannot be verified until the E2 crosswalk supplies evidence' USING ERRCODE = 'P0001';
  END IF;
  SELECT verified_at INTO lead_verified FROM guest_intent_lead WHERE lead_id = p.source_ref;
  IF lead_verified IS NULL THEN RAISE EXCEPTION 'NOT_VERIFIED: the guest lead has no verified time' USING ERRCODE = 'P0001'; END IF;
  SELECT COALESCE(array_agg(challenge_id ORDER BY challenge_id), ARRAY[]::text[]) INTO matches
    FROM guest_intent_challenge
   WHERE lead_id = p.source_ref AND state = 'USED' AND created_at <= lead_verified AND lead_verified < expires_at;
  IF cardinality(matches) = 0 THEN RAISE EXCEPTION 'NOT_VERIFIED: no used challenge covers the verified time' USING ERRCODE = 'P0001'; END IF;
  IF cardinality(matches) > 1 THEN RAISE EXCEPTION 'AMBIGUOUS_VERIFICATION: more than one used challenge covers the verified time' USING ERRCODE = 'P0001'; END IF;
  IF matches[1] <> NEW.evidence_ref THEN RAISE EXCEPTION 'NOT_VERIFIED: the evidence is not the matching challenge of this lead' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS acq_verification_guard_trg ON acq_prospect_verification;
CREATE TRIGGER acq_verification_guard_trg BEFORE INSERT ON acq_prospect_verification FOR EACH ROW EXECUTE FUNCTION acq_guard_verification();

CREATE OR REPLACE FUNCTION acq_guard_consent() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE expected bigint;
BEGIN
  PERFORM acq_lock(NEW.prospect_id);
  SELECT COALESCE(max(sequence), 0) + 1 INTO expected FROM acq_consent_event WHERE prospect_id = NEW.prospect_id AND purpose = NEW.purpose;
  IF NEW.sequence <> expected THEN
    RAISE EXCEPTION 'CONSENT_SEQUENCE_INVALID: expected sequence %', expected USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS acq_consent_guard_trg ON acq_consent_event;
CREATE TRIGGER acq_consent_guard_trg BEFORE INSERT ON acq_consent_event FOR EACH ROW EXECUTE FUNCTION acq_guard_consent();

CREATE OR REPLACE FUNCTION acq_guard_link() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE v acq_prospect_verification%ROWTYPE; m application_membership%ROWTYPE;
BEGIN
  PERFORM acq_lock(NEW.prospect_id);
  SELECT * INTO v FROM acq_prospect_verification WHERE verification_id = NEW.verification_id AND prospect_id = NEW.prospect_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_VERIFIED: a link needs this prospect''s verified contact' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO m FROM application_membership WHERE membership_id = NEW.membership_id;
  IF NOT FOUND OR m.participant_id <> NEW.participant_id OR m.state <> 'ACTIVE' THEN
    RAISE EXCEPTION 'MEMBERSHIP_MISMATCH: the membership must be active and owned by the named participant' USING ERRCODE = 'P0001';
  END IF;
  IF EXISTS (SELECT 1 FROM acq_identity_link WHERE prospect_id = NEW.prospect_id AND revoked_at IS NULL) THEN
    RAISE EXCEPTION 'LINK_CONFLICT: the prospect already has a live link; revoke it first' USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS acq_link_insert_guard_trg ON acq_identity_link;
CREATE TRIGGER acq_link_insert_guard_trg BEFORE INSERT ON acq_identity_link FOR EACH ROW EXECUTE FUNCTION acq_guard_link();

-- ---- audit: written by the database for every insert and revocation, whoever issued it; never contact data ----
CREATE OR REPLACE FUNCTION acq_audit_write() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'acq_prospect' THEN
    INSERT INTO acq_audit_event(prospect_id, action, actor_id, detail)
      VALUES (NEW.prospect_id, 'PROSPECT_RECORDED', NEW.created_by, jsonb_build_object('sourceSystem', NEW.source_system));
  ELSIF TG_TABLE_NAME = 'acq_prospect_verification' THEN
    INSERT INTO acq_audit_event(prospect_id, action, actor_id, detail)
      VALUES (NEW.prospect_id, 'CONTACT_VERIFIED', NEW.recorded_by, jsonb_build_object('evidenceKind', NEW.evidence_kind, 'verificationId', NEW.verification_id));
  ELSIF TG_TABLE_NAME = 'acq_consent_event' THEN
    INSERT INTO acq_audit_event(prospect_id, action, actor_id, detail)
      VALUES (NEW.prospect_id, 'CONSENT_RECORDED', NEW.recorded_by,
              jsonb_build_object('eventId', NEW.event_id, 'purpose', NEW.purpose, 'sequence', NEW.sequence, 'granted', NEW.granted, 'wordingVersion', NEW.wording_version, 'source', NEW.source));
  ELSIF TG_TABLE_NAME = 'acq_suppression' THEN
    INSERT INTO acq_audit_event(prospect_id, action, actor_id, detail)
      VALUES (NEW.prospect_id, 'SUPPRESSED', NEW.suppressed_by, jsonb_build_object('reason', NEW.reason));
  ELSIF TG_TABLE_NAME = 'acq_identity_link' AND TG_OP = 'INSERT' THEN
    INSERT INTO acq_audit_event(prospect_id, action, actor_id, detail)
      VALUES (NEW.prospect_id, 'LINK_CONFIRMED', NEW.confirmed_by, jsonb_build_object('linkId', NEW.link_id, 'reviewEvidenceId', NEW.review_evidence_id));
  ELSIF TG_TABLE_NAME = 'acq_identity_link' AND TG_OP = 'UPDATE' THEN
    INSERT INTO acq_audit_event(prospect_id, action, actor_id, detail)
      VALUES (NEW.prospect_id, 'LINK_REVOKED', NEW.revoked_by, jsonb_build_object('linkId', NEW.link_id, 'reason', NEW.revoke_reason));
  END IF;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS acq_prospect_audit_trg ON acq_prospect;
CREATE TRIGGER acq_prospect_audit_trg AFTER INSERT ON acq_prospect FOR EACH ROW EXECUTE FUNCTION acq_audit_write();
DROP TRIGGER IF EXISTS acq_verification_audit_trg ON acq_prospect_verification;
CREATE TRIGGER acq_verification_audit_trg AFTER INSERT ON acq_prospect_verification FOR EACH ROW EXECUTE FUNCTION acq_audit_write();
DROP TRIGGER IF EXISTS acq_consent_audit_trg ON acq_consent_event;
CREATE TRIGGER acq_consent_audit_trg AFTER INSERT ON acq_consent_event FOR EACH ROW EXECUTE FUNCTION acq_audit_write();
DROP TRIGGER IF EXISTS acq_suppression_audit_trg ON acq_suppression;
CREATE TRIGGER acq_suppression_audit_trg AFTER INSERT ON acq_suppression FOR EACH ROW EXECUTE FUNCTION acq_audit_write();
DROP TRIGGER IF EXISTS acq_link_audit_trg ON acq_identity_link;
CREATE TRIGGER acq_link_audit_trg AFTER INSERT OR UPDATE ON acq_identity_link FOR EACH ROW EXECUTE FUNCTION acq_audit_write();

-- ---- idempotent, validated entry points (each is one atomic statement for the adapter) ----
CREATE OR REPLACE FUNCTION acq_ensure_prospect(p_system text, p_ref text, p_actor text)
RETURNS TABLE(out_prospect_id text, out_created boolean)
LANGUAGE plpgsql AS $$
DECLARE pid text;
BEGIN
  IF p_system IS NULL OR p_system NOT IN ('guest_intent','survey_d1') OR p_ref IS NULL OR p_ref !~ '^[A-Za-z0-9:_-]{1,160}$' THEN
    RAISE EXCEPTION 'PROSPECT_SOURCE_INVALID' USING ERRCODE = 'P0001';
  END IF;
  IF p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'ACTOR_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  pid := 'prospect:' || encode(sha256(convert_to(p_system || '|' || p_ref, 'UTF8')), 'hex');
  PERFORM acq_lock(pid);
  IF EXISTS (SELECT 1 FROM acq_prospect WHERE prospect_id = pid) THEN
    out_prospect_id := pid; out_created := false; RETURN NEXT; RETURN;
  END IF;
  INSERT INTO acq_prospect(prospect_id, source_system, source_ref, created_by) VALUES (pid, p_system, p_ref, p_actor);
  out_prospect_id := pid; out_created := true; RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION acq_record_verification(p_prospect_id text, p_evidence_ref text, p_actor text)
RETURNS TABLE(out_verification_id text, out_created boolean)
LANGUAGE plpgsql AS $$
DECLARE existing acq_prospect_verification%ROWTYPE; vid text;
BEGIN
  IF p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'ACTOR_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  PERFORM acq_lock(p_prospect_id);
  IF NOT EXISTS (SELECT 1 FROM acq_prospect WHERE prospect_id = p_prospect_id) THEN RAISE EXCEPTION 'PROSPECT_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO existing FROM acq_prospect_verification WHERE prospect_id = p_prospect_id;
  IF FOUND THEN
    IF existing.evidence_ref <> p_evidence_ref THEN RAISE EXCEPTION 'VERIFICATION_CONFLICT: the prospect was verified with other evidence' USING ERRCODE = 'P0001'; END IF;
    out_verification_id := existing.verification_id; out_created := false; RETURN NEXT; RETURN;
  END IF;
  vid := 'verification:' || md5(p_prospect_id || '|' || p_evidence_ref);
  INSERT INTO acq_prospect_verification(verification_id, prospect_id, evidence_kind, evidence_ref, recorded_by)
    VALUES (vid, p_prospect_id, 'GUEST_CHALLENGE', p_evidence_ref, p_actor);
  out_verification_id := vid; out_created := true; RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION acq_record_consent(
  p_prospect_id text, p_purpose text, p_granted boolean, p_wording_version text, p_wording_text text,
  p_channels text[], p_source text, p_key text, p_actor text)
RETURNS TABLE(out_event_id text, out_sequence bigint, out_created boolean)
LANGUAGE plpgsql AS $$
DECLARE ch text[]; existing acq_consent_event%ROWTYPE; seq bigint; eid text;
BEGIN
  IF p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'ACTOR_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF p_purpose IS NULL OR p_purpose NOT IN ('followup','marketing') THEN RAISE EXCEPTION 'PURPOSE_INVALID' USING ERRCODE = 'P0001'; END IF;
  IF p_channels IS NULL OR NOT (p_channels <@ ARRAY['whatsapp','sms','call']::text[]) THEN RAISE EXCEPTION 'CHANNEL_INVALID' USING ERRCODE = 'P0001'; END IF;
  IF p_wording_version IS NULL OR p_wording_version NOT IN ('c2','c3') THEN RAISE EXCEPTION 'WORDING_VERSION_INVALID' USING ERRCODE = 'P0001'; END IF;
  IF p_wording_text IS NULL OR length(btrim(p_wording_text)) = 0 THEN RAISE EXCEPTION 'WORDING_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF p_granted IS NULL OR p_source IS NULL OR p_source NOT IN ('survey','optout_page','backoffice_withdrawal') OR (p_granted AND p_source <> 'survey') THEN
    RAISE EXCEPTION 'SOURCE_INVALID: only the survey can grant; withdrawals come from an opt-out or staff' USING ERRCODE = 'P0001';
  END IF;
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF p_granted AND cardinality(p_channels) = 0 THEN RAISE EXCEPTION 'CHANNEL_INVALID: a grant names at least one channel' USING ERRCODE = 'P0001'; END IF;
  PERFORM acq_lock(p_prospect_id);
  IF NOT EXISTS (SELECT 1 FROM acq_prospect WHERE prospect_id = p_prospect_id) THEN RAISE EXCEPTION 'PROSPECT_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  ch := ARRAY(SELECT DISTINCT c FROM unnest(p_channels) AS c ORDER BY c);
  SELECT * INTO existing FROM acq_consent_event WHERE prospect_id = p_prospect_id AND idempotency_key = p_key;
  IF FOUND THEN
    IF existing.purpose <> p_purpose OR existing.granted <> p_granted OR existing.wording_version <> p_wording_version
       OR existing.wording_text <> p_wording_text OR existing.channels <> ch OR existing.source <> p_source THEN
      RAISE EXCEPTION 'IDEMPOTENCY_CONFLICT: the key was used for different content' USING ERRCODE = 'P0001';
    END IF;
    out_event_id := existing.event_id; out_sequence := existing.sequence; out_created := false; RETURN NEXT; RETURN;
  END IF;
  SELECT COALESCE(max(e.sequence), 0) + 1 INTO seq FROM acq_consent_event e WHERE e.prospect_id = p_prospect_id AND e.purpose = p_purpose;
  eid := 'consent:' || md5(p_prospect_id || '|' || p_key);
  INSERT INTO acq_consent_event(event_id, prospect_id, purpose, sequence, granted, wording_version, wording_text, channels, source, idempotency_key, recorded_by)
    VALUES (eid, p_prospect_id, p_purpose, seq, p_granted, p_wording_version, p_wording_text, ch, p_source, p_key, p_actor);
  out_event_id := eid; out_sequence := seq; out_created := true; RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION acq_link_prospect(p_prospect_id text, p_participant_id text, p_membership_id text, p_review_evidence_id text, p_actor text)
RETURNS TABLE(out_link_id text, out_created boolean)
LANGUAGE plpgsql AS $$
DECLARE v acq_prospect_verification%ROWTYPE; live acq_identity_link%ROWTYPE; lid text; n integer;
BEGIN
  IF p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'ACTOR_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF p_review_evidence_id IS NULL OR p_review_evidence_id !~ '^[A-Za-z0-9:_-]{1,160}$' THEN RAISE EXCEPTION 'REVIEW_EVIDENCE_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  PERFORM acq_lock(p_prospect_id);
  IF NOT EXISTS (SELECT 1 FROM acq_prospect WHERE prospect_id = p_prospect_id) THEN RAISE EXCEPTION 'PROSPECT_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO v FROM acq_prospect_verification WHERE prospect_id = p_prospect_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_VERIFIED: a link needs this prospect''s verified contact' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO live FROM acq_identity_link WHERE prospect_id = p_prospect_id AND revoked_at IS NULL;
  IF FOUND AND live.participant_id = p_participant_id AND live.membership_id = p_membership_id THEN
    out_link_id := live.link_id; out_created := false; RETURN NEXT; RETURN;
  END IF;
  SELECT count(*) INTO n FROM acq_identity_link WHERE prospect_id = p_prospect_id;
  lid := 'link:' || md5(p_prospect_id || '|' || n::text);
  INSERT INTO acq_identity_link(link_id, prospect_id, verification_id, participant_id, membership_id, review_evidence_id, confirmed_by)
    VALUES (lid, p_prospect_id, v.verification_id, p_participant_id, p_membership_id, p_review_evidence_id, p_actor);
  out_link_id := lid; out_created := true; RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION acq_revoke_link(p_link_id text, p_reason text, p_actor text)
RETURNS TABLE(out_revoked boolean)
LANGUAGE plpgsql AS $$
DECLARE l acq_identity_link%ROWTYPE;
BEGIN
  IF p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'ACTOR_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('CONTACT_CHANGED','HOUSEHOLD_CHANGED','ENTERED_IN_ERROR','STAFF_REVIEW') THEN RAISE EXCEPTION 'REVOKE_REASON_INVALID' USING ERRCODE = 'P0001'; END IF;
  SELECT * INTO l FROM acq_identity_link WHERE link_id = p_link_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'LINK_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  PERFORM acq_lock(l.prospect_id);
  SELECT * INTO l FROM acq_identity_link WHERE link_id = p_link_id;
  IF l.revoked_at IS NOT NULL THEN out_revoked := false; RETURN NEXT; RETURN; END IF;
  UPDATE acq_identity_link SET revoked_at = now(), revoked_by = p_actor, revoke_reason = p_reason WHERE link_id = p_link_id;
  out_revoked := true; RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION acq_suppress(p_prospect_id text, p_reason text, p_actor text)
RETURNS TABLE(out_created boolean)
LANGUAGE plpgsql AS $$
BEGIN
  IF p_actor IS NULL OR length(p_actor) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'ACTOR_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  IF p_reason IS NULL OR p_reason NOT IN ('OPT_OUT','WITHDRAWAL','STAFF') THEN RAISE EXCEPTION 'SUPPRESSION_REASON_INVALID' USING ERRCODE = 'P0001'; END IF;
  PERFORM acq_lock(p_prospect_id);
  IF NOT EXISTS (SELECT 1 FROM acq_prospect WHERE prospect_id = p_prospect_id) THEN RAISE EXCEPTION 'PROSPECT_NOT_FOUND' USING ERRCODE = 'P0001'; END IF;
  IF EXISTS (SELECT 1 FROM acq_suppression WHERE prospect_id = p_prospect_id) THEN out_created := false; RETURN NEXT; RETURN; END IF;
  INSERT INTO acq_suppression(prospect_id, reason, suppressed_by) VALUES (p_prospect_id, p_reason, p_actor);
  out_created := true; RETURN NEXT;
END $$;

-- Withdrawal of one purpose, or of every purpose (which also suppresses contact), in one atomic statement.
-- The recorded text is a staff marker, not consent wording; the policy never reads it for a withdrawal.
CREATE OR REPLACE FUNCTION acq_withdraw(p_prospect_id text, p_purpose text, p_key text, p_actor text)
RETURNS TABLE(out_created boolean)
LANGUAGE plpgsql AS $$
DECLARE purposes text[]; pu text; made boolean := false; r record; s boolean;
BEGIN
  IF p_purpose IS NULL OR p_purpose NOT IN ('followup','marketing','all') THEN RAISE EXCEPTION 'PURPOSE_INVALID' USING ERRCODE = 'P0001'; END IF;
  IF p_key IS NULL OR length(p_key) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION 'IDEMPOTENCY_KEY_REQUIRED' USING ERRCODE = 'P0001'; END IF;
  purposes := CASE WHEN p_purpose = 'all' THEN ARRAY['followup','marketing'] ELSE ARRAY[p_purpose] END;
  FOREACH pu IN ARRAY purposes LOOP
    SELECT * INTO r FROM acq_record_consent(p_prospect_id, pu, false, 'c3', 'Withdrawal recorded by staff', ARRAY[]::text[], 'backoffice_withdrawal', p_key || ':' || pu, p_actor);
    made := made OR r.out_created;
  END LOOP;
  IF p_purpose = 'all' THEN
    SELECT x.out_created INTO s FROM acq_suppress(p_prospect_id, 'WITHDRAWAL', p_actor) AS x;
    made := made OR s;
  END IF;
  out_created := made; RETURN NEXT;
END $$;

-- Derived state: never stored, so it cannot drift from the evidence. A link counts only while its membership is still ACTIVE and
-- owned by the linked participant; the link row itself is never changed by a membership change.
CREATE OR REPLACE VIEW acq_prospect_state AS
SELECT p.prospect_id,
       CASE WHEN s.prospect_id IS NOT NULL THEN 'WITHDRAWN'
            WHEN l.link_id IS NOT NULL THEN 'LINKED'
            WHEN v.verification_id IS NOT NULL THEN 'VERIFIED'
            ELSE 'RECORDED' END AS state
  FROM acq_prospect p
  LEFT JOIN acq_suppression s ON s.prospect_id = p.prospect_id
  LEFT JOIN (SELECT k.prospect_id, k.link_id
               FROM acq_identity_link k
               JOIN application_membership m ON m.membership_id = k.membership_id AND m.participant_id = k.participant_id AND m.state = 'ACTIVE'
              WHERE k.revoked_at IS NULL) l ON l.prospect_id = p.prospect_id
  LEFT JOIN acq_prospect_verification v ON v.prospect_id = p.prospect_id;

-- One consistent snapshot (a single statement) for the adapter; it selects no name, phone or other contact data.
CREATE OR REPLACE FUNCTION acq_snapshot(p_prospect_id text) RETURNS jsonb
LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'prospectId', p.prospect_id, 'sourceSystem', p.source_system, 'sourceRef', p.source_ref,
    'state', (SELECT st.state FROM acq_prospect_state st WHERE st.prospect_id = p.prospect_id),
    'suppressed', EXISTS (SELECT 1 FROM acq_suppression s WHERE s.prospect_id = p.prospect_id),
    'verification', (SELECT jsonb_build_object('verificationId', v.verification_id, 'evidenceRef', v.evidence_ref) FROM acq_prospect_verification v WHERE v.prospect_id = p.prospect_id),
    'lead', CASE WHEN p.source_system = 'guest_intent'
             THEN (SELECT jsonb_build_object('lead_id', g.lead_id, 'verified_at', to_char(g.verified_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'))
                     FROM guest_intent_lead g WHERE g.lead_id = p.source_ref) END,
    'challenges', CASE WHEN p.source_system = 'guest_intent'
             THEN COALESCE((SELECT jsonb_agg(jsonb_build_object('challenge_id', c.challenge_id, 'lead_id', c.lead_id, 'state', c.state,
                      'created_at', to_char(c.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
                      'expires_at', to_char(c.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')) ORDER BY c.challenge_id)
                     FROM guest_intent_challenge c WHERE c.lead_id = p.source_ref), '[]'::jsonb) ELSE '[]'::jsonb END,
    'links', COALESCE((SELECT jsonb_agg(jsonb_build_object('linkId', l.link_id, 'participantId', l.participant_id, 'membershipId', l.membership_id,
                      'reviewEvidenceId', l.review_evidence_id) ORDER BY l.link_id)
                     FROM acq_identity_link l
                     JOIN application_membership am ON am.membership_id = l.membership_id AND am.participant_id = l.participant_id AND am.state = 'ACTIVE'
                    WHERE l.prospect_id = p.prospect_id AND l.revoked_at IS NULL), '[]'::jsonb),
    'events', COALESCE((SELECT jsonb_agg(jsonb_build_object('eventId', e.event_id, 'purpose', e.purpose, 'sequence', e.sequence, 'granted', e.granted,
                      'wordingVersion', e.wording_version, 'wordingText', e.wording_text, 'channels', to_jsonb(e.channels), 'source', e.source) ORDER BY e.purpose, e.sequence)
                     FROM acq_consent_event e WHERE e.prospect_id = p.prospect_id), '[]'::jsonb))
    FROM acq_prospect p WHERE p.prospect_id = p_prospect_id
$$;

COMMIT;
