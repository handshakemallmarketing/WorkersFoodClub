-- Baseline schema of the deployed D1 database "foodclub-survey", read from
-- sqlite_master on 2026-12-29 (UTC). Schema only: no rows were copied.
-- The Worker has no CREATE TABLE statements of its own, so this file is the
-- only in-repository record of the layout. Apply with `wrangler d1 migrations`
-- or `sqlite3` only to a new, empty database. Never apply it to the live one.

CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, action TEXT NOT NULL, detail TEXT);

CREATE TABLE campaigns (id TEXT PRIMARY KEY, name TEXT NOT NULL, audience TEXT NOT NULL, requires_code INTEGER NOT NULL, reward_enabled INTEGER NOT NULL, survey_version TEXT NOT NULL, status TEXT NOT NULL, config TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);

CREATE TABLE codes (code TEXT PRIMARY KEY, roster_id TEXT NOT NULL, workplace TEXT);

CREATE TABLE consents (id INTEGER PRIMARY KEY AUTOINCREMENT, response_id INTEGER NOT NULL, purpose TEXT NOT NULL, granted INTEGER NOT NULL, wording_version TEXT NOT NULL, wording_text TEXT NOT NULL, channels TEXT NOT NULL DEFAULT '[]', source TEXT NOT NULL, ts INTEGER NOT NULL, campaign_id TEXT);

CREATE TABLE contact_log (id INTEGER PRIMARY KEY AUTOINCREMENT, phone TEXT NOT NULL, draft_id INTEGER NOT NULL, ts INTEGER NOT NULL);

CREATE TABLE demand_lines (id INTEGER PRIMARY KEY AUTOINCREMENT, response_id INTEGER NOT NULL, campaign_id TEXT NOT NULL, product_key TEXT NOT NULL, pack_label TEXT NOT NULL, unit TEXT NOT NULL, quantity INTEGER NOT NULL, price_pesewas INTEGER NOT NULL, price_response TEXT NOT NULL, buy_window TEXT NOT NULL, location TEXT, created_at INTEGER NOT NULL, qty_basis TEXT NOT NULL DEFAULT 'per_purchase', grade TEXT NOT NULL DEFAULT '', brand_pref TEXT NOT NULL DEFAULT '', substitution TEXT NOT NULL DEFAULT '', sub_condition TEXT NOT NULL DEFAULT '', offer_id INTEGER, offer_response TEXT, UNIQUE (response_id, product_key));

CREATE TABLE offers (id INTEGER PRIMARY KEY AUTOINCREMENT, product_key TEXT NOT NULL, pack_label TEXT NOT NULL, price_pesewas INTEGER NOT NULL, buy_window TEXT, location TEXT, note TEXT, created_at INTEGER NOT NULL, fees_pesewas INTEGER NOT NULL DEFAULT 0, fulfil_date TEXT, fulfil_mode TEXT, in_survey INTEGER NOT NULL DEFAULT 0);

CREATE TABLE orders (id INTEGER PRIMARY KEY AUTOINCREMENT, external_ref TEXT NOT NULL UNIQUE, response_id INTEGER, phone TEXT, product_key TEXT NOT NULL, quantity INTEGER NOT NULL, amount_pesewas INTEGER, ts INTEGER NOT NULL);

CREATE TABLE outreach_drafts (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, purpose TEXT NOT NULL, campaign_id TEXT NOT NULL, product_key TEXT, location TEXT, buy_window TEXT, channel TEXT NOT NULL, offer_id INTEGER, message TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, approved_at INTEGER, handed_off_at INTEGER);

CREATE TABLE payouts (id INTEGER PRIMARY KEY AUTOINCREMENT, response_id INTEGER NOT NULL, source_response_id INTEGER NOT NULL, kind TEXT NOT NULL, amount_pesewas INTEGER NOT NULL, phone TEXT NOT NULL, network TEXT, status TEXT NOT NULL, idempotency_key TEXT NOT NULL UNIQUE, eligible_at INTEGER NOT NULL, batch_id TEXT, provider_ref TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, sent_at INTEGER);

CREATE TABLE products (key TEXT PRIMARY KEY, name TEXT NOT NULL, pack_label TEXT NOT NULL, unit TEXT NOT NULL, price_pesewas INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 0, stock_qty INTEGER, lead_time_days INTEGER, min_order_qty INTEGER, shelf_life_days INTEGER, unit_cost_pesewas INTEGER, capacity_per_order INTEGER, updated_at INTEGER NOT NULL, category TEXT, grades TEXT NOT NULL DEFAULT '[]', brands TEXT NOT NULL DEFAULT '[]', outstanding_qty INTEGER, storage_capacity INTEGER, seasonality TEXT);

CREATE TABLE reconfirmations (id INTEGER PRIMARY KEY AUTOINCREMENT, offer_id INTEGER NOT NULL, response_id INTEGER NOT NULL, confirmed INTEGER NOT NULL, ts INTEGER NOT NULL, UNIQUE (offer_id, response_id));

CREATE TABLE responses (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, status TEXT NOT NULL, flags TEXT NOT NULL DEFAULT '[]', code TEXT NOT NULL, phone TEXT, name TEXT, network TEXT, answers TEXT NOT NULL, intent_score INTEGER, seconds_total INTEGER, ms_per_screen TEXT, referred_by TEXT, ref_code TEXT, decided_at INTEGER, decision_note TEXT, campaign_id TEXT NOT NULL DEFAULT 'employee-pilot', survey_version TEXT NOT NULL DEFAULT 'v1', incentivized INTEGER NOT NULL DEFAULT 1, excluded INTEGER NOT NULL DEFAULT 0, consent_version TEXT, respondent_type TEXT);

CREATE TABLE scenarios (id INTEGER PRIMARY KEY AUTOINCREMENT, campaign_id TEXT NOT NULL, low REAL, base REAL, high REAL, note TEXT NOT NULL, ts INTEGER NOT NULL);

CREATE TABLE suppression (phone TEXT PRIMARY KEY, reason TEXT, source TEXT NOT NULL, ts INTEGER NOT NULL);

CREATE INDEX ix_consents_resp ON consents(response_id, purpose, id);
CREATE INDEX ix_contact_phone ON contact_log(phone, ts);
CREATE INDEX ix_demand_group ON demand_lines(campaign_id, product_key, location, buy_window);
CREATE INDEX ix_payouts_batch ON payouts(batch_id);
CREATE INDEX ix_payouts_recipient ON payouts(response_id, kind);
CREATE INDEX ix_payouts_status ON payouts(status, eligible_at);
CREATE INDEX ix_resp_campaign ON responses(campaign_id, status);
CREATE INDEX ix_resp_phone ON responses(phone);
CREATE INDEX ix_resp_refcode ON responses(ref_code);
CREATE UNIQUE INDEX ux_resp_code ON responses(code) WHERE status != 'rejected';
CREATE UNIQUE INDEX ux_resp_phone_employee ON responses(phone) WHERE status != 'rejected' AND phone != '' AND campaign_id = 'employee-pilot';
