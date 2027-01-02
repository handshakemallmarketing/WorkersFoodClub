// WFC-CONS-006 E2 (#223): the survey-to-canonical crosswalk APPLIER on real PostgreSQL, with synthetic rows only.
// Written first: before lib/survey-crosswalk-db.js exists every case fails. No live D1, no real data, no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { startHarness } from './club-harness.mjs';
import * as acq from '../../lib/prospect-identity-db.js';
import { planSurveyCrosswalk } from '../../lib/survey-crosswalk.js';
import { applySurveyCrosswalk, pgTransaction } from '../../lib/survey-crosswalk-db.js';

const h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
test.after(async () => { await h.close(); });
const sql = async (strings, ...values) => (await h.db.query(strings.reduce((a, s, i) => a + '$' + i + s), values)).rows;
const q = (text, params = []) => h.db.query(text, params);
const refuses = (p, re) => assert.rejects(p, (e) => re.test(e.message));
const transaction = pgTransaction(h.db);
const apply = (plan, opts = {}) => applySurveyCrosswalk(plan, { transaction, ...opts });

await h.membership(1);   // m1/p1 active: the guest prospect in the linkage case is linked to it

const FOLLOWUP = 'Contact me about the groceries and household items and quantities I said I need, and about specific offers that match them.';
const MARKETING = 'Send me ongoing offers and news from WorkersFoodClub.';
const C2_TEXT = 'Synthetic historical c2 wording that must never be read as c3.';
const PHONES = ['0244000001', '0244000002', '0244000003', '0244000004'], NAME = 'Synthetic Respondent';
let rid = 100, cid = 1000, batch = 0;
const newBatch = () => `synthetic-e2-${++batch}`;
const response = (id, extra = {}) => ({ id, phone: PHONES[id % PHONES.length] + String(id), name: `${NAME} ${id}`, status: 'approved', campaign_id: 'synthetic', ...extra });
const consent = (response_id, purpose, granted, extra = {}) => {
  const id = extra.id ?? ++cid;
  return { id, response_id, purpose, granted: granted ? 1 : 0, wording_version: 'c3', wording_text: purpose === 'followup' ? FOLLOWUP : purpose === 'marketing' ? MARKETING : 'synthetic text', channels: granted ? '["whatsapp"]' : '[]', source: 'survey', ts: id, ...extra };
};
const run = (rows, id = newBatch()) => planSurveyCrosswalk({ batchId: id, synthetic: true, suppressions: [], ...rows });
const tables = ['acq_prospect', 'acq_prospect_verification', 'acq_identity_link', 'acq_consent_event', 'acq_suppression', 'acq_audit_event'];
const counts = async () => Object.fromEntries(await Promise.all(tables.map(async (t) => [t, (await q(`SELECT count(*)::int AS c FROM ${t}`)).rows[0].c])));
const footprint = async () => (await q(`SELECT (SELECT count(*) FROM application_participant)::int AS participants,(SELECT count(*) FROM application_membership)::int AS memberships,(SELECT count(*) FROM application_authority_grant)::int AS grants,(SELECT count(*) FROM application_identity_binding)::int AS bindings,(SELECT count(*) FROM preview_member_commitment)::int AS commitments,(SELECT count(*) FROM electronic_payment_evidence)::int AS evidence`)).rows[0];
const prospectOf = async (id) => (await q(`SELECT prospect_id FROM acq_prospect WHERE source_system='survey_d1' AND source_ref=$1`, [`response-${id}`])).rows[0]?.prospect_id ?? null;
const events = async (pid) => (await q(`SELECT purpose,sequence::int AS sequence,granted,wording_version,wording_text,channels,source,idempotency_key FROM acq_consent_event WHERE prospect_id=$1 ORDER BY purpose,sequence`, [pid])).rows;

