// WFC-CONS-006 E1 (#222): durable canonical prospect identity and purpose-specific consent, on real PostgreSQL with synthetic rows.
// Written first: before migration 043, the adapter and the API exist, every case below fails. Nothing here touches a live database.
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { startHarness } from './club-harness.mjs';
import { mintPreviewApiToken } from '../../lib/preview-api-auth.js';
import { OPERATOR_ADMIN_ACTOR_ID } from '../../lib/operator-tiers.js';
import { prospectSourceKey } from '../../lib/prospect-identity-policy.js';
import * as acq from '../../lib/prospect-identity-db.js';

const SECRET = 'q'.repeat(40);
process.env.PREVIEW_API_AUTH_SECRET = SECRET;
const h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
const savedDb = process.env.DATABASE_URL; process.env.DATABASE_URL = h.db.options.connectionString;
test.after(async () => { process.env.DATABASE_URL = savedDb; await h.close(); delete process.env.PREVIEW_API_AUTH_SECRET; });
const url = h.db.options.connectionString;
const sql = async (strings, ...values) => (await h.db.query(strings.reduce((a, s, i) => a + '$' + i + s), values)).rows;
const q = (text, params = []) => h.db.query(text, params);
const refuses = (p, re) => assert.rejects(p, (e) => re.test(e.message));

await h.membership(1); await h.membership(2); await h.participant(9);   // m1/p1, m2/p2 are active; p9 has no membership
await q(`INSERT INTO application_membership(membership_id,participant_id,state,established_at,eligibility_policy_version,eligibility_evidence_ids,ended_at) VALUES('m-ended','p9','ENDED',now()-interval '2 days','v1',ARRAY['ev'],now()-interval '1 day')`);

// ---- synthetic guest source rows (migration 040 tables) ----
let n = 0;
const T0 = '2026-12-31T12:00:00Z', T1 = '2026-12-31T12:01:00Z', T2 = '2026-12-31T12:05:00Z';
async function lead({ verified = true, challenges = [{ state: 'USED' }] } = {}) {
  const id = 'lead-' + (++n);
  await q(`INSERT INTO guest_intent_lead(lead_id,phone_normalized,name,verified_at) VALUES($1,$2,'Synthetic Person',$3)`, [id, '+2330000' + String(n).padStart(5, '0'), verified ? T1 : null]);
  let k = 0;
  for (const c of challenges) await q(`INSERT INTO guest_intent_challenge(challenge_id,lead_id,code_hash,state,created_at,expires_at) VALUES($1,$2,'h',$3,$4,$5)`, [`ch-${id}-${++k}`, id, c.state, c.created ?? T0, c.expires ?? T2]);
  return id;
}
const footprint = async () => (await q(`SELECT (SELECT count(*) FROM application_participant)::int AS participants,(SELECT count(*) FROM application_membership)::int AS memberships,(SELECT count(*) FROM application_authority_grant)::int AS grants,(SELECT count(*) FROM application_identity_binding)::int AS bindings,(SELECT count(*) FROM preview_member_commitment)::int AS commitments,(SELECT count(*) FROM electronic_payment_evidence)::int AS evidence`)).rows[0];
const prospect = async (leadId) => (await acq.ensureProspect(sql, { system: 'guest_intent', ref: leadId, actor: 'test' })).prospectId;
const WORDING = { followup: 'Contact me about the groceries and household items and quantities I said I need, and about specific offers that match them.', marketing: 'Send me ongoing offers and news from WorkersFoodClub.' };
const grant = (pid, key, extra = {}) => acq.recordConsent(sql, { prospectId: pid, purpose: 'followup', granted: true, wordingVersion: 'c3', wordingText: WORDING.followup, channels: ['whatsapp'], source: 'survey', idempotencyKey: key, actor: 'test', ...extra });

