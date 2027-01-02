// WFC-CONS-006 E2 (#223): the survey-to-canonical crosswalk PLANNER, as a pure function over synthetic rows shaped like the survey D1 tables.
// Written first: before lib/survey-crosswalk.js exists every case fails. No database, no network, no live data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { planSurveyCrosswalk, expectedConsentEvent } from '../../lib/survey-crosswalk.js';

const FOLLOWUP = 'Contact me about the groceries and household items and quantities I said I need, and about specific offers that match them.';
const MARKETING = 'Send me ongoing offers and news from WorkersFoodClub.';
const C2_TEXT = 'Synthetic historical c2 wording that must never be read as c3.';
const SECRET_PHONE = '0200000001', OTHER_PHONE = '0200000002', SECRET_NAME = 'Synthetic Respondent';

const response = (id, extra = {}) => ({ id, phone: `02000000${String(id).padStart(2, '0')}`, name: SECRET_NAME + id, status: 'approved', campaign_id: 'synthetic-campaign', ...extra });
let cid = 0;
const consent = (responseId, purpose, granted, extra = {}) => ({
  id: extra.id ?? ++cid, response_id: responseId, purpose, granted: granted ? 1 : 0, wording_version: 'c3',
  wording_text: purpose === 'followup' ? FOLLOWUP : purpose === 'marketing' ? MARKETING : 'synthetic text',
  channels: granted ? '["whatsapp"]' : '[]', source: 'survey', ts: 1000 + (extra.id ?? cid), campaign_id: 'synthetic-campaign', ...extra,
});
const bundle = (extra = {}) => ({ batchId: 'synthetic-batch-1', synthetic: true, responses: [], consents: [], suppressions: [], ...extra });
const ops = (plan, ref, type) => plan.operations.filter((o) => o.ref === ref && (!type || o.type === type));
const quarantined = (plan, ref) => plan.quarantine.filter((q) => q.ref === ref).map((q) => q.reason);

test('each response becomes one prospect keyed by its source id; no name, phone or other contact data is in the plan', () => {
  const plan = planSurveyCrosswalk(bundle({ responses: [response(1), response(2)], consents: [consent(1, 'followup', true), consent(2, 'marketing', true)] }));
  assert.deepEqual(plan.operations.filter((o) => o.type === 'ENSURE_PROSPECT').map((o) => o.ref), ['response-1', 'response-2']);
  const text = JSON.stringify(plan);
  assert.doesNotMatch(text, /0200000\d+/); assert.doesNotMatch(text, new RegExp(SECRET_NAME));
  assert.equal(plan.synthetic, true);
});

test('planning is deterministic: row order in the export does not change the plan, and a replay plans the same operations', () => {
  const rows = { responses: [response(3), response(1), response(2)], consents: [consent(1, 'followup', true, { id: 10 }), consent(1, 'followup', false, { id: 11, source: 'optout_page', wording_text: 'Withdrawn at the opt-out page' }), consent(2, 'marketing', true, { id: 12 })] };
  const a = planSurveyCrosswalk(bundle(rows));
  const b = planSurveyCrosswalk(bundle({ responses: [...rows.responses].reverse(), consents: [...rows.consents].reverse() }));
  assert.deepEqual(a.operations, b.operations); assert.deepEqual(a.quarantine, b.quarantine);
  assert.deepEqual(planSurveyCrosswalk(bundle(rows)).operations, a.operations);
});

test('only followup and marketing cross over: survey_admin and airtime are counted as skipped and never become a contact purpose', () => {
  const plan = planSurveyCrosswalk(bundle({ responses: [response(1)], consents: [consent(1, 'survey_admin', true, { channels: '[]' }), consent(1, 'airtime', true, { channels: '[]' })] }));
  assert.equal(ops(plan, 'response-1', 'CONSENT').length, 0);
  assert.deepEqual(plan.skipped.map((s) => [s.purpose, s.reason]), [['survey_admin', 'NON_CONTACT_PURPOSE'], ['airtime', 'NON_CONTACT_PURPOSE']]);
  assert.deepEqual(plan.quarantine, []);
});