test('applying a synthetic batch writes prospects and exact consent history, and changes no member, authority, order or payment record', async () => {
  const a = ++rid, b = ++rid, before = await footprint();
  const plan = run({ responses: [response(a), response(b)], consents: [
    consent(a, 'followup', true, { wording_version: 'c2', wording_text: C2_TEXT }), consent(a, 'marketing', true, { channels: '["sms","whatsapp"]' }),
    consent(b, 'followup', true), consent(b, 'followup', false, { source: 'optout_page', wording_text: 'Withdrawn at the opt-out page' }),
  ] });
  const res = await apply(plan);
  assert.equal(res.batchId, plan.batchId);
  const pa = await prospectOf(a), pb = await prospectOf(b);
  assert.ok(pa && pb && pa !== pb, 'one distinct prospect per response');
  assert.deepEqual((await events(pa)).map((e) => [e.purpose, e.sequence, e.granted, e.wording_version, e.source]), [['followup', 1, true, 'c2', 'survey'], ['marketing', 1, true, 'c3', 'survey']]);
  assert.equal((await events(pa))[0].wording_text, C2_TEXT, 'c2 wording is kept exactly');
  assert.deepEqual((await events(pa))[1].channels, ['sms', 'whatsapp']);
  assert.deepEqual((await events(pb)).map((e) => [e.sequence, e.granted, e.source]), [[1, true, 'survey'], [2, false, 'optout_page']]);
  assert.deepEqual(await footprint(), before, 'no participant, membership, grant, binding, commitment or payment evidence row changed');
});

test('no phone number or name ever reaches PostgreSQL: prospects, events, keys, actors and the audit log are clean', async () => {
  const a = ++rid, b = ++rid;
  const rows = { responses: [response(a), response(b)], consents: [consent(a, 'followup', true), consent(b, 'marketing', true)], suppressions: [{ phone: response(b).phone, reason: 'withdrawn by the person', source: 'optout_page', ts: 5 }] };
  await apply(run(rows));
  const dump = (await Promise.all(tables.map(async (t) => (await q(`SELECT row_to_json(x)::text AS j FROM ${t} x`)).rows.map((r) => r.j).join('\n')))).join('\n');
  for (const r of rows.responses) { assert.ok(!dump.includes(r.phone), 'phone absent'); assert.ok(!dump.includes(r.name), 'name absent'); }
  assert.doesNotMatch(dump, /0244000\d/);
});

test('replaying the same export is a no-op: no new row, no new sequence, no new audit event', async () => {
  const a = ++rid, b = ++rid;
  const rows = { responses: [response(a), response(b)], consents: [consent(a, 'followup', true), consent(a, 'followup', false, { source: 'admin', wording_version: 'c1', wording_text: 'x' }), consent(b, 'marketing', true)], suppressions: [{ phone: response(b).phone, reason: 'r', source: 'admin', ts: 2 }] };
  await apply(run(rows, 'synthetic-replay-1'));
  const before = await counts();
  const again = await apply(run(rows, 'synthetic-replay-2'));
  assert.deepEqual(await counts(), before);
  assert.ok(Object.values(again.responses).every((r) => r.created === 0), 'every operation replayed');
  assert.deepEqual((await events(await prospectOf(a))).map((e) => [e.sequence, e.granted, e.source]), [[1, true, 'survey'], [2, false, 'backoffice_withdrawal']]);
});

test('an export that is a strict extension of an earlier one adds only the new rows, in order', async () => {
  const a = ++rid, c1 = ++cid, c2 = ++cid;
  await apply(run({ responses: [response(a)], consents: [consent(a, 'followup', true, { id: c1 })] }));
  await apply(run({ responses: [response(a)], consents: [consent(a, 'followup', true, { id: c1 }), consent(a, 'followup', false, { id: c2, source: 'optout_page' })] }));
  assert.deepEqual((await events(await prospectOf(a))).map((e) => [e.sequence, e.granted]), [[1, true], [2, false]]);
});

test('a source row that changed since it was imported is refused for that response; the stored history is untouched', async () => {
  const a = ++rid, b = ++rid, c = ++cid, cb = ++cid;
  await apply(run({ responses: [response(a), response(b)], consents: [consent(a, 'followup', true, { id: c }), consent(b, 'followup', true, { id: cb })] }));
  const pa = await prospectOf(a), before = await events(pa);
  const res = await apply(run({ responses: [response(a), response(b)], consents: [consent(a, 'followup', false, { id: c, source: 'optout_page' }), consent(b, 'followup', true, { id: cb })] }));
  assert.equal(res.responses[`response-${a}`].status, 'QUARANTINED'); assert.equal(res.responses[`response-${a}`].reason, 'SOURCE_ROW_CHANGED');
  assert.equal(res.responses[`response-${b}`].status, 'APPLIED');
  assert.deepEqual(await events(pa), before);
});