test('prospect identity is stable per source, distinct across sources, and creates no member, authority or commitment', async () => {
  const before = await footprint();
  const l = await lead();
  const a = await acq.ensureProspect(sql, { system: 'guest_intent', ref: l, actor: 'test' });
  const b = await acq.ensureProspect(sql, { system: 'guest_intent', ref: l, actor: 'test' });
  assert.equal(a.created, true); assert.equal(b.created, false); assert.equal(a.prospectId, b.prospectId);
  const s = await acq.ensureProspect(sql, { system: 'survey_d1', ref: l, actor: 'test' });
  assert.notEqual(s.prospectId, a.prospectId, 'the same reference in another source system is another prospect');
  assert.deepEqual(await footprint(), before, 'no participant, membership, grant, binding, commitment or payment row was created');
  const row = (await q(`SELECT * FROM acq_prospect WHERE prospect_id=$1`, [a.prospectId])).rows[0];
  assert.equal(row.economic_classification, 'NON_COMMITMENT');
  assert.equal(JSON.stringify(row).includes('+233'), false, 'no phone number is copied into the prospect');
});

test('source validation: unknown system, phone or email shaped reference, and a guest lead that does not exist are refused', async () => {
  await refuses(acq.ensureProspect(sql, { system: 'backoffice', ref: 'x', actor: 't' }), /PROSPECT_SOURCE_INVALID/);
  await refuses(acq.ensureProspect(sql, { system: 'guest_intent', ref: 'person@example.test', actor: 't' }), /PROSPECT_SOURCE_INVALID/);
  await refuses(acq.ensureProspect(sql, { system: 'guest_intent', ref: '+233000000001', actor: 't' }), /PROSPECT_SOURCE_INVALID/);
  await refuses(acq.ensureProspect(sql, { system: 'guest_intent', ref: 'lead-missing', actor: 't' }), /SOURCE_NOT_FOUND/);
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_prospect WHERE source_ref IN ('person@example.test','lead-missing')`)).rows[0].c, 0);
});

test('concurrent creation of the same source yields exactly one prospect', async () => {
  const l = await lead();
  const all = await Promise.all(Array.from({ length: 8 }, () => acq.ensureProspect(sql, { system: 'guest_intent', ref: l, actor: 't' })));
  assert.equal(new Set(all.map((x) => x.prospectId)).size, 1);
  assert.equal(all.filter((x) => x.created).length, 1);
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_prospect WHERE source_ref=$1`, [l])).rows[0].c, 1);
});

test('verification needs exactly one USED challenge of that lead covering the verified time; survey contacts cannot be verified here', async () => {
  const unverified = await lead({ verified: false });
  await refuses(acq.recordVerification(sql, { prospectId: await prospect(unverified), evidenceRef: `ch-${unverified}-1`, actor: 't' }), /NOT_VERIFIED/);
  const open = await lead({ challenges: [{ state: 'OPEN' }] });
  await refuses(acq.recordVerification(sql, { prospectId: await prospect(open), evidenceRef: `ch-${open}-1`, actor: 't' }), /NOT_VERIFIED/);
  const late = await lead({ challenges: [{ state: 'USED', created: '2026-12-31T12:02:00Z', expires: T2 }] });
  await refuses(acq.recordVerification(sql, { prospectId: await prospect(late), evidenceRef: `ch-${late}-1`, actor: 't' }), /NOT_VERIFIED/);
  const ambiguous = await lead({ challenges: [{ state: 'USED' }, { state: 'USED' }] });
  await refuses(acq.recordVerification(sql, { prospectId: await prospect(ambiguous), evidenceRef: `ch-${ambiguous}-1`, actor: 't' }), /AMBIGUOUS/);
  const other = await lead(); const mine = await lead({ verified: true, challenges: [] });
  await refuses(acq.recordVerification(sql, { prospectId: await prospect(mine), evidenceRef: `ch-${other}-1`, actor: 't' }), /NOT_VERIFIED/);
  const ok = await lead(); const p = await prospect(ok);
  const v1 = await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${ok}-1`, actor: 't' });
  const v2 = await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${ok}-1`, actor: 't' });
  assert.equal(v1.created, true); assert.equal(v2.created, false);
  const survey = await acq.ensureProspect(sql, { system: 'survey_d1', ref: 'resp-1', actor: 't' });
  await refuses(acq.recordVerification(sql, { prospectId: survey.prospectId, evidenceRef: 'anything', actor: 't' }), /SURVEY_VERIFICATION_UNAVAILABLE/);
});

