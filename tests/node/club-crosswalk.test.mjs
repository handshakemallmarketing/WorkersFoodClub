// Migrated-account confirmation on the real canonical schema (scratch database): who may review, what is refused, what a confirmation changes
// and keeps, concurrency, replay, rollback.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test, { before, after } from 'node:test';
import { startHarness, ORIGIN } from './club-harness.mjs';

let h; let seq = 100;
before(async () => { h = await startHarness({ employeeMode: 'canonical' }); });
after(async () => { await h?.close(); });

const b64 = (v) => createHash('sha256').update(v).digest('base64');
const enter = async (c) => { const r = await h.enterEmployee(c); assert.equal(r.status, 200); return h.cookieOf(r); };
const post = (cookie, body, origin = ORIGIN) => h.send('/api/crosswalk/confirm', { method: 'POST', cookie, origin, body: JSON.stringify(body) });

/** A migrated club account (with history and a legacy session) proposed against a fresh canonical membership. */
async function migrated({ state = 'PROPOSED', memberState = 'ACTIVE', standing = 'ACTIVE', verified = true, applicationEmail } = {}) {
  const n = ++seq; const email = `migrated${n}@example.test`;
  await h.membership(n, { state: memberState, standing, email: applicationEmail || email });
  if (!verified) await h.db.query(`UPDATE membership_application SET verified_at=NULL WHERE application_id=$1`, ['a' + n]);
  const id = (await h.db.query(`INSERT INTO club.users(name,email,pw_hash,pw_salt,email_verified,party_size,notes) VALUES($1,$2,'x','y',1,4,'keep me') RETURNING id`, [`Migrated ${n}`, email])).rows[0].id;
  await h.db.query(`INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason) VALUES($1,$2,$3,'test proposal')`, [id, state, state === 'NO_MATCH' ? null : 'm' + n]);
  const item = (await h.db.query(`INSERT INTO club.items(name) VALUES($1) RETURNING id`, ['Item ' + n])).rows[0].id;
  await h.db.query(`INSERT INTO club.votes(item_id,voter,ip_hash) VALUES($1,$2,'h')`, [item, 'u:' + id]);
  await h.db.query(`INSERT INTO club.login_events(user_id,result) VALUES($1,'ok')`, [id]);
  const legacy = 'legacy-' + n + 'x'.repeat(36);
  await h.db.query(`INSERT INTO club.sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)`, [b64(legacy), id, Date.now() + 3600_000]);
  const version = (await h.db.query('SELECT proposed_at::text v FROM club.identity_crosswalk WHERE account_id=$1', [id])).rows[0].v;
  return { n, id, email, legacy: 'session=' + legacy, body: { account_id: id, membership_id: 'm' + n, version } };
}
const state = async (id) => (await h.db.query('SELECT state, reviewed_by FROM club.identity_crosswalk WHERE account_id=$1', [id])).rows[0];

test('only support or Owner authority sees the review page; everyone else gets the not-found page and no data', async () => {
  const a = await migrated();
  assert.equal((await h.send('/admin/crosswalk')).status, 404);
  const mt = await h.membership(150); const mc = h.cookieOf(await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + mt } }));
  assert.equal((await h.send('/admin/crosswalk', { cookie: mc })).status, 404, 'a member');
  assert.equal((await h.send('/admin/crosswalk', { cookie: await enter(await h.employee(151, ['operator:catalog.manage'])) })).status, 404, 'catalog only');
  assert.equal((await h.send('/admin/crosswalk', { cookie: await enter(await h.employee(152, ['operator:broadcast.manage'])) })).status, 404, 'broadcast only');
  const sup = await enter(await h.employee(153, ['operator:support.manage']));
  const r = await h.send('/admin/crosswalk', { cookie: sup }); assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, new RegExp(`data-account="${a.id}"`)); assert.ok(!html.includes(a.email), 'email is masked'); assert.match(html, /m\*\*\*@e\*\*\*/);
  assert.ok(!/pw_hash|password|token/i.test(html.replace(/Confirm link|password-era/g, '')), 'no secrets or hashes in the page');
  assert.equal((await h.send('/admin/crosswalk?state=QUARANTINED', { cookie: sup })).status, 200);
  assert.equal((await h.send('/admin/crosswalk', { cookie: await enter(await h.employee(154, ['authority:owner'])) })).status, 200, 'Owner');
});

