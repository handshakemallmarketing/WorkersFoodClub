import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const sql=fs.readFileSync(new URL('../../packages/durability/sql/040_offer_intent.sql',import.meta.url),'utf8');

test('040 declares the four tables',()=>{
  for(const t of ['guest_intent_lead','offer_intent_response','guest_intent_challenge','offer_view_daily'])
    assert.match(sql,new RegExp(`CREATE TABLE IF NOT EXISTS ${t}\\b`));
});
test('responses are NON_COMMITMENT only',()=>{
  assert.match(sql,/CHECK \(economic_classification = 'NON_COMMITMENT'\)/);
});
test('a response belongs to exactly one of lead or participant',()=>{
  assert.match(sql,/CHECK \(\(lead_id IS NULL\) <> \(participant_id IS NULL\)\)/);
});
test('one answer per offer per person',()=>{
  assert.match(sql,/UNIQUE \(offer_id, lead_id\)/);
  assert.match(sql,/UNIQUE \(offer_id, participant_id\)/);
});
test('phone is unique per lead and the table is add-only',()=>{
  assert.match(sql,/phone_normalized text NOT NULL UNIQUE/);
  assert.doesNotMatch(sql,/DROP TABLE|ALTER TABLE .* DROP/i);
});
test('responses record per-answer verification',()=>{
  assert.match(sql,/quantity numeric[^\n]*\n  verified_at timestamptz,/);
});
test('intent rate limiting has its own table and function, with hashed keys',()=>{
  assert.match(sql,/CREATE TABLE IF NOT EXISTS offer_intent_rate_limit_event/);
  assert.match(sql,/key_hash text NOT NULL/);
  for(const b of ['OFFER_INTENT_IP','OFFER_INTENT_PHONE','OFFER_INTENT_VERIFY_IP','OFFER_VIEW_IP'])assert.ok(sql.includes("'"+b+"'"),b);
  assert.match(sql,/CREATE OR REPLACE FUNCTION record_offer_intent_rate_limit/);
});