test('direct SQL cannot insert a verification the function would refuse', async () => {
  const l = await lead({ verified: false }); const p = await prospect(l);
  await refuses(q(`INSERT INTO acq_prospect_verification(verification_id,prospect_id,evidence_kind,evidence_ref,recorded_by) VALUES('v-direct',$1,'GUEST_CHALLENGE',$2,'x')`, [p, `ch-${l}-1`]), /NOT_VERIFIED/);
});

test('consent events are append-only, per-purpose monotonic and replay-safe', async () => {
  const p = await prospect(await lead());
  const e1 = await grant(p, 'k1');
  const e1again = await grant(p, 'k1');
  assert.equal(e1.created, true); assert.equal(e1again.created, false); assert.equal(e1.eventId, e1again.eventId);
  const m = await grant(p, 'k2', { purpose: 'marketing', wordingText: WORDING.marketing });
  assert.equal(Number(m.sequence), 1, 'sequence is per purpose');
  const w = await acq.recordConsent(sql, { prospectId: p, purpose: 'followup', granted: false, wordingVersion: 'c3', wordingText: WORDING.followup, channels: [], source: 'optout_page', idempotencyKey: 'k3', actor: 't' });
  assert.equal(Number(w.sequence), 2);
  await refuses(grant(p, 'k1', { channels: ['sms'] }), /IDEMPOTENCY_CONFLICT/);
  await refuses(q(`UPDATE acq_consent_event SET granted=false WHERE event_id=$1`, [e1.eventId]), /append-only/i);
  await refuses(q(`DELETE FROM acq_consent_event WHERE event_id=$1`, [e1.eventId]), /append-only/i);
  await refuses(q(`INSERT INTO acq_consent_event(event_id,prospect_id,purpose,sequence,granted,wording_version,wording_text,channels,source,idempotency_key,recorded_by) VALUES('e-skip',$1,'followup',9,true,'c3','t',ARRAY['sms'],'survey','skip','x')`, [p]), /sequence/i);
  await refuses(q(`INSERT INTO acq_consent_event(event_id,prospect_id,purpose,sequence,granted,wording_version,wording_text,channels,source,idempotency_key,recorded_by) VALUES('e-dup',$1,'followup',2,true,'c3','t',ARRAY['sms'],'survey','dup','x')`, [p]), /sequence|duplicate/i);
});

test('consent input validation: purpose, channel, wording version, empty wording, and an opt-out page can never grant', async () => {
  const p = await prospect(await lead());
  await refuses(grant(p, 'b1', { purpose: 'airtime' }), /PURPOSE_INVALID/);
  await refuses(grant(p, 'b2', { channels: ['email'] }), /CHANNEL_INVALID/);
  await refuses(grant(p, 'b3', { wordingVersion: 'c9' }), /WORDING_VERSION_INVALID/);
  await refuses(grant(p, 'b4', { wordingText: '  ' }), /WORDING_REQUIRED/);
  await refuses(grant(p, 'b5', { source: 'optout_page' }), /SOURCE_INVALID/);
  await refuses(grant(p, 'b6', { source: 'backoffice_withdrawal' }), /SOURCE_INVALID/);
  await refuses(grant(p, 'b7', { idempotencyKey: '' }), /IDEMPOTENCY_KEY_REQUIRED/);
  await refuses(acq.recordConsent(sql, { prospectId: 'prospect:none', purpose: 'followup', granted: true, wordingVersion: 'c3', wordingText: WORDING.followup, channels: ['sms'], source: 'survey', idempotencyKey: 'x', actor: 't' }), /PROSPECT_NOT_FOUND/);
});