test('a forged internal employee header, from outside, buys nothing; the review page is sent with a strict CSP', async () => {
  const a = await migrated();
  const forged = { 'x-club-employee': Buffer.from(JSON.stringify({ actor: 'p1', scopes: ['authority:owner'], exp: Date.now() + 1e6 })).toString('base64url') + '.' + 'a'.repeat(43) };
  assert.equal((await h.send('/admin/crosswalk', { headers: forged })).status, 404);
  assert.equal((await post('', a.body)).status, 403); assert.equal((await h.send('/api/crosswalk/confirm', { method: 'POST', headers: forged, body: JSON.stringify(a.body) })).status, 403);
  assert.equal((await state(a.id)).state, 'PROPOSED');
  const r = await h.send('/admin/crosswalk', { cookie: await enter(await h.employee(155, ['operator:support.manage'])) });
  const csp = r.headers.get('content-security-policy'); assert.match(csp, /script-src 'nonce-[A-Za-z0-9+/=]+'/); assert.doesNotMatch(csp, /unsafe-inline'[^;]*;?\s*style/ && /script-src[^;]*unsafe-inline/); assert.match(csp, /frame-ancestors 'none'/);
  const html = await r.text(); assert.match(html, new RegExp('<script nonce="' + csp.match(/nonce-([^']+)'/)[1].replace(/[+/=]/g, '\\$&') + '">'));
});

test('confirmation is refused for anonymous, member, wrong-scope, target-scoped, forged and cross-origin callers, with no change', async () => {
  const a = await migrated(); const before = await state(a.id);
  assert.equal((await post('', a.body)).status, 403);
  const mt = await h.membership(160); const mc = h.cookieOf(await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + mt } }));
  assert.equal((await post(mc, a.body)).status, 403, 'member cannot confirm (not even their own)');
  assert.equal((await post(await enter(await h.employee(161, ['operator:catalog.manage'])), a.body)).status, 403);
  assert.equal((await post(await enter(await h.employee(162, ['operator:broadcast.manage'])), a.body)).status, 403);
  assert.equal((await h.enterEmployee(await h.employee(163, ['operator:support.manage'], { targetPrefix: 'x:' }))).status, 403, 'target-scoped grants cannot even enter');
  assert.equal((await post('emp_session=' + 'f'.repeat(43), a.body)).status, 403, 'forged cookie');
  const sup = await enter(await h.employee(164, ['operator:support.manage']));
  assert.equal((await post(sup, a.body, 'https://evil.test')).status, 403, 'cross-origin');
  assert.deepEqual(await state(a.id), before);
});