test('canonical history that does not match the export (out of order, or extra rows) is refused before anything is written', async () => {
  const a = ++rid, c4 = ++cid, c5 = ++cid;
  const pid = (await acq.ensureProspect(sql, { system: 'survey_d1', ref: `response-${a}`, actor: 'test' })).prospectId;
  await acq.recordConsent(sql, { prospectId: pid, purpose: 'followup', granted: true, wordingVersion: 'c3', wordingText: FOLLOWUP, channels: ['whatsapp'], source: 'survey', idempotencyKey: `sv:consent-${c5}`, actor: 'test' });
  const before = await counts();
  const res = await apply(run({ responses: [response(a)], consents: [consent(a, 'followup', true, { id: c4 }), consent(a, 'followup', true, { id: c5 })] }));
  assert.equal(res.responses[`response-${a}`].status, 'QUARANTINED'); assert.equal(res.responses[`response-${a}`].reason, 'CANONICAL_HISTORY_DIVERGED');
  assert.deepEqual(await counts(), before);
});

test('a withdrawn purpose stays withdrawn: the opt-out row wins, suppression blocks contact, and a later stale grant cannot revive it', async () => {
  const a = ++rid;
  const rows = { responses: [response(a)], consents: [consent(a, 'followup', true), consent(a, 'followup', false, { source: 'optout_page', wording_text: 'Withdrawn at the opt-out page' }), consent(a, 'marketing', true)], suppressions: [{ phone: response(a).phone, reason: 'withdrawn by the person', source: 'optout_page', ts: 9 }] };
  await apply(run(rows));
  const snap = await acq.loadSnapshot(sql, await prospectOf(a));
  assert.equal(snap.suppressed, true);
  assert.equal(snap.events.filter((e) => e.purpose === 'followup').at(-1).granted, false);
  for (const purpose of ['followup', 'marketing']) for (const channel of ['whatsapp', 'sms', 'call']) {
    assert.equal((await acq.evaluateProspect(sql, { prospectId: snap.prospectId, purpose, channel, readerAuthorized: true })).permission, false, `${purpose}/${channel}`);
  }
});

test('survey respondents can never be verified, linked or given contact permission, even with a complete c3 grant on every channel', async () => {
  const a = ++rid, before = await footprint();
  const ch = '["whatsapp","sms","call"]';
  await apply(run({ responses: [response(a)], consents: [consent(a, 'followup', true, { channels: ch }), consent(a, 'marketing', true, { channels: ch })] }));
  const pid = await prospectOf(a);
  await refuses(acq.recordVerification(sql, { prospectId: pid, evidenceRef: 'anything', actor: 't' }), /SURVEY_VERIFICATION_UNAVAILABLE/);
  await refuses(acq.linkProspect(sql, { prospectId: pid, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: 'review:1', actor: 't' }), /NOT_VERIFIED|VERIFICATION/);
  for (const purpose of ['followup', 'marketing']) for (const channel of ['whatsapp', 'sms', 'call']) {
    const ev = await acq.evaluateProspect(sql, { prospectId: pid, purpose, channel, readerAuthorized: true });
    assert.equal(ev.permission, false); assert.notEqual(ev.relationship.status, 'CONFIRMED_RELATIONSHIP'); assert.equal(ev.relationship.householdMembershipId, null); assert.equal(ev.state, 'RECORDED');
  }
  assert.deepEqual(await footprint(), before);
});

test('survey_admin and airtime agreements are not outreach permission: they create no consent event and no permission', async () => {
  const a = ++rid;
  const plan = run({ responses: [response(a)], consents: [consent(a, 'survey_admin', true, { channels: '[]' }), consent(a, 'airtime', true, { channels: '[]' })] });
  const res = await apply(plan);
  assert.equal(res.skipped.length, 2);
  const pid = await prospectOf(a);
  assert.deepEqual(await events(pid), []);
  assert.equal((await acq.evaluateProspect(sql, { prospectId: pid, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true })).permission, false);
});