test('concurrent consent writers cannot fork or duplicate a sequence; concurrent replays write one row', async () => {
  const p = await prospect(await lead());
  const many = await Promise.all(Array.from({ length: 8 }, (_, i) => grant(p, 'c' + i)));
  assert.deepEqual(many.map((x) => Number(x.sequence)).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
  const same = await Promise.all(Array.from({ length: 8 }, () => grant(p, 'same')));
  assert.equal(new Set(same.map((x) => x.eventId)).size, 1); assert.equal(same.filter((x) => x.created).length, 1);
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_consent_event WHERE prospect_id=$1`, [p])).rows[0].c, 9);
});

test('household link: needs verified contact, an active membership owned by that participant and review evidence; never creates membership', async () => {
  const before = await footprint();
  const unverified = await prospect(await lead({ verified: false }));
  await refuses(acq.linkProspect(sql, { prospectId: unverified, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: 'review:1', actor: 't' }), /NOT_VERIFIED/);
  const l = await lead(); const p = await prospect(l); await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${l}-1`, actor: 't' });
  await refuses(acq.linkProspect(sql, { prospectId: p, participantId: 'p2', membershipId: 'm1', reviewEvidenceId: 'review:1', actor: 't' }), /MEMBERSHIP_MISMATCH/);
  await refuses(acq.linkProspect(sql, { prospectId: p, participantId: 'p9', membershipId: 'm-ended', reviewEvidenceId: 'review:1', actor: 't' }), /MEMBERSHIP_MISMATCH/);
  await refuses(acq.linkProspect(sql, { prospectId: p, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: '', actor: 't' }), /REVIEW_EVIDENCE_REQUIRED/);
  await refuses(acq.linkProspect(sql, { prospectId: p, participantId: 'p-none', membershipId: 'm-none', reviewEvidenceId: 'review:1', actor: 't' }), /MEMBERSHIP_MISMATCH/);
  const a = await acq.linkProspect(sql, { prospectId: p, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: 'review:1', actor: 't' });
  const b = await acq.linkProspect(sql, { prospectId: p, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: 'review:1', actor: 't' });
  assert.equal(a.created, true); assert.equal(b.created, false); assert.equal(a.linkId, b.linkId);
  await refuses(acq.linkProspect(sql, { prospectId: p, participantId: 'p2', membershipId: 'm2', reviewEvidenceId: 'review:2', actor: 't' }), /LINK_CONFLICT/);
  assert.deepEqual(await footprint(), before, 'linking reads membership and writes nothing to the member or authority tables');
});

test('concurrent links of one prospect to two households: exactly one wins, the other is refused', async () => {
  const l = await lead(); const p = await prospect(l); await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${l}-1`, actor: 't' });
  const res = await Promise.allSettled([
    acq.linkProspect(sql, { prospectId: p, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: 'review:a', actor: 't' }),
    acq.linkProspect(sql, { prospectId: p, participantId: 'p2', membershipId: 'm2', reviewEvidenceId: 'review:b', actor: 't' }),
  ]);
  assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1);
  assert.match(res.find((r) => r.status === 'rejected').reason.message, /LINK_CONFLICT/);
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_identity_link WHERE prospect_id=$1 AND revoked_at IS NULL`, [p])).rows[0].c, 1);
});

test('a link is revoked, never deleted or rewritten; a revoked link frees the prospect for another reviewed link and keeps its history', async () => {
  const l = await lead(); const p = await prospect(l); await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${l}-1`, actor: 't' });
  const a = await acq.linkProspect(sql, { prospectId: p, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: 'review:1', actor: 't' });
  await refuses(q(`UPDATE acq_identity_link SET membership_id='m2', participant_id='p2' WHERE link_id=$1`, [a.linkId]), /immutable|append-only/i);
  await refuses(q(`DELETE FROM acq_identity_link WHERE link_id=$1`, [a.linkId]), /immutable|append-only/i);
  const r1 = await acq.revokeLink(sql, { linkId: a.linkId, reason: 'CONTACT_CHANGED', actor: 't' });
  const r2 = await acq.revokeLink(sql, { linkId: a.linkId, reason: 'CONTACT_CHANGED', actor: 't' });
  assert.equal(r1.revoked, true); assert.equal(r2.revoked, false);
  const b = await acq.linkProspect(sql, { prospectId: p, participantId: 'p2', membershipId: 'm2', reviewEvidenceId: 'review:2', actor: 't' });
  assert.notEqual(a.linkId, b.linkId);
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_identity_link WHERE prospect_id=$1`, [p])).rows[0].c, 2);
  await refuses(q(`UPDATE acq_identity_link SET revoked_at=NULL WHERE link_id=$1`, [a.linkId]), /immutable|append-only/i);
});

