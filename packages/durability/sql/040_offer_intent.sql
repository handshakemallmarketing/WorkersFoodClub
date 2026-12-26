-- Offer intent signals ("I'd want this").
-- A tap is engagement evidence only. It MUST NOT create a commitment, obligation, pooled demand,
-- settlement, inventory, fulfillment or membership truth. Guests are identified by a typed name and a
-- phone number only; verification (verified_at) never creates a Member Number or membership.

CREATE TABLE IF NOT EXISTS guest_intent_lead (
  lead_id text PRIMARY KEY,
  phone_normalized text NOT NULL UNIQUE,
  name text NOT NULL,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS offer_intent_response (
  response_id text PRIMARY KEY,
  offer_id text NOT NULL REFERENCES preview_member_offer(offer_id),
  lead_id text REFERENCES guest_intent_lead(lead_id) ON DELETE CASCADE,
  participant_id text,
  quantity numeric CHECK (quantity IS NULL OR quantity > 0),
  verified_at timestamptz,
  economic_classification text NOT NULL DEFAULT 'NON_COMMITMENT'
    CHECK (economic_classification = 'NON_COMMITMENT'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((lead_id IS NULL) <> (participant_id IS NULL)),
  UNIQUE (offer_id, lead_id),
  UNIQUE (offer_id, participant_id)
);
CREATE INDEX IF NOT EXISTS offer_intent_response_offer_idx ON offer_intent_response(offer_id);

CREATE TABLE IF NOT EXISTS guest_intent_challenge (
  challenge_id text PRIMARY KEY,
  lead_id text NOT NULL REFERENCES guest_intent_lead(lead_id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  state text NOT NULL DEFAULT 'OPEN' CHECK (state IN ('OPEN','USED','REVOKED')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS guest_intent_challenge_lead_idx ON guest_intent_challenge(lead_id, created_at DESC);

CREATE TABLE IF NOT EXISTS offer_view_daily (
  offer_id text NOT NULL REFERENCES preview_member_offer(offer_id),
  day date NOT NULL,
  views integer NOT NULL DEFAULT 0,
  PRIMARY KEY (offer_id, day)
);

-- Rate limiting for the intent endpoints. Kept apart from enrollment_rate_limit_event, whose key_type CHECK
-- admits only enrollment events. Keys are stored as hashes, never as a raw phone number or IP, and rows older
-- than a day are deleted by the daily purge.
CREATE TABLE IF NOT EXISTS offer_intent_rate_limit_event (
  event_id text PRIMARY KEY,
  bucket text NOT NULL CHECK (bucket IN ('OFFER_INTENT_IP','OFFER_INTENT_PHONE','OFFER_INTENT_VERIFY_IP','OFFER_VIEW_IP')),
  key_hash text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS offer_intent_rate_limit_event_key_idx
  ON offer_intent_rate_limit_event(bucket, key_hash, occurred_at DESC);

CREATE OR REPLACE FUNCTION record_offer_intent_rate_limit(
  p_event_id text, p_bucket text, p_key_hash text,
  p_window_seconds integer, p_max_count integer, p_now timestamptz
) RETURNS TABLE(allowed boolean, current_count integer)
LANGUAGE plpgsql AS $$
DECLARE cnt integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('offer-intent:'||p_bucket||':'||p_key_hash, 0));
  SELECT count(*) INTO cnt FROM offer_intent_rate_limit_event e
    WHERE e.bucket = p_bucket AND e.key_hash = p_key_hash
      AND e.occurred_at > p_now - make_interval(secs => p_window_seconds);
  IF cnt >= p_max_count THEN
    allowed := false; current_count := cnt; RETURN NEXT; RETURN;
  END IF;
  INSERT INTO offer_intent_rate_limit_event(event_id, bucket, key_hash, occurred_at)
    VALUES (p_event_id, p_bucket, p_key_hash, p_now);
  allowed := true; current_count := cnt + 1; RETURN NEXT;
END $$;

COMMENT ON TABLE offer_intent_response IS 'Engagement evidence only; explicitly non-commitment and never qualifies pooled demand.';
COMMENT ON TABLE guest_intent_lead IS 'Guest name and phone as typed. Personal data: operators only; deleted 30 days (unverified) or 12 months (verified) after last_seen_at.';