test('ambiguous identities are held back, never merged, and get no consent history; a suppressed ambiguous phone still suppresses both', async () => {
  const a = ++rid, b = ++rid, c = ++rid, shared = '0244999000';
  const plan = run({ responses: [response(a, { phone: shared }), response(b, { phone: shared }), response(c, { phone: '0244999111' })], consents: [consent(a, 'followup', true), consent(b, 'followup', true), consent(c, 'followup', true)] });
  const before = await counts();
  const res = await apply(plan);
  assert.equal(await prospectOf(a), null); assert.equal(await prospectOf(b), null);
  assert.ok(await prospectOf(c));
  assert.equal(res.nextActions[`response-${a}`], 'REVIEW_AMBIGUOUS_IDENTITY');
  assert.equal(res.quarantine.filter((x) => x.reason === 'AMBIGUOUS_IDENTITY').length, 2);
  assert.equal((await counts()).acq_prospect, before.acq_prospect + 1);
  const d = ++rid, e = ++rid, shared2 = '0244999222';
  await apply(run({ responses: [response(d, { phone: shared2 }), response(e, { phone: shared2 })], consents: [consent(d, 'followup', true)], suppressions: [{ phone: shared2, reason: 'r', source: 'optout_page', ts: 1 }] }));
  for (const id of [d, e]) {
    const snap = await acq.loadSnapshot(sql, await prospectOf(id));
    assert.equal(snap.suppressed, true); assert.deepEqual(snap.events, [], 'suppression only, no consent history imported');
  }
});

test('a response quarantined after it was imported still gets the restrictive suppression, and its stored history is kept as it was', async () => {
  const a = ++rid, b = ++rid, shared = '0244888000', ca = ++cid;
  await apply(run({ responses: [response(a, { phone: '0244888111' })], consents: [consent(a, 'followup', true, { id: ca })] }));
  const pid = await prospectOf(a), before = await events(pid);
  assert.equal((await acq.loadSnapshot(sql, pid)).suppressed, false);
  // later export: the phone is now shared with another response (ambiguous) and the person has opted out
  const res = await apply(run({ responses: [response(a, { phone: shared }), response(b, { phone: shared })], consents: [consent(a, 'followup', true, { id: ca })], suppressions: [{ phone: shared, reason: 'r', source: 'optout_page', ts: 1 }] }));
  assert.equal((await acq.loadSnapshot(sql, pid)).suppressed, true, 'suppression applied even though the response is held back');
  assert.deepEqual(await events(pid), before, 'stored consent history is kept exactly');
  assert.equal(res.nextActions[`response-${a}`], 'NONE_SUPPRESSED');
  assert.equal((await acq.evaluateProspect(sql, { prospectId: pid, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true })).permission, false);
});

const latest = (evs, purpose) => evs.filter((e) => e.purpose === purpose).at(-1);

test('when the stored history diverges but the export carries a later withdrawal, the withdrawal is still applied after the stored rows, so a stored grant cannot stay the latest word', async () => {
  const a = ++rid, g1 = ++cid, g1b = ++cid, w = ++cid;
  await apply(run({ responses: [response(a)], consents: [consent(a, 'followup', true, { id: g1 })] }));
  const pid = await prospectOf(a), before = await events(pid);
  assert.equal(latest(before, 'followup').granted, true);
  const res = await apply(run({ responses: [response(a)], consents: [consent(a, 'followup', true, { id: g1b }), consent(a, 'followup', false, { id: w, source: 'optout_page', wording_text: 'Withdrawn at the opt-out page', channels: '[]' })] }));
  const r = res.responses[`response-${a}`];
  assert.equal(r.status, 'QUARANTINED'); assert.equal(r.reason, 'CANONICAL_HISTORY_DIVERGED'); assert.deepEqual(r.restricted, ['followup']);
  const after = await events(pid);
  assert.deepEqual(after.slice(0, before.length), before, 'stored rows are kept exactly, in order');
  assert.equal(after.length, before.length + 1); assert.equal(latest(after, 'followup').granted, false); assert.equal(latest(after, 'followup').idempotency_key, `sv:consent-${w}`);
  assert.equal((await acq.evaluateProspect(sql, { prospectId: pid, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true })).permission, false);
  // replaying the same export changes nothing further
  const again = await counts(); await apply(run({ responses: [response(a)], consents: [consent(a, 'followup', true, { id: g1b }), consent(a, 'followup', false, { id: w, source: 'optout_page', wording_text: 'Withdrawn at the opt-out page', channels: '[]' })] }));
  assert.deepEqual(await counts(), again);
});