test('withdrawal of one purpose, or of everything, is append-only and blocks contact immediately', async () => {
  const l = await lead(); const p = await prospect(l); await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${l}-1`, actor: 't' });
  await grant(p, 'g1'); await grant(p, 'g2', { purpose: 'marketing', wordingText: WORDING.marketing });
  const ask = (purpose) => acq.evaluateProspect(sql, { prospectId: p, purpose, channel: 'whatsapp', readerAuthorized: true });
  assert.equal((await ask('followup')).permission, true); assert.equal((await ask('marketing')).permission, true);
  const w1 = await acq.withdraw(sql, { prospectId: p, purpose: 'followup', idempotencyKey: 'w1', actor: 't' });
  const w1b = await acq.withdraw(sql, { prospectId: p, purpose: 'followup', idempotencyKey: 'w1', actor: 't' });
  assert.equal(w1.created, true); assert.equal(w1b.created, false);
  assert.equal((await ask('followup')).permission, false, 'the withdrawn purpose is blocked at once');
  assert.equal((await ask('marketing')).permission, true, 'another purpose is untouched by a purpose-specific withdrawal');
  assert.equal((await ask('marketing')).state, 'VERIFIED', 'not suppressed');
  await acq.withdraw(sql, { prospectId: p, purpose: 'all', idempotencyKey: 'w2', actor: 't' });
  const all = await ask('marketing');
  assert.equal(all.permission, false); assert.equal(all.state, 'WITHDRAWN', 'withdrawing everything also suppresses contact');
  await grant(p, 'regrant');   // a later grant is recorded as history but cannot lift a suppression
  assert.equal((await ask('followup')).permission, false);
  await refuses(q(`UPDATE acq_consent_event SET granted=true WHERE prospect_id=$1 AND granted=false`, [p]), /append-only/i);
});

test('permission is purpose- and channel-specific; c2 history is not broadened; unverified, suppressed and unauthorized readers get false', async () => {
  const l = await lead(); const p = await prospect(l);
  const ask = (purpose, channel = 'whatsapp', readerAuthorized = true) => acq.evaluateProspect(sql, { prospectId: p, purpose, channel, readerAuthorized });
  await grant(p, 'c3-follow');
  assert.equal((await ask('followup')).permission, false, 'consent without verified contact is not permission');
  await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${l}-1`, actor: 't' });
  assert.equal((await ask('followup')).permission, true);
  assert.equal((await ask('followup', 'sms')).permission, false, 'a channel that was not chosen');
  assert.equal((await ask('marketing')).permission, false, 'a purpose that was not granted');
  assert.equal((await ask('followup', 'whatsapp', false)).permission, false, 'unauthorized reader');
  const l2 = await lead(); const p2 = await prospect(l2); await acq.recordVerification(sql, { prospectId: p2, evidenceRef: `ch-${l2}-1`, actor: 't' });
  await acq.recordConsent(sql, { prospectId: p2, purpose: 'followup', granted: true, wordingVersion: 'c2', wordingText: 'historic wording', channels: ['whatsapp'], source: 'survey', idempotencyKey: 'c2', actor: 't' });
  assert.equal((await acq.evaluateProspect(sql, { prospectId: p2, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true })).permission, false, 'a c2 grant is kept as history and is not treated as c3');
  await grant(p, 'c3-market', { purpose: 'marketing', wordingText: WORDING.marketing });
  await acq.suppress(sql, { prospectId: p, reason: 'OPT_OUT', actor: 't' });
  const after = await ask('marketing');
  assert.equal(after.permission, false); assert.equal((await ask('followup')).permission, false);
  assert.equal(after.state, 'WITHDRAWN');
  assert.equal((await acq.suppress(sql, { prospectId: p, reason: 'OPT_OUT', actor: 't' })).created, false);
  await refuses(q(`DELETE FROM acq_suppression WHERE prospect_id=$1`, [p]), /append-only/i);
  await refuses(q(`UPDATE acq_suppression SET reason='STAFF' WHERE prospect_id=$1`, [p]), /append-only/i);
});