test('historical c2 consent keeps its exact version and wording, and is never relabelled c3', () => {
  const plan = planSurveyCrosswalk(bundle({ responses: [response(1)], consents: [consent(1, 'followup', true, { wording_version: 'c2', wording_text: C2_TEXT })] }));
  const [op] = ops(plan, 'response-1', 'CONSENT');
  assert.equal(op.wordingVersion, 'c2'); assert.equal(op.wordingText, C2_TEXT); assert.equal(op.granted, true); assert.deepEqual(op.channels, ['whatsapp']); assert.equal(op.source, 'survey');
});

test('withdrawal keeps order: a grant, then an opt-out row, then an admin withdrawal become ordered operations with stable keys', () => {
  const plan = planSurveyCrosswalk(bundle({ responses: [response(1)], consents: [
    consent(1, 'followup', true, { id: 5 }),
    consent(1, 'followup', false, { id: 6, source: 'optout_page', wording_text: 'Withdrawn at the opt-out page' }),
    consent(1, 'marketing', true, { id: 7 }),
    consent(1, 'marketing', false, { id: 8, source: 'admin', wording_version: 'c1', wording_text: "Withdrawn by an admin on the person's request" }),
  ] }));
  const list = ops(plan, 'response-1').filter((o) => o.type !== 'ENSURE_PROSPECT').map((o) => [o.type, o.purpose, o.key, o.source ?? null, o.granted ?? null]);
  assert.deepEqual(list, [
    ['CONSENT', 'followup', 'sv:consent-5', 'survey', true],
    ['CONSENT', 'followup', 'sv:consent-6', 'optout_page', false],
    ['CONSENT', 'marketing', 'sv:consent-7', 'survey', true],
    ['WITHDRAW', 'marketing', 'sv:consent-8', null, null],
  ]);
  const w = ops(plan, 'response-1', 'WITHDRAW')[0];
  assert.deepEqual(expectedConsentEvent(w), { purpose: 'marketing', granted: false, wordingVersion: 'c3', wordingText: 'Withdrawal recorded by staff', channels: [], source: 'backoffice_withdrawal', key: 'sv:consent-8:marketing' });
});

test('anything the canonical rules cannot represent exactly quarantines the whole response and writes nothing for it, others are unaffected', () => {
  const cases = {
    UNKNOWN_PURPOSE: consent(1, 'newsletter', true),
    WORDING_VERSION_UNSUPPORTED: consent(1, 'followup', true, { wording_version: 'c1' }),
    CHANNELS_INVALID: consent(1, 'followup', true, { channels: 'whatsapp' }),
    CHANNEL_UNKNOWN: consent(1, 'followup', true, { channels: '["telegram"]' }),
    GRANT_WITHOUT_CHANNEL: consent(1, 'followup', true, { channels: '[]' }),
    GRANTED_FLAG_INVALID: consent(1, 'followup', true, { granted: 2 }),
    WITHDRAWAL_SOURCE_CANNOT_GRANT: consent(1, 'followup', true, { source: 'optout_page' }),
    SOURCE_UNSUPPORTED: consent(1, 'followup', true, { source: 'import-script' }),
  };
  for (const [reason, row] of Object.entries(cases)) {
    const plan = planSurveyCrosswalk(bundle({ responses: [response(1), response(2)], consents: [row, consent(2, 'followup', true)] }));
    assert.deepEqual(quarantined(plan, 'response-1'), [reason], reason);
    assert.equal(ops(plan, 'response-1').length, 0, `${reason}: nothing planned for the quarantined response`);
    assert.equal(ops(plan, 'response-2', 'CONSENT').length, 1, `${reason}: the other response still plans`);
  }
});