test('a diverged history is never made more permissive: a later grant in the export is not applied, and an admin withdrawal is applied as the staff withdrawal', async () => {
  const a = ++rid, b = ++rid, ga = ++cid, gb = ++cid, ga2 = ++cid, gb2 = ++cid, wb = ++cid;
  await apply(run({ responses: [response(a), response(b)], consents: [consent(a, 'followup', false, { id: ga, source: 'optout_page', wording_text: 'Withdrawn at the opt-out page', channels: '[]' }), consent(b, 'marketing', true, { id: gb })] }));
  const pa = await prospectOf(a), pb = await prospectOf(b), beforeA = await events(pa), beforeB = await events(pb);
  const res = await apply(run({ responses: [response(a), response(b)], consents: [
    consent(a, 'followup', false, { id: ga2, source: 'optout_page', wording_text: 'Withdrawn at the opt-out page', channels: '[]' }), consent(a, 'followup', true, { id: ++cid }),   // a: diverged, ends in a grant
    consent(b, 'marketing', true, { id: gb2 }), consent(b, 'marketing', false, { id: wb, source: 'admin', wording_text: 'x', channels: '[]' })] }));
  assert.equal(res.responses[`response-${a}`].reason, 'CANONICAL_HISTORY_DIVERGED'); assert.equal(res.responses[`response-${b}`].reason, 'CANONICAL_HISTORY_DIVERGED');
  assert.deepEqual(await events(pa), beforeA, 'a response whose export ends in a grant gets nothing appended');
  assert.deepEqual(res.responses[`response-${a}`].restricted ?? [], []);
  const afterB = await events(pb);
  assert.deepEqual(afterB.slice(0, beforeB.length), beforeB); assert.equal(latest(afterB, 'marketing').granted, false);
  assert.equal(latest(afterB, 'marketing').wording_text, 'Withdrawal recorded by staff'); assert.deepEqual(res.responses[`response-${b}`].restricted, ['marketing']);
});

test('no restrictive row is added when the stored latest word is already a non-grant, or when the withdrawal key is already stored with other content', async () => {
  const a = ++rid, b = ++rid, ga = ++cid, wa = ++cid, gb = ++cid, wb = ++cid;
  await apply(run({ responses: [response(a), response(b)], consents: [consent(a, 'followup', true, { id: ga }), consent(a, 'followup', false, { id: wa, source: 'optout_page', wording_text: 'Withdrawn at the opt-out page', channels: '[]' }), consent(b, 'followup', true, { id: gb })] }));
  const pa = await prospectOf(a), pb = await prospectOf(b), beforeA = await events(pa);
  // a: export drops the grant's key but still ends in the same withdrawal
  const r1 = await apply(run({ responses: [response(a)], consents: [consent(a, 'followup', true, { id: ++cid }), consent(a, 'followup', false, { id: wa, source: 'optout_page', wording_text: 'Withdrawn at the opt-out page', channels: '[]' })] }));
  assert.equal(r1.responses[`response-${a}`].reason, 'CANONICAL_HISTORY_DIVERGED'); assert.deepEqual(await events(pa), beforeA);
  // b: the withdrawal key was stored earlier as a grant: the applier must not throw on the idempotency conflict and must not overwrite it
  await acq.recordConsent(sql, { prospectId: pb, purpose: 'marketing', granted: true, wordingVersion: 'c3', wordingText: MARKETING, channels: ['whatsapp'], source: 'survey', idempotencyKey: `sv:consent-${wb}`, actor: 'test' });
  const beforeB = await events(pb);
  const r2 = await apply(run({ responses: [response(b)], consents: [consent(b, 'marketing', true, { id: ++cid }), consent(b, 'marketing', false, { id: wb, source: 'optout_page', wording_text: 'Withdrawn at the opt-out page', channels: '[]' })] }));
  assert.equal(r2.responses[`response-${b}`].status, 'QUARANTINED'); assert.deepEqual(await events(pb), beforeB);
  assert.equal((await acq.evaluateProspect(sql, { prospectId: pb, purpose: 'marketing', channel: 'whatsapp', readerAuthorized: true })).permission, false, 'survey respondents are never verified, so stored grants never become permission');
});

test('a source row whose purpose changed between exports is quarantined without an idempotency conflict: keys are per prospect, not per purpose, and the suppression still lands', async () => {
  const a = ++rid, c17 = ++cid, c18 = ++cid, phone = '0244777111';
  await apply(run({ responses: [response(a, { phone })], consents: [consent(a, 'followup', true, { id: c17 }), consent(a, 'marketing', true, { id: c18 })] }));
  const pid = await prospectOf(a), before = await events(pid);
  const res = await apply(run({
    responses: [response(a, { phone })],
    consents: [consent(a, 'marketing', false, { id: c17, source: 'optout_page', wording_text: 'Withdrawn at the opt-out page', channels: '[]' })],
    suppressions: [{ phone, reason: 'r', source: 'optout_page', ts: 1 }],
  }));
  const r = res.responses[`response-${a}`];
  assert.equal(r.status, 'QUARANTINED'); assert.equal(r.reason, 'CANONICAL_HISTORY_DIVERGED'); assert.deepEqual(r.restricted, []);
  assert.deepEqual(await events(pid), before, 'stored rows are kept exactly');
  assert.equal((await acq.loadSnapshot(sql, pid)).suppressed, true, 'the suppression was not rolled back');
});