test('relationship: verified-but-unlinked, then confirmed; the survey source never yields a relationship, membership or commitment', async () => {
  const l = await lead(); const p = await prospect(l); await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${l}-1`, actor: 't' });
  const before = await footprint();
  let ev = await acq.evaluateProspect(sql, { prospectId: p, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true });
  assert.equal(ev.relationship.status, 'VERIFIED_CONTACT_UNLINKED'); assert.equal(ev.relationship.householdMembershipId, null); assert.equal(ev.state, 'VERIFIED');
  await acq.linkProspect(sql, { prospectId: p, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: 'review:1', actor: 't' });
  ev = await acq.evaluateProspect(sql, { prospectId: p, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true });
  assert.equal(ev.relationship.status, 'CONFIRMED_RELATIONSHIP'); assert.equal(ev.relationship.householdMembershipId, 'm1'); assert.equal(ev.state, 'LINKED');
  assert.equal(ev.relationship.economicClassification, 'NON_COMMITMENT');
  const s = await acq.ensureProspect(sql, { system: 'survey_d1', ref: 'resp-2', actor: 't' });
  await grant(s.prospectId, 'sv1');
  const sev = await acq.evaluateProspect(sql, { prospectId: s.prospectId, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true });
  assert.equal(sev.permission, false); assert.notEqual(sev.relationship.status, 'CONFIRMED_RELATIONSHIP'); assert.equal(sev.state, 'RECORDED');
  assert.deepEqual(await footprint(), before);
});

test('a live link is revalidated against the canonical membership on every read: suspended or ended fails closed, history stays', async () => {
  await h.membership(3);
  const l = await lead(); const p = await prospect(l); await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${l}-1`, actor: 't' });
  await acq.linkProspect(sql, { prospectId: p, participantId: 'p3', membershipId: 'm3', reviewEvidenceId: 'review:3', actor: 't' });
  const ask = () => acq.evaluateProspect(sql, { prospectId: p, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true });
  assert.equal((await ask()).relationship.status, 'CONFIRMED_RELATIONSHIP');
  await q(`UPDATE application_membership SET state='SUSPENDED' WHERE membership_id='m3'`);
  let ev = await ask();
  assert.notEqual(ev.relationship.status, 'CONFIRMED_RELATIONSHIP'); assert.equal(ev.relationship.householdMembershipId, null); assert.equal(ev.state, 'VERIFIED');
  await q(`UPDATE application_membership SET state='ENDED', ended_at=now() WHERE membership_id='m3'`);
  ev = await ask(); assert.equal(ev.relationship.householdMembershipId, null);
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_identity_link WHERE prospect_id=$1 AND revoked_at IS NULL`, [p])).rows[0].c, 1, 'the link row is kept, not rewritten');
  const api = await call('GET', `?prospectId=${encodeURIComponent(p)}`, SUPPORT());
  assert.equal(api.body.relationship.householdMembershipId, null);
  await q(`UPDATE application_membership SET state='ACTIVE', ended_at=NULL WHERE membership_id='m3'`);
  assert.equal((await ask()).relationship.status, 'CONFIRMED_RELATIONSHIP', 'the same evidence answers again once the membership is active');
});

test('if the guest source changes after verification, the read-time check fails closed', async () => {
  const l = await lead(); const p = await prospect(l); await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${l}-1`, actor: 't' });
  await grant(p, 'gg');
  assert.equal((await acq.evaluateProspect(sql, { prospectId: p, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true })).permission, true);
  await q(`UPDATE guest_intent_challenge SET state='REVOKED' WHERE lead_id=$1`, [l]);
  const ev = await acq.evaluateProspect(sql, { prospectId: p, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true });
  assert.equal(ev.permission, false); assert.equal(ev.relationship.status, 'UNVERIFIED');
  await q(`DELETE FROM guest_intent_lead WHERE lead_id=$1`, [l]);   // the daily purge removes guest leads
  assert.equal((await acq.evaluateProspect(sql, { prospectId: p, purpose: 'followup', channel: 'whatsapp', readerAuthorized: true })).permission, false);
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_consent_event WHERE prospect_id=$1`, [p])).rows[0].c, 1, 'history is kept');
});

test('every state change writes one append-only audit event without contact data', async () => {
  const l = await lead(); const p = await prospect(l);
  await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${l}-1`, actor: 'employee:7' });
  await grant(p, 'au1', { actor: 'employee:7' });
  await acq.linkProspect(sql, { prospectId: p, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: 'review:1', actor: 'employee:7' });
  const rows = (await q(`SELECT action,actor_id,detail FROM acq_audit_event WHERE prospect_id=$1 ORDER BY audit_id`, [p])).rows;
  assert.deepEqual(rows.map((r) => r.action), ['PROSPECT_RECORDED', 'CONTACT_VERIFIED', 'CONSENT_RECORDED', 'LINK_CONFIRMED']);
  assert.ok(rows.slice(1).every((r) => r.actor_id === 'employee:7'));
  assert.equal(JSON.stringify(rows).includes('+233'), false); assert.equal(JSON.stringify(rows).includes('Synthetic Person'), false);
  await acq.linkProspect(sql, { prospectId: p, participantId: 'p1', membershipId: 'm1', reviewEvidenceId: 'review:1', actor: 'employee:7' });
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_audit_event WHERE prospect_id=$1`, [p])).rows[0].c, 4, 'a replay writes no second audit event');
  await refuses(q(`UPDATE acq_audit_event SET actor_id='x' WHERE prospect_id=$1`, [p]), /append-only/i);
  await refuses(q(`DELETE FROM acq_audit_event WHERE prospect_id=$1`, [p]), /append-only/i);
});

test('prospect rows are permanent: no update or delete, and the source tuple is unique', async () => {
  const l = await lead(); const p = await prospect(l);
  await refuses(q(`UPDATE acq_prospect SET source_ref='other' WHERE prospect_id=$1`, [p]), /append-only|immutable/i);
  await refuses(q(`DELETE FROM acq_prospect WHERE prospect_id=$1`, [p]), /append-only|immutable/i);
  await refuses(q(`INSERT INTO acq_prospect(prospect_id,source_system,source_ref,created_by) VALUES('prospect:hand-made','guest_intent',$1,'x')`, [l]), /check constraint/i);   // an id that is not derived from the source tuple
  await refuses(q(`INSERT INTO acq_prospect(prospect_id,source_system,source_ref,created_by) VALUES($1,'guest_intent',$2,'x')`, [p, l]), /duplicate|unique/i);
  await refuses(q(`UPDATE acq_prospect SET economic_classification='COMMITMENT' WHERE prospect_id=$1`, [p]), /append-only|immutable|check/i);
});

// ---------------- server-side authority: the employee API ----------------
const token = (scopes, actorId = OPERATOR_ADMIN_ACTOR_ID) => mintPreviewApiToken({ secret: SECRET, subject: 'synthetic', actorId, scopes, issuedAt: Math.floor(Date.now() / 1000), expiresAt: Math.floor(Date.now() / 1000) + 600 });
const call = async (method, qs, t, body) => { const r = await h.send('/api/prospect-identity' + qs, { method, headers: { ...(t ? { authorization: 'Bearer ' + t } : {}), 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
const SUPPORT = () => token(['operator:support.manage']);

test('API authority: anonymous, forged, wrong-scope, member-session and catalog-only callers are refused before any data is read', async () => {
  const l = await lead(); const p = await prospect(l); const qs = `?prospectId=${encodeURIComponent(p)}`;
  assert.equal((await call('GET', qs)).status, 401);
  assert.equal((await call('GET', qs, SUPPORT().slice(0, -3) + 'abc')).status, 401);
  assert.equal((await call('GET', qs, token(['operator:catalog.manage']))).status, 403);
  assert.equal((await call('GET', qs, token(['member:orders.read']))).status, 403);
  const member = 'wfc_' + 'm'.repeat(30);
  assert.ok([401, 403].includes((await call('GET', qs, member)).status), 'a member session is never accepted');
  assert.equal((await call('POST', '', token(['operator:catalog.manage']), { action: 'withdraw', prospectId: p, purpose: 'all' })).status, 403);
  assert.equal((await call('PUT', qs, SUPPORT())).status, 405);
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_suppression WHERE prospect_id=$1`, [p])).rows[0].c, 0);
});