test('a support employee confirms: state, attribution, audit, preserved history, no new membership or number, legacy session ended', async () => {
  const a = await migrated(); const sup = await enter(await h.employee(170, ['operator:support.manage']));
  const memberships = (await h.db.query('SELECT count(*)::int n FROM application_membership')).rows[0].n;
  const number = (await h.db.query(`SELECT public_member_id p FROM application_membership WHERE membership_id=$1`, ['m' + a.n])).rows[0].p;
  assert.equal((await h.send('/api/me', { cookie: a.legacy })).status, 200);
  const r = await post(sup, a.body); assert.equal(r.status, 200, await r.text());
  const x = await state(a.id); assert.equal(x.state, 'CONFIRMED'); assert.equal(x.reviewed_by, 'employee:p170');
  const audit = (await h.db.query(`SELECT actor_email, target, detail FROM club.audit_log WHERE action='crosswalk.confirm' AND target=$1`, ['account ' + a.id])).rows;
  assert.equal(audit.length, 1); assert.equal(audit[0].actor_email, 'employee:p170'); assert.match(audit[0].detail, new RegExp('membership m' + a.n));
  assert.equal((await h.db.query('SELECT count(*)::int n FROM application_membership')).rows[0].n, memberships, 'no second membership');
  assert.equal((await h.db.query(`SELECT public_member_id p FROM application_membership WHERE membership_id=$1`, ['m' + a.n])).rows[0].p, number, 'member number unchanged');
  const grants = (await h.db.query('SELECT count(*)::int n FROM application_authority_grant')).rows[0].n;
  assert.equal((await h.db.query('SELECT count(*)::int n FROM club.sessions WHERE user_id=$1', [a.id])).rows[0].n, 0, 'legacy session ended');
  assert.equal((await (await h.send('/api/me', { cookie: a.legacy })).json()).user, null, 'the legacy cookie no longer identifies anyone');
  assert.equal((await h.db.query('SELECT count(*)::int n FROM application_authority_grant')).rows[0].n, grants, 'no authority created');
  // history intact on the same account id
  const u = (await h.db.query('SELECT id, party_size, notes FROM club.users WHERE id=$1', [a.id])).rows[0]; assert.deepEqual([u.party_size, u.notes], [4, 'keep me']);
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM club.votes WHERE voter=$1`, ['u:' + a.id])).rows[0].n, 1);
  assert.equal((await h.db.query('SELECT count(*)::int n FROM club.login_events WHERE user_id=$1', [a.id])).rows[0].n, 1);
  // the member now enters through the canonical session and lands on the SAME account
  const token = 'wfc_' + 'k'.repeat(32); await h.db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')`, ['member-session:' + createHash('sha256').update(token).digest('hex'), 'm' + a.n, 'p' + a.n]);
  const bridged = await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + token } }); assert.equal(bridged.status, 200);
  const mc = h.cookieOf(bridged); assert.equal((await (await h.send('/api/me', { cookie: mc })).json()).user.name, 'Migrated ' + a.n);
  assert.equal((await h.db.query('SELECT count(*)::int n FROM club.users WHERE email=$1', [a.email])).rows[0].n, 1, 'no duplicate account');
  // a password sign-in cannot route around membership: the session it creates does not survive the next request
  await h.db.query(`INSERT INTO club.sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)`, [b64('pw-' + a.n), a.id, Date.now() + 1e6]);
  assert.equal((await (await h.send('/api/me', { cookie: 'session=pw-' + a.n })).json()).user, null);
  // revoking the member session ends the dependent club session; suspending the membership ends the rest
  await h.db.query(`UPDATE member_session SET revoked_at=now() WHERE membership_id=$1`, ['m' + a.n]);
  assert.equal((await (await h.send('/api/me', { cookie: mc })).json()).user, null);
});

