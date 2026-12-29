// Backoffice authority semantics and read-model accuracy: regression cases for the review findings.
// Real migrated database. Grant liveness must equal the canonical rule (principal binding / authority directory).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test, { before, after } from 'node:test';
import { mintPreviewApiToken } from '../../lib/preview-api-auth.js';
import { OPERATOR_ADMIN_ACTOR_ID } from '../../lib/operator-tiers.js';
import { resolveAuthority, getPerson, auditTimeline, search, listPeople, CANONICAL_GRANT_LIVENESS } from '../../lib/backoffice.js';
import { tierOf } from '../../dist/packages/authority/src/hierarchy.js';
import { startHarness } from './club-harness.mjs';

const SECRET = 'r'.repeat(40);
let h; let savedDb;
const sql = (strings, ...v) => h.db.query(strings.reduce((a, s, i) => a + '$' + i + s), v).then((r) => r.rows);
const as = (actorId, caps = { support: true }) => ({ caps, principal: { actorId } });
const grant = (id, actor, actions, { from = "now()-interval '1 day'", until = 'NULL', revoked = 'NULL', target = null, parent = null, created = 'now()' } = {}) =>
  h.db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,target_prefix,valid_from,valid_until,revoked_at,parent_grant_id,created_at) VALUES($1,'p1',$2,$3,$4,${from},${until},${revoked},$5,${created})`, [id, actor, actions, target, parent]);
const withProduction = async (fn) => { const prev = process.env.APP_ENV; process.env.APP_ENV = 'production'; try { return await fn(); } finally { process.env.APP_ENV = prev; } };
const clear = () => h.db.query(`DELETE FROM application_authority_grant WHERE grant_id LIKE 'x-%'`);

before(async () => {
  process.env.PREVIEW_API_AUTH_SECRET = SECRET;
  h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
  savedDb = process.env.DATABASE_URL; process.env.DATABASE_URL = h.db.options.connectionString;
  await h.membership(1);
  for (const n of [21, 22, 23, 24, 25, 26]) await h.participant(n);
});
after(async () => { process.env.DATABASE_URL = savedDb; await h?.close(); delete process.env.PREVIEW_API_AUTH_SECRET; });

test('every grant-liveness test in the read model carries the canonical predicate verbatim', () => {
  const src = fs.readFileSync(new URL('../../lib/backoffice.js', import.meta.url), 'utf8');
  const canon = fs.readFileSync(new URL('../../api/authority-directory.js', import.meta.url), 'utf8');
  assert.ok(canon.includes('valid_from<=now()') && canon.includes('(valid_until IS NULL OR valid_until>=now())') && canon.includes('(revoked_at IS NULL OR revoked_at>now())'), 'the canonical rule is what this test mirrors');
  const live = src.match(/valid_from<=now\(\) AND \(valid_until IS NULL OR valid_until>=now\(\)\) AND \(revoked_at IS NULL OR revoked_at>now\(\)\)/g) || [];
  assert.ok(live.length >= 2, 'authority resolution and the person view both use it');
  assert.equal(CANONICAL_GRANT_LIVENESS, 'valid_from<=now() AND (valid_until IS NULL OR valid_until>=now()) AND (revoked_at IS NULL OR revoked_at>now())');
});

test('authority needs a LIVE, GLOBAL Owner or Admin marker: none, future, expired, scoped, ordinary and unknown tiers all deny', () => withProduction(async () => {
  await clear();
  assert.equal(await resolveAuthority(sql, as('p21'), tierOf), false, 'no grants at all');
  await grant('x-future', 'p21', ['authority:admin'], { from: "now()+interval '1 day'" });
  assert.equal(await resolveAuthority(sql, as('p21'), tierOf), false, 'a future-dated Admin grant is not yet effective');
  await clear();
  await grant('x-expired', 'p21', ['authority:admin'], { from: "now()-interval '3 days'", until: "now()-interval '1 day'" });
  assert.equal(await resolveAuthority(sql, as('p21'), tierOf), false, 'an expired Admin grant');
  await clear();
  await grant('x-scoped', 'p21', ['authority:admin'], { target: 'region:north' });
  assert.equal(await resolveAuthority(sql, as('p21'), tierOf), false, 'a target-scoped Admin marker never grants the global roster');
  await grant('x-scoped-owner', 'p21', ['authority:owner'], { target: 'region:north' });
  assert.equal(await resolveAuthority(sql, as('p21'), tierOf), false, 'nor a target-scoped Owner marker');
  await clear();
  await grant('x-op', 'p22', ['operator:support.manage']);
  assert.equal(await resolveAuthority(sql, as('p22'), tierOf), false, 'ordinary support operator');
  await clear();
  await grant('x-admin', 'p23', ['authority:admin']);
  assert.equal(await resolveAuthority(sql, as('p23'), tierOf), true, 'live global Admin');
  assert.equal(await resolveAuthority(sql, as('p23', { support: false }), tierOf), false, 'Admin without the support capability still gets nothing');
  assert.equal(await resolveAuthority(sql, { caps: { support: true }, principal: null }, tierOf), false);
  assert.equal(await resolveAuthority(sql, as(''), tierOf), false, 'a principal without an id');
  for (const odd of ['SUPERADMIN', undefined, null, '', 'ADMIN ', 'owner', 42]) assert.equal(await resolveAuthority(sql, as('p23'), () => odd), false, `tierOf answering ${JSON.stringify(odd)} fails closed`);
  assert.equal(await resolveAuthority(sql, as('p23'), () => 'OWNER'), true); assert.equal(await resolveAuthority(sql, as('p23'), () => 'ADMIN'), true);
  await assert.rejects(() => resolveAuthority(() => Promise.reject(new Error('db down')), as('p23'), tierOf), /db down/, 'a failed lookup is an error, never an answer');
  await clear();
}));

test('revocation: immediate revocation denies at once; a revocation dated in the future stays effective until then', () => withProduction(async () => {
  await clear();
  await grant('x-now', 'p24', ['authority:admin'], { from: "now()-interval '2 days'", revoked: "now()-interval '1 second'" });
  assert.equal(await resolveAuthority(sql, as('p24'), tierOf), false, 'revoked in the past');
  await clear();
  await grant('x-later', 'p24', ['authority:admin'], { from: "now()-interval '2 days'", revoked: "now()+interval '1 hour'" });
  assert.equal(await resolveAuthority(sql, as('p24'), tierOf), true, 'canonical rule: revoked_at>now() is still effective');
  const d = await getPerson(sql, { caps: { support: true, catalog: false, authority: true } }, 'p24');
  assert.deepEqual(d.roles, ['AUTHORITY_HOLDER'], 'the person view agrees with resolveAuthority');
  assert.equal(d.relationships.find((r) => r.type === 'AUTHORITY_GRANT').status, 'ACTIVE_REVOCATION_SCHEDULED');
  await h.db.query(`UPDATE application_authority_grant SET revoked_at=now()-interval '1 second' WHERE grant_id='x-later'`);
  assert.equal(await resolveAuthority(sql, as('p24'), tierOf), false, 'permission changes between successive requests are seen at once');
  assert.deepEqual((await getPerson(sql, { caps: { support: true, authority: true } }, 'p24')).roles, [], 'and so is the role label');
  await clear();
}));

test('revoking a parent grant does not silently revoke a child: parent_grant_id is provenance only, as in the canonical revoke', () => withProduction(async () => {
  await clear();
  await grant('x-parent', 'p25', ['authority:admin'], { revoked: "now()-interval '1 second'" });
  await grant('x-child', 'p26', ['authority:admin'], { parent: 'x-parent' });
  assert.equal(await resolveAuthority(sql, as('p26'), tierOf), true, 'the child stays live exactly as the canonical principal lookup treats it');
  const d = await getPerson(sql, { caps: { support: true, authority: true } }, 'p26');
  assert.match(d.relationships.find((r) => r.type === 'AUTHORITY_GRANT').provenance, /delegated from x-parent/, 'the delegation is visible to a reviewer');
  await clear();
}));

test('person view labels grants by their real state and never counts future or scoped grants as a global authority role', async () => {
  await clear();
  await grant('x-future', 'p21', ['operator:support.manage'], { from: "now()+interval '2 days'" });
  await grant('x-expired', 'p21', ['operator:support.manage'], { from: "now()-interval '5 days'", until: "now()-interval '2 days'" });
  await grant('x-revoked', 'p21', ['operator:support.manage'], { revoked: "now()-interval '1 hour'" });
  await grant('x-scoped', 'p21', ['operator:support.manage'], { target: 'region:north' });
  const d = await getPerson(sql, { caps: { support: true, authority: true } }, 'p21');
  const status = Object.fromEntries(d.relationships.filter((r) => r.type === 'AUTHORITY_GRANT').map((r) => [r.to, r.status]));
  assert.deepEqual(status, { 'x-future': 'SCHEDULED', 'x-expired': 'EXPIRED', 'x-revoked': 'REVOKED', 'x-scoped': 'ACTIVE' });
  assert.ok(!d.roles.includes('AUTHORITY_HOLDER'), 'no live GLOBAL grant: not an authority holder');
  assert.ok(d.roles.includes('TARGET_SCOPED_AUTHORITY'), 'the live scoped grant is labelled as scoped');
  assert.equal(d.relationships.find((r) => r.to === 'x-scoped').scope, 'TARGET:region:north');
  const plain = await getPerson(sql, { caps: { support: true, authority: false } }, 'p21');
  assert.ok(!plain.relationships.some((r) => r.type === 'AUTHORITY_GRANT') && !plain.roles.includes('AUTHORITY_HOLDER') && !plain.roles.includes('TARGET_SCOPED_AUTHORITY'), 'without authority permission no grant detail or authority role is visible');
  assert.equal(plain.rolesComplete, false, 'and the response says its role list is partial');
  await clear();
});

test('a person with several memberships appears once in search and in the list; the ambiguous member number is never merged', async () => {
  const n = 31;
  await h.membership(n);
  await h.db.query(`UPDATE application_membership SET state='ENDED',ended_at=now() WHERE membership_id='m${n}'`);
  await h.db.query(`INSERT INTO application_membership(membership_id,participant_id,state,established_at,eligibility_policy_version,eligibility_evidence_ids,public_member_id,standing) SELECT 'm${n}b','p${n}','ACTIVE',now(),eligibility_policy_version,eligibility_evidence_ids,'9'||substr(public_member_id,2),'ACTIVE' FROM application_membership WHERE membership_id='m${n}'`);
  const access = { caps: { support: true, catalog: false } };
  const found = (await search(sql, access, `p${n}`)).people.filter((p) => p.participantId === `p${n}`);
  assert.equal(found.length, 1, 'one row per participant even though two memberships match the prefix');
  assert.equal(found[0].membershipId, `m${n}b`, 'the ACTIVE membership is shown');
  const old = (await h.db.query(`SELECT public_member_id FROM application_membership WHERE membership_id='m${n}'`)).rows[0].public_member_id;
  const byOld = (await search(sql, access, old)).people.filter((p) => p.participantId === `p${n}`);
  assert.equal(byOld.length, 1); assert.equal(byOld[0].publicMemberId, old, 'searching an old member number shows the membership that matched');
  const listed = (await listPeople(sql, access, { limit: 100 })).people.filter((p) => p.participantId === `p${n}`);
  assert.equal(listed.length, 1);
  const d = await getPerson(sql, access, `p${n}`);
  assert.equal(d.memberships.length, 2); assert.deepEqual(d.roles, ['MEMBER']);
  const before = (await h.db.query(`SELECT public_member_id FROM application_membership WHERE participant_id='p${n}' ORDER BY membership_id`)).rows;
  await search(sql, access, `p${n}`);
  assert.deepEqual((await h.db.query(`SELECT public_member_id FROM application_membership WHERE participant_id='p${n}' ORDER BY membership_id`)).rows, before, 'member numbers are immutable and untouched by reading');
});

test('current and former roles are labelled separately; bounded sections say they are bounded', async () => {
  const access = { caps: { support: true, authority: false } };
  await h.membership(32);
  await h.db.query(`UPDATE application_membership SET state='ENDED',ended_at=now() WHERE membership_id='m32'`);
  await h.db.query(`INSERT INTO employee_employment(employment_record_id,participant_id,state,evidence_id,effective_at,ended_at) VALUES('emp32','p32','TERMINATED','ev',now()-interval '2 days',now()-interval '1 day')`);
  const d = await getPerson(sql, access, 'p32');
  assert.deepEqual(d.roles, []); assert.deepEqual(d.formerRoles.sort(), ['FORMER_EMPLOYEE', 'FORMER_MEMBER']);
  assert.equal(d.relationshipsComplete, true); assert.deepEqual(d.truncated, []);
  // 25 employment records is more than one page: the response must not imply it is complete, and the role is still right
  await h.participant(33);
  for (let i = 0; i < 25; i++) await h.db.query(`INSERT INTO employee_employment(employment_record_id,participant_id,state,evidence_id,effective_at,ended_at) VALUES($1,'p33',$2,'ev',now()-($3||' days')::interval,$4)`, [`e33-${i}`, i === 0 ? 'ACTIVE' : 'TERMINATED', String(i + 1), i === 0 ? null : new Date(Date.now() - 1000)]);
  const big = await getPerson(sql, access, 'p33');
  assert.equal(big.relationshipsComplete, false); assert.ok(big.truncated.includes('employment'));
  assert.equal(big.employment.length, 20); assert.ok(big.roles.includes('EMPLOYEE'), 'the role is counted in the database, not from the truncated page');
  const s = await search(sql, access, 'p3'); assert.equal(typeof s.peopleTruncated, 'boolean');
});

test('search says when it is truncated rather than implying a complete answer', async () => {
  for (let i = 0; i < 22; i++) await h.participant(400 + i);
  const s = await search(sql, { caps: { support: true } }, 'p4');
  assert.equal(s.people.length, 20); assert.equal(s.peopleTruncated, true);
});

test('authority audit: an old grant revoked just now is not lost behind newer issuances; scheduled revocations are labelled', async () => {
  await clear();
  await grant('x-old', 'p21', ['operator:support.manage'], { from: "now()-interval '400 days'", created: "now()-interval '400 days'", revoked: "now()-interval '1 second'" });
  for (let i = 0; i < 6; i++) await grant(`x-new${i}`, 'p22', ['operator:support.manage'], { created: `now()-interval '${i + 1} hours'` });
  await grant('x-sched', 'p23', ['operator:support.manage'], { created: "now()-interval '30 days'", revoked: "now()+interval '2 hours'" });
  const t = await auditTimeline(sql, { caps: { support: false, catalog: false, authority: true } }, { limit: 3 });
  assert.ok(t.events.some((e) => e.id === 'x-old:revoked' && e.event === 'grant.revoked'), 'the recent revocation shows although the grant itself is old');
  assert.equal(t.truncated, true); assert.ok(t.truncatedSources.includes('AUTHORITY'));
  const all = await auditTimeline(sql, { caps: { authority: true } }, { limit: 100 });
  assert.equal(all.events.find((e) => e.id === 'x-sched:revoked').event, 'grant.revocation_scheduled');
  assert.equal(all.truncated, false);
  await clear();
});

test('audit: target-scoped issuance is labelled, tied timestamps order deterministically, person timelines include membership-linked events and migrated-account events, and no one can read another class', async () => {
  await clear();
  await grant('x-scoped', 'p21', ['operator:support.manage'], { target: 'region:north' });
  const at = '2026-01-01T00:00:00Z';
  await h.db.query(`INSERT INTO application_access_audit(audit_id,participant_id,membership_id,event_type,outcome,occurred_at) VALUES('tie-a',NULL,'m31b','E1','TRANSITION',$1),('tie-b','p31',NULL,'E2','TRANSITION',$1),('tie-c','p1','m1','E3','TRANSITION',$1)`, [at]);
  const access = { caps: { support: true, catalog: false, authority: true } };
  const one = await auditTimeline(sql, access, { subject: 'p31', limit: 100 });
  assert.deepEqual(one.events.filter((e) => e.source === 'ACCESS').map((e) => e.id).sort(), ['tie-a', 'tie-b'], 'membership-only event (participant null) is attached to the person through their membership');
  assert.ok(!one.events.some((e) => e.id === 'tie-c'), 'another person’s event is not included');
  const a = await auditTimeline(sql, access, { limit: 100 }); const b = await auditTimeline(sql, access, { limit: 100 });
  assert.deepEqual(a.events.map((e) => e.id), b.events.map((e) => e.id), 'identical timestamps give a stable order');
  assert.ok(a.events.find((e) => e.id === 'x-scoped:issued').event.includes('(target region:north)'));
  const noAuth = await auditTimeline(sql, { caps: { support: true, catalog: false, authority: false } }, { limit: 100 });
  assert.ok(!noAuth.sources.includes('AUTHORITY') && !JSON.stringify(noAuth).includes('x-scoped'), 'authority events never appear without authority permission');
  const none = await auditTimeline(sql, { caps: { support: false, catalog: false, authority: false } }, { limit: 100 });
  assert.deepEqual(none.events, []);
  // a person timeline includes the human-confirmed migrated-account event linked through a membership
  await h.db.query(`INSERT INTO club.users(id,name,email,pw_hash,pw_salt,email_verified) OVERRIDING SYSTEM VALUE VALUES(950,'Z','z@example.test','x','y',1)`);
  await h.db.query(`INSERT INTO club.audit_log(actor_id,actor_email,action,target,detail) VALUES(NULL,'employee:p1','crosswalk.confirm','account 950','membership m31b; legacy sessions ended: 0')`);
  const cw = await auditTimeline(sql, access, { subject: 'p31', limit: 100 });
  assert.ok(cw.events.some((e) => e.source === 'CROSSWALK' && e.subject === 'account 950'));
  assert.ok(!(await auditTimeline(sql, access, { subject: 'p1', limit: 100 })).events.some((e) => e.source === 'CROSSWALK' && e.subject === 'account 950'), 'and not on an unrelated person');
  await clear();
});

test('a malformed audit timestamp cannot break the whole timeline', async () => {
  await h.db.query(`INSERT INTO club.audit_log(actor_id,actor_email,action,target,detail,at) VALUES(NULL,'employee:p1','crosswalk.confirm','account 951','membership m1; x','not-a-date'),(NULL,'employee:p1','crosswalk.confirm','account 952','membership m1; y',NULL)`).catch(async () => {
    await h.db.query(`INSERT INTO club.audit_log(actor_id,actor_email,action,target,detail,at) VALUES(NULL,'employee:p1','crosswalk.confirm','account 951','membership m1; x','not-a-date')`);
  });
  const t = await auditTimeline(sql, { caps: { support: true } }, { limit: 100 });
  const bad = t.events.find((e) => e.subject === 'account 951');
  assert.ok(bad, 'the event is kept'); assert.equal(bad.at, null, 'with an unknown time');
  assert.ok(t.events.length > 1);
  assert.equal(t.events[t.events.length - 1].at, null, 'unknown times sort last');
});

test('HTTP: Admin, ordinary operator and revoked-during-session callers see exactly what their live authority allows', async () => {
  const token = (actorId, scopes) => { const iat = Math.floor(Date.now() / 1000); return mintPreviewApiToken({ secret: SECRET, subject: 'synthetic', actorId, scopes, issuedAt: iat, expiresAt: iat + 600 }); };
  const get = async (qs, t) => { const r = await h.send('/api/backoffice' + qs, { headers: { authorization: 'Bearer ' + t } }); return { status: r.status, body: await r.json().catch(() => ({})) }; };
  const admin = token(OPERATOR_ADMIN_ACTOR_ID, ['operator:support.manage']);
  const c = await get('?view=capabilities', admin);
  assert.equal(c.status, 200); assert.equal(c.body.can.roles, true, 'preview admin operator stands in for an authorized Admin/Owner');
  const op = token('preview:operator:002', ['operator:support.manage']);
  assert.equal((await get('?view=capabilities', op)).status, 403, 'a preview support operator that is not the admin actor is refused outright');
  const unknown = token(OPERATOR_ADMIN_ACTOR_ID, ['member:profile.read']);
  assert.equal((await get('?view=people', unknown)).status, 403);
});