test('API: an employee with no membership reads status (no contact data) and records a withdrawal; replay is idempotent', async () => {
  const l = await lead(); const p = await prospect(l); await acq.recordVerification(sql, { prospectId: p, evidenceRef: `ch-${l}-1`, actor: 't' }); await grant(p, 'api1');
  const ok = await call('GET', `?prospectId=${encodeURIComponent(p)}&purpose=followup&channel=whatsapp`, SUPPORT());
  assert.equal(ok.status, 200); assert.equal(ok.body.permission, true); assert.equal(ok.body.state, 'VERIFIED');
  assert.equal(JSON.stringify(ok.body).includes('+233'), false); assert.equal(JSON.stringify(ok.body).includes('Synthetic Person'), false);
  assert.equal(ok.body.relationship.economicClassification, 'NON_COMMITMENT');
  const w = await call('POST', '', SUPPORT(), { action: 'withdraw', prospectId: p, purpose: 'all', requestId: 'req-1' });
  assert.equal(w.status, 200); assert.equal(w.body.created, true);
  const w2 = await call('POST', '', SUPPORT(), { action: 'withdraw', prospectId: p, purpose: 'all', requestId: 'req-1' });
  assert.equal(w2.status, 200); assert.equal(w2.body.created, false);
  const after = await call('GET', `?prospectId=${encodeURIComponent(p)}&purpose=followup&channel=whatsapp`, SUPPORT());
  assert.equal(after.body.permission, false); assert.equal(after.body.state, 'WITHDRAWN');
  assert.equal((await q(`SELECT count(*)::int AS c FROM acq_consent_event WHERE prospect_id=$1 AND granted=false`, [p])).rows[0].c, 2, 'one withdrawal event per purpose, written once');
});