test('hostile source text never reaches PostgreSQL: wording with contact data is held back whole, an odd suppression source is not stored, and the suppression still lands', async () => {
  const a = ++rid, b = ++rid, ca = ++cid, cb = ++cid, PHONE = '0244765432', NAME_1 = 'Hostile Person One', NAME_2 = 'Hostile Person Two';
  const res = await apply(run({
    responses: [response(a, { phone: PHONE, name: NAME_1 }), response(b, { phone: '0244765999', name: NAME_2 })],
    consents: [consent(a, 'followup', true, { id: ca, wording_text: `${FOLLOWUP} ${PHONE} ${NAME_2}` }), consent(b, 'followup', true, { id: cb })],
    suppressions: [{ phone: PHONE, reason: NAME_1, source: `${PHONE} ${NAME_1}`, ts: 1 }],
  }));
  assert.equal((await acq.loadSnapshot(sql, await prospectOf(a))).suppressed, true);
  assert.deepEqual(await events(await prospectOf(a)), [], 'the response with contact data in its wording gets no consent history');
  assert.equal((await events(await prospectOf(b))).length, 1, 'an unrelated response still imports');
  assert.ok(res.quarantine.some((q) => q.ref === `response-${a}` && q.reason === 'WORDING_TEXT_CONTAINS_CONTACT_DATA'));
  const dump = JSON.stringify([
    (await q('SELECT * FROM acq_prospect')).rows, (await q('SELECT * FROM acq_consent_event')).rows, (await q('SELECT * FROM acq_suppression')).rows, (await q('SELECT * FROM acq_audit_event')).rows,
  ]);
  for (const secret of [PHONE, '0244765999', NAME_1, NAME_2]) assert.equal(dump.includes(secret), false, secret);
});

test('plans that were altered, rebuilt or wrapped after issuance are refused before anything is read or written', async () => {
  const a = ++rid, before = await counts(), plan = run({ responses: [response(a)], consents: [consent(a, 'followup', true)] });
  assert.throws(() => { plan.operations[1].granted = false; }, TypeError);
  for (const forged of [structuredClone(plan), JSON.parse(JSON.stringify(plan)), Object.create(plan), new Proxy(plan, {}), { ...plan, operations: [...plan.operations, { type: 'SUPPRESS', ref: `response-${a}`, reason: 'STAFF', key: 'x' }] }]) {
    await refuses(apply(forged), /IMPORT_NOT_AUTHORIZED/);
  }
  assert.deepEqual(await counts(), before);
  await apply(plan);   // the untouched plan still applies
  assert.ok((await counts()).acq_consent_event > before.acq_consent_event);
});

test('a valid response whose later export has no contact history (truncated, or only skipped purposes) is refused as diverged; suppression still applies', async () => {
  const a = ++rid, b = ++rid, ca = ++cid, cb = ++cid;
  await apply(run({ responses: [response(a), response(b)], consents: [consent(a, 'followup', true, { id: ca }), consent(b, 'marketing', true, { id: cb })] }));
  const pa = await prospectOf(a), pb = await prospectOf(b), beforeA = await events(pa), beforeB = await events(pb);
  const res = await apply(run({
    responses: [response(a), response(b)],
    consents: [consent(b, 'airtime', true, { channels: '[]' })],                                   // a: no rows at all; b: only a skipped purpose
    suppressions: [{ phone: response(b).phone, reason: 'r', source: 'optout_page', ts: 1 }],
  }));
  for (const id of [a, b]) { assert.equal(res.responses[`response-${id}`].status, 'QUARANTINED'); assert.equal(res.responses[`response-${id}`].reason, 'CANONICAL_HISTORY_DIVERGED'); }
  assert.deepEqual(await events(pa), beforeA); assert.deepEqual(await events(pb), beforeB);
  assert.equal((await acq.loadSnapshot(sql, pb)).suppressed, true, 'the restrictive suppression still applied');
  assert.equal((await acq.loadSnapshot(sql, pa)).suppressed, false);
});