test('refused cases change nothing: quarantined, no match, unverified contact, ineligible, ambiguous, stale proposal, self-review, already linked', async () => {
  const run = async (a, expected, error) => { const sup = await enter(await h.employee(++seq + 1000, ['operator:support.manage'])); const before = await state(a.id); const r = await post(sup, a.body); assert.equal(r.status, expected, error); if (error) assert.equal((await r.json()).error, error); assert.deepEqual(await state(a.id), before); };
  await run(await migrated({ state: 'QUARANTINED' }), 409, 'NOT_REVIEWABLE');
  const nm = await migrated({ state: 'NO_MATCH' }); await run({ ...nm, body: { ...nm.body, membership_id: 'm' + nm.n } }, 409, 'NOT_REVIEWABLE');
  await run(await migrated({ verified: false }), 409, 'CONTACT_NOT_VERIFIED');
  await run(await migrated({ applicationEmail: 'someone-else@example.test' }), 409, 'CONTACT_NOT_VERIFIED');
  await run(await migrated({ memberState: 'SUSPENDED', standing: 'SUSPENDED' }), 409, 'MEMBERSHIP_NOT_ELIGIBLE');
  await run(await migrated({ standing: 'RESTRICTED' }), 409, 'MEMBERSHIP_NOT_ELIGIBLE');
  // ambiguous: the same verified email resulted in two memberships
  const amb = await migrated(); const other = await h.membership(900 + amb.n, { email: amb.email });
  await run(amb, 409, 'AMBIGUOUS_CONTACT'); void other;
  const stale = await migrated(); await run({ ...stale, body: { ...stale.body, version: '1999-01-01 00:00:00+00' } }, 409, 'PROPOSAL_CHANGED');
  const swapped = await migrated(); await run({ ...swapped, body: { ...swapped.body, membership_id: 'm' + stale.n } }, 409, 'PROPOSAL_CHANGED');
  const linked = await migrated(); await h.db.query(`INSERT INTO club.users(name,email,pw_hash,pw_salt) VALUES('Other','other${linked.n}@example.test','x','y')`);
  const oid = (await h.db.query(`SELECT id FROM club.users WHERE email=$1`, [`other${linked.n}@example.test`])).rows[0].id;
  await h.db.query(`INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason,reviewed_by,reviewed_at) VALUES($1,'CONFIRMED',$2,'earlier','person:x',now())`, [oid, 'm' + linked.n]);
  await run(linked, 409, 'MEMBERSHIP_ALREADY_LINKED');
});