test('API input validation and unknowns', async () => {
  assert.equal((await call('GET', '', SUPPORT())).status, 400);
  assert.equal((await call('GET', '?prospectId=prospect:nope', SUPPORT())).status, 404);
  const l = await lead(); const p = await prospect(l);
  assert.equal((await call('POST', '', SUPPORT(), { action: 'withdraw', prospectId: p, purpose: 'airtime', requestId: 'r' })).status, 400);
  assert.equal((await call('POST', '', SUPPORT(), { action: 'grant', prospectId: p, purpose: 'followup', requestId: 'r' })).status, 400, 'no API path can grant consent or link identity');
  assert.equal((await call('POST', '', SUPPORT(), { action: 'withdraw', prospectId: p, purpose: 'all' })).status, 400, 'a request id is required');
  assert.equal((await call('POST', '', SUPPORT(), { action: 'withdraw', prospectId: 'prospect:nope', purpose: 'all', requestId: 'r' })).status, 404);
});

test('the registered route and the migration manifest describe the new surface', async () => {
  const { readFileSync } = await import('node:fs');
  const reg = JSON.parse(readFileSync(new URL('../../config/api-capabilities.json', import.meta.url), 'utf8'));
  const entry = reg.handlers.find((x) => x.path === '/api/prospect-identity');
  assert.ok(entry); assert.deepEqual(entry.methods.sort(), ['GET', 'POST']);
  assert.equal(prospectSourceKey('guest_intent', 'lead-1'), JSON.stringify(['guest_intent', 'lead-1']));
});