test('out-of-order history, orphan consent rows, duplicate or malformed response ids are quarantined, not repaired', () => {
  let plan = planSurveyCrosswalk(bundle({ responses: [response(1)], consents: [consent(1, 'followup', true, { id: 20, ts: 2000 }), consent(1, 'followup', false, { id: 21, ts: 1500, source: 'optout_page' })] }));
  assert.deepEqual(quarantined(plan, 'response-1'), ['TIMESTAMP_ORDER_CONFLICT']);
  plan = planSurveyCrosswalk(bundle({ responses: [response(1)], consents: [consent(9, 'followup', true, { id: 30 })] }));
  assert.deepEqual(plan.quarantine.map((q) => [q.reason, q.consentId]), [['ORPHAN_CONSENT', 30]]);
  assert.equal(plan.operations.some((o) => o.ref === 'response-9'), false);
  plan = planSurveyCrosswalk(bundle({ responses: [response(1), response(1, { phone: OTHER_PHONE })], consents: [consent(1, 'followup', true)] }));
  assert.deepEqual(quarantined(plan, 'response-1'), ['DUPLICATE_RESPONSE_ID']);
  plan = planSurveyCrosswalk(bundle({ responses: [response(0), response(-4), response('7; DROP')], consents: [] }));
  assert.equal(plan.quarantine.length, 3); assert.ok(plan.quarantine.every((q) => q.reason === 'INVALID_RESPONSE_ID' && q.ref === null));
  assert.deepEqual(plan.operations, []);
});

test('a consent id that appears under two different responses quarantines both, keeps their restrictive suppression, and plans no history', () => {
  const plan = planSurveyCrosswalk(bundle({
    responses: [response(1), response(2), response(3)],
    consents: [consent(1, 'followup', true, { id: 17 }), consent(2, 'followup', true, { id: 17 }), consent(3, 'followup', true, { id: 18 })],
    suppressions: [{ phone: response(2).phone, reason: 'r', source: 'optout_page', ts: 1 }],
  }));
  assert.deepEqual(quarantined(plan, 'response-1'), ['DUPLICATE_CONSENT_ID']); assert.deepEqual(quarantined(plan, 'response-2'), ['DUPLICATE_CONSENT_ID']);
  assert.equal(plan.operations.filter((o) => o.key === 'sv:consent-17').length, 0, 'the shared id is never planned');
  assert.deepEqual(ops(plan, 'response-2').map((o) => o.type), ['ENSURE_PROSPECT', 'SUPPRESS']);
  assert.equal(ops(plan, 'response-3', 'CONSENT').length, 1, 'an unrelated response still plans');
});

test('two responses sharing one phone are ambiguous identities: both are held back, never merged, and the next action is review', () => {
  const plan = planSurveyCrosswalk(bundle({
    responses: [response(1, { phone: SECRET_PHONE }), response(2, { phone: SECRET_PHONE }), response(3, { phone: OTHER_PHONE }), response(4, { phone: '' }), response(5, { phone: null })],
    consents: [consent(1, 'followup', true), consent(2, 'followup', true), consent(3, 'followup', true), consent(4, 'followup', true), consent(5, 'marketing', true)],
  }));
  assert.deepEqual(quarantined(plan, 'response-1'), ['AMBIGUOUS_IDENTITY']); assert.deepEqual(quarantined(plan, 'response-2'), ['AMBIGUOUS_IDENTITY']);
  assert.equal(ops(plan, 'response-1').length + ops(plan, 'response-2').length, 0);
  for (const ref of ['response-3', 'response-4', 'response-5']) assert.equal(ops(plan, ref, 'ENSURE_PROSPECT').length, 1, `${ref} is not ambiguous: blank phones never group`);
  assert.equal(plan.nextActions['response-1'], 'REVIEW_AMBIGUOUS_IDENTITY'); assert.equal(plan.nextActions['response-2'], 'REVIEW_AMBIGUOUS_IDENTITY');
  assert.doesNotMatch(JSON.stringify(plan), /0200000\d+/);
});