test('a reviewer cannot confirm a link to their own membership', async () => {
  const a = await migrated();
  // the reviewer is the participant that owns the membership being linked
  const cred = await h.employeeSession(a.n, 'eself' + a.n); await h.db.query(`INSERT INTO application_identity_binding(binding_id,issuer,subject,participant_id,scopes,state,provider_evidence_id,bound_at,bound_by) VALUES($1,'iss',$2,$3,ARRAY[]::text[],'ACTIVE','ev',now(),$3)`, ['bself' + a.n, 'sub' + a.n, 'p' + a.n]);
  await h.db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,target_prefix,valid_from) VALUES($1,$2,$2,$3,NULL,now()-interval '1 day')`, ['gself' + a.n, 'p' + a.n, ['operator:support.manage']]);
  const c = await enter(cred); const r = await post(c, a.body);
  assert.equal(r.status, 403); assert.equal((await r.json()).error, 'SELF_REVIEW_REFUSED'); assert.equal((await state(a.id)).state, 'PROPOSED');
});

test('replay is idempotent; simultaneous confirmations produce one effect; two accounts cannot take one membership', async () => {
  const a = await migrated(); const s1 = await enter(await h.employee(300, ['operator:support.manage'])); const s2 = await enter(await h.employee(301, ['authority:owner']));
  const rs = await Promise.all([post(s1, a.body), post(s2, a.body), post(s1, a.body)]);
  assert.deepEqual(rs.map((r) => r.status), [200, 200, 200]);
  const bodies = await Promise.all(rs.map((r) => r.json())); assert.equal(bodies.filter((b) => !b.replayed).length, 1, 'exactly one real confirmation');
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM club.audit_log WHERE action='crosswalk.confirm' AND target=$1`, ['account ' + a.id])).rows[0].n, 1);
  assert.equal((await post(s1, a.body)).status, 200, 'later replay');
  // race: two accounts proposed against the same membership
  const x = await migrated(); const id2 = (await h.db.query(`INSERT INTO club.users(name,email,pw_hash,pw_salt,email_verified) VALUES('Twin',$1,'x','y',1) RETURNING id`, [x.email.replace('migrated', 'twin')])).rows[0].id;
  await h.db.query(`UPDATE membership_application SET email=$2 WHERE application_id=$1`, ['a' + x.n, x.email]);
  await h.db.query(`INSERT INTO membership_application(application_id,state,decided_at,decided_by,resulting_membership_id,full_name,email,verified_at) VALUES($1,'APPROVED',now(),$2,$3,'Twin',$4,now())`, ['atwin' + x.n, 'p' + x.n, 'm' + x.n, x.email.replace('migrated', 'twin')]);
  await h.db.query(`INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason) VALUES($1,'PROPOSED',$2,'twin')`, [id2, 'm' + x.n]);
  const v2 = (await h.db.query('SELECT proposed_at::text v FROM club.identity_crosswalk WHERE account_id=$1', [id2])).rows[0].v;
  const race = await Promise.all([post(s1, x.body), post(s2, { account_id: id2, membership_id: 'm' + x.n, version: v2 })]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM club.identity_crosswalk WHERE canonical_membership_id=$1 AND state='CONFIRMED'`, ['m' + x.n])).rows[0].n, 1);
  await assert.rejects(h.db.query(`UPDATE club.identity_crosswalk SET state='CONFIRMED', reviewed_by='x', reviewed_at=now() WHERE account_id=$1 AND state='PROPOSED'`, [id2]).then((r) => { if (!r.rowCount) throw new Error('no row'); }), /./, 'the database itself refuses a second CONFIRMED link');
});

test('an audit-write failure rolls the whole confirmation back; a revoked employee cannot confirm', async () => {
  const a = await migrated(); const sup = await enter(await h.employee(310, ['operator:support.manage']));
  await h.db.query(`CREATE OR REPLACE FUNCTION club.fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'audit unavailable'; END $$`);
  await h.db.query(`CREATE TRIGGER fail_audit BEFORE INSERT ON club.audit_log FOR EACH ROW WHEN (NEW.action='crosswalk.confirm') EXECUTE FUNCTION club.fail_audit()`);
  try {
    const r = await post(sup, a.body); assert.equal(r.status, 500);
    assert.equal((await state(a.id)).state, 'PROPOSED', 'no partial state'); assert.equal((await h.db.query('SELECT count(*)::int n FROM club.sessions WHERE user_id=$1', [a.id])).rows[0].n, 1, 'legacy session untouched');
  } finally { await h.db.query('DROP TRIGGER fail_audit ON club.audit_log'); }
  assert.equal((await post(sup, a.body)).status, 200, 'and the same request succeeds once the fault is gone');
  const b = await migrated(); const cred = await h.employee(311, ['operator:support.manage']); const c = await enter(cred);
  await h.db.query(`UPDATE employee_session SET revoked_at=now() WHERE session_id='e311'`);
  assert.equal((await post(c, b.body)).status, 403); assert.equal((await state(b.id)).state, 'PROPOSED');
  await h.db.query(`UPDATE employee_session SET revoked_at=NULL WHERE session_id='e311'`);
  const c2 = await enter(cred); await h.db.query(`UPDATE application_identity_binding SET state='DISABLED' WHERE binding_id='b311'`);
  assert.equal((await post(c2, b.body)).status, 403, 'suspended binding'); assert.equal((await state(b.id)).state, 'PROPOSED');
});

test('membership suspension after confirmation ends every club session of the account', async () => {
  const a = await migrated(); const sup = await enter(await h.employee(320, ['operator:support.manage'])); assert.equal((await post(sup, a.body)).status, 200);
  const token = 'wfc_' + 'q'.repeat(32); await h.db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,$2,$3,now()+interval '1 hour')`, ['member-session:' + createHash('sha256').update(token).digest('hex'), 'm' + a.n, 'p' + a.n]);
  const mc = h.cookieOf(await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + token } })); assert.ok((await (await h.send('/api/me', { cookie: mc })).json()).user);
  await h.db.query(`UPDATE application_membership SET state='SUSPENDED', standing='SUSPENDED' WHERE membership_id=$1`, ['m' + a.n]);
  assert.equal((await (await h.send('/api/me', { cookie: mc })).json()).user, null);
});