test('a changed contact is held back for re-verification and leaves no new history', async () => {
  const a = ++rid, before = await counts();
  const res = await apply(run({ responses: [response(a, { phone: '0244555000' })], consents: [consent(a, 'followup', true)], previousResponses: [{ id: a, phone: '0244555999' }] }));
  assert.deepEqual(res.quarantine.map((x) => x.reason), ['CONTACT_CHANGED']); assert.equal(res.nextActions[`response-${a}`], 'REVERIFY_CHANGED_CONTACT');
  assert.deepEqual(await counts(), before);
});

test('suppression reaches a respondent who never submitted a withdrawal row, restricts only, and reasons map to the canonical enum', async () => {
  const a = ++rid, b = ++rid;
  await apply(run({ responses: [response(a), response(b)], consents: [consent(a, 'followup', true), consent(b, 'followup', true)], suppressions: [{ phone: response(a).phone, reason: 'r', source: 'optout_page', ts: 1 }, { phone: response(b).phone, reason: 'r', source: 'admin', ts: 2 }] }));
  const reasons = (await q(`SELECT p.source_ref, s.reason FROM acq_suppression s JOIN acq_prospect p USING(prospect_id) WHERE p.source_ref = ANY($1) ORDER BY 1`, [[`response-${a}`, `response-${b}`]])).rows.map((r) => r.reason);
  assert.deepEqual(reasons, [`OPT_OUT`, `STAFF`]);
});

test('a guest prospect that is verified and linked to a member is untouched by the crosswalk, and a survey response cannot inherit its link or verification', async () => {
  const lead = 'lead-e2-1', a = ++rid;
  await q(`INSERT INTO guest_intent_lead(lead_id,phone_normalized,name,verified_at) VALUES($1,'+233000099001','Synthetic Guest','2026-12-31T12:01:00Z')`, [lead]);
  await q(`INSERT INTO guest_intent_challenge(challenge_id,lead_id,code_hash,state,created_at,expires_at) VALUES('ch-e2-1',$1,'h','USED','2026-12-31T12:00:00Z','2026-12-31T12:05:00Z')`, [lead]);
  const g = (await acq.ensureProspect(sql, { system: 'guest_intent', ref: lead, actor: 'test' })).prospectId;
  await acq.recordVerification(sql, { prospectId: g, evidenceRef: 'ch-e2-1', actor: 'test' });
  const link = await acq.linkProspect(sql, { prospectId: g, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: 'review:e2', actor: 'test' });
  const guestBefore = JSON.stringify(await acq.loadSnapshot(sql, g));
  await apply(run({ responses: [response(a)], consents: [consent(a, 'followup', true)] }));
  assert.equal(JSON.stringify(await acq.loadSnapshot(sql, g)), guestBefore, 'the guest prospect, its verification and its link did not change');
  const guestEval = await acq.evaluateProspect(sql, { prospectId: g, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true });
  assert.equal(guestEval.relationship.status, 'CONFIRMED_RELATIONSHIP'); assert.equal(guestEval.relationship.householdMembershipId, 'm1'); assert.ok(link.linkId);
  const survey = await acq.evaluateProspect(sql, { prospectId: await prospectOf(a), purpose: 'followup', channel: 'whatsapp', readerAuthorized: true });
  assert.notEqual(survey.relationship.status, 'CONFIRMED_RELATIONSHIP'); assert.equal(survey.state, 'RECORDED');
});