test('a response whose contact changed since the earlier snapshot is quarantined and marked for re-verification', () => {
  const plan = planSurveyCrosswalk(bundle({
    responses: [response(1, { phone: '0200000077' }), response(2)], consents: [consent(1, 'followup', true), consent(2, 'followup', true)],
    previousResponses: [{ id: 1, phone: SECRET_PHONE }, { id: 2, phone: response(2).phone }],
  }));
  assert.deepEqual(quarantined(plan, 'response-1'), ['CONTACT_CHANGED']);
  assert.equal(plan.nextActions['response-1'], 'REVERIFY_CHANGED_CONTACT');
  assert.equal(ops(plan, 'response-2', 'CONSENT').length, 1);
  assert.doesNotMatch(JSON.stringify(plan), /0200000\d+/);
});

test('suppression only ever restricts: it reaches every response with that phone, including held-back ones, and unknown sources still suppress', () => {
  const plan = planSurveyCrosswalk(bundle({
    responses: [response(1, { phone: SECRET_PHONE }), response(2, { phone: SECRET_PHONE }), response(3, { phone: OTHER_PHONE }), response(4)],
    consents: [consent(1, 'followup', true), consent(3, 'followup', true), consent(4, 'followup', true)],
    suppressions: [{ phone: SECRET_PHONE, reason: 'withdrawn by the person', source: 'optout_page', ts: 5 }, { phone: OTHER_PHONE, reason: 'x', source: 'mystery', ts: 6 }],
  }));
  for (const ref of ['response-1', 'response-2']) assert.deepEqual(ops(plan, ref).map((o) => o.type), ['ENSURE_PROSPECT', 'SUPPRESS'], `${ref}: ambiguous and suppressed -> suppression only, no consent history`);
  assert.equal(ops(plan, 'response-1', 'SUPPRESS')[0].reason, 'OPT_OUT');
  assert.equal(ops(plan, 'response-3', 'SUPPRESS')[0].reason, 'STAFF');
  assert.ok(plan.notes.some((n) => n.code === 'SUPPRESSION_SOURCE_UNRECOGNISED'));
  assert.equal(plan.nextActions['response-1'], 'NONE_SUPPRESSED'); assert.equal(plan.nextActions['response-3'], 'NONE_SUPPRESSED');
  assert.equal(ops(plan, 'response-4', 'SUPPRESS').length, 0);
  assert.doesNotMatch(JSON.stringify(plan), /0200000\d+/);
});

test('an admin suppression maps to staff; every other response waits for contact verification the survey cannot supply', () => {
  const plan = planSurveyCrosswalk(bundle({ responses: [response(1), response(2)], consents: [consent(2, 'followup', true)], suppressions: [{ phone: response(1).phone, reason: 'added by admin', source: 'admin', ts: 1 }] }));
  assert.equal(ops(plan, 'response-1', 'SUPPRESS')[0].reason, 'STAFF');
  assert.equal(plan.nextActions['response-2'], 'AWAIT_CONTACT_VERIFICATION');
});

test('only a synthetic batch is marked importable: real-looking or unflagged batches are not', () => {
  assert.equal(planSurveyCrosswalk(bundle()).synthetic, true);
  assert.equal(planSurveyCrosswalk(bundle({ synthetic: false })).synthetic, false);
  assert.equal(planSurveyCrosswalk(bundle({ batchId: 'prod-2027-01' })).synthetic, false);
  assert.equal(planSurveyCrosswalk(bundle({ batchId: 'synthetic-' + 'x'.repeat(300) })).synthetic, false);
  assert.throws(() => planSurveyCrosswalk({ responses: [], consents: [] }), /BATCH_INVALID/);
  assert.throws(() => planSurveyCrosswalk(null), /BATCH_INVALID/);
});