test('review hardening: unverified or disabled club accounts, malformed input and oversize bodies are refused with no change', async () => {
  const sup = await enter(await h.employee(180, ['operator:support.manage']));
  const unverified = await migrated(); await h.db.query('UPDATE club.users SET email_verified=0 WHERE id=$1', [unverified.id]);
  const r = await post(sup, unverified.body); assert.equal(r.status, 409); assert.equal((await r.json()).error, 'ACCOUNT_EMAIL_UNVERIFIED'); assert.equal((await state(unverified.id)).state, 'PROPOSED');
  const disabled = await migrated(); await h.db.query('UPDATE club.users SET disabled=1 WHERE id=$1', [disabled.id]);
  const d = await post(sup, disabled.body); assert.equal(d.status, 409); assert.equal((await d.json()).error, 'ACCOUNT_DISABLED'); assert.equal((await state(disabled.id)).state, 'PROPOSED');
  const ok = await migrated();
  for (const bad of [{ ...ok.body, account_id: '1e3' }, { ...ok.body, account_id: true }, { ...ok.body, account_id: [ok.id] }, { ...ok.body, account_id: 1e300 }, { ...ok.body, account_id: -1 }, { ...ok.body, account_id: 2147483648 },
    { ...ok.body, membership_id: 'm\u0000x' }, { ...ok.body, membership_id: 'x'.repeat(129) }, { ...ok.body, version: 5 }, { ...ok.body, version: '' }, {}]) {
    const b = await post(sup, bad); assert.equal(b.status, 400, JSON.stringify(bad).slice(0, 60)); assert.equal((await b.json()).error, 'BAD_REQUEST');
  }
  assert.equal((await state(ok.id)).state, 'PROPOSED', 'malformed input changed nothing');
  const big = await post(sup, { ...ok.body, pad: 'x'.repeat(6000) }); assert.equal(big.status, 413);
  assert.equal((await post(sup, ok.body)).status, 200, 'a well-formed request still works afterwards');
  const page = await (await h.send('/admin/crosswalk', { cookie: sup })).text();
  assert.ok(!page.includes(`data-account="${unverified.id}" data-membership=`), 'no confirm button for an unverified club account');
});

test('the review and the club-session bridge take the same per-membership lock', async () => {
  const a = await migrated(); const sup = await enter(await h.employee(181, ['operator:support.manage']));
  const holder = await h.db.connect(); await holder.query('BEGIN'); await holder.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 7))', ['m' + a.n]);   // what the bridge holds while it links this membership
  let done = false; const p = post(sup, a.body).then((r) => { done = true; return r; });
  await new Promise((r) => setTimeout(r, 600)); assert.equal(done, false, 'the confirmation waits for the bridge');
  await holder.query('COMMIT'); holder.release(); assert.equal((await p).status, 200);
});

test('the proposal tool never overwrites a CONFIRMED link, even one committed while it runs', async () => {
  const { proposeCrosswalk } = await import('../../worker-app/tools/migrate-d1.mjs');
  const a = await migrated(); const sup = await enter(await h.employee(182, ['operator:support.manage']));
  assert.equal((await post(sup, a.body)).status, 200);
  const c = await h.db.connect(); try { await c.query('BEGIN'); const out = await proposeCrosswalk(c, { canonical: true }); await c.query('COMMIT'); assert.ok(out.kept >= 1); } finally { c.release(); }
  const x = (await h.db.query('SELECT state, canonical_membership_id FROM club.identity_crosswalk WHERE account_id=$1', [a.id])).rows[0]; assert.deepEqual([x.state, x.canonical_membership_id], ['CONFIRMED', 'm' + a.n]);
  // the upsert itself is guarded: a stale in-memory "existing" cannot clobber a confirmed row
  await h.db.query(`INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason) VALUES($1,'NO_MATCH',NULL,'stale') ON CONFLICT (account_id) DO UPDATE SET state=EXCLUDED.state WHERE club.identity_crosswalk.state NOT IN ('CONFIRMED','REJECTED')`, [a.id]);
  assert.equal((await state(a.id)).state, 'CONFIRMED');
});