test('concurrent importers of one export converge on one history with contiguous sequences', async () => {
  const a = ++rid, b = ++rid;
  const rows = { responses: [response(a), response(b)], consents: [consent(a, 'followup', true), consent(a, 'followup', false, { source: 'optout_page' }), consent(a, 'marketing', true), consent(b, 'followup', true)], suppressions: [{ phone: response(b).phone, reason: 'r', source: 'optout_page', ts: 1 }] };
  await Promise.all([1, 2, 3, 4, 5, 6].map((n) => apply(run(rows, `synthetic-concurrent-${n}`))));
  for (const id of [a, b]) {
    const ev = await events(await prospectOf(id));
    for (const purpose of ['followup', 'marketing']) assert.deepEqual(ev.filter((e) => e.purpose === purpose).map((e) => e.sequence), ev.filter((e) => e.purpose === purpose).map((_, i) => i + 1));
  }
  assert.equal((await events(await prospectOf(a))).length, 3); assert.equal((await events(await prospectOf(b))).length, 1);
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_prospect WHERE source_ref = ANY($1)`, [[`response-${a}`, `response-${b}`]])).rows[0].c, 2);
});

test('an import that is not an authorized synthetic batch is refused before anything is read or written', async () => {
  const a = ++rid, rows = { responses: [response(a)], consents: [consent(a, 'followup', true)] }, before = await counts();
  await refuses(apply(planSurveyCrosswalk({ batchId: 'prod-2027-01', synthetic: true, ...rows })), /IMPORT_NOT_AUTHORIZED/);
  await refuses(apply(planSurveyCrosswalk({ batchId: 'synthetic-x', synthetic: false, ...rows })), /IMPORT_NOT_AUTHORIZED/);
  const real = planSurveyCrosswalk({ batchId: 'synthetic-forged', synthetic: true, ...rows });
  await refuses(apply({ ...real }), /IMPORT_NOT_AUTHORIZED/);            // a copy or hand-built plan was not issued by the planner
  await refuses(apply({ batchId: 'synthetic-1', synthetic: true, operations: [{ type: 'ENSURE_PROSPECT', ref: `response-${a}` }] }), /IMPORT_NOT_AUTHORIZED/);
  await refuses(apply(null), /IMPORT_NOT_AUTHORIZED/);
  assert.deepEqual(await counts(), before);
});

test('every canonical change made by the crosswalk is audited under the batch, without contact data', async () => {
  const a = ++rid, id = 'synthetic-audit-1';
  await apply(run({ responses: [response(a)], consents: [consent(a, 'followup', true)] }, id));
  const audit = (await q(`SELECT a.action, a.actor_id AS actor FROM acq_audit_event a JOIN acq_prospect p USING(prospect_id) WHERE p.source_ref=$1 ORDER BY a.audit_id`, [`response-${a}`])).rows;
  assert.deepEqual(audit.map((x) => x.action), ['PROSPECT_RECORDED', 'CONSENT_RECORDED']);
  assert.ok(audit.every((x) => x.actor === `survey-crosswalk:${id}`));
});

test('without a transaction executor the applier refuses, because validation and writes must be serialized per prospect', async () => {
  const a = ++rid, before = await counts();
  await refuses(applySurveyCrosswalk(run({ responses: [response(a)], consents: [consent(a, 'followup', true)] })), /TRANSACTION_REQUIRED/);
  assert.deepEqual(await counts(), before);
});

test('two exports with different non-prefix histories for one response are serialized: the stored order is never reversed and exactly one is refused', async () => {
  const a = ++rid, c1 = ++cid, c2 = ++cid;
  const A = run({ responses: [response(a)], consents: [consent(a, 'followup', true, { id: c1 }), consent(a, 'followup', false, { id: c2, source: 'optout_page' })] });
  const B = run({ responses: [response(a)], consents: [consent(a, 'followup', false, { id: c2, source: 'optout_page' })] });
  let bDone = false;
  // the first export stalls before its first consent write, so the second can finish first if nothing serializes them
  const slow = (inner) => async (strings, ...values) => {
    if (/acq_record_consent/.test(strings.join(''))) { const t = Date.now(); while (!bDone && Date.now() - t < 1500) await new Promise((r) => setTimeout(r, 25)); }
    return inner(strings, ...values);
  };
  const slowTx = (fn) => transaction((tx) => fn(slow(tx)));
  const [ra, rb] = await Promise.all([applySurveyCrosswalk(A, { transaction: slowTx }), apply(B).finally(() => { bDone = true; })]);
  const keys = (await events(await prospectOf(a))).map((e) => e.idempotency_key);
  assert.notDeepEqual(keys, [`sv:consent-${c2}`, `sv:consent-${c1}`], 'the withdrawal must never precede the grant it withdraws');
  assert.ok([[`sv:consent-${c2}`], [`sv:consent-${c1}`, `sv:consent-${c2}`]].some((ok) => JSON.stringify(ok) === JSON.stringify(keys)), `unexpected history ${keys}`);
  const statuses = [ra, rb].map((r) => r.responses[`response-${a}`].status).sort();
  assert.deepEqual(statuses, ['APPLIED', 'QUARANTINED']);
});

test('there is no import endpoint: no route is registered and no API file exists for the crosswalk', () => {
  const registry = JSON.parse(readFileSync(new URL('../../config/api-capabilities.json', import.meta.url), 'utf8'));
  assert.equal(registry.handlers.some((x) => /crosswalk|survey-import|import-survey/.test(x.path + x.source)), false);
  assert.equal(existsSync(new URL('../../api/survey-crosswalk.js', import.meta.url)), false);
});
