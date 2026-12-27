// One identity: a canonical member session opens the club pages; nothing else links an account to a membership.
// Creates its own scratch database from DATABASE_URL (needs CREATE DATABASE), applies every canonical migration, and drops it afterwards.
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createApp } from '../../server/app.mjs';
import { mountClub } from '../../worker-app/mount.mjs';
import { migrate } from '../../scripts/migrate.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const { rewrites } = JSON.parse(readFileSync(at('../../vercel.json'), 'utf8'));
const ORIGIN = 'https://club.test'; process.env.PUBLIC_ORIGIN = ORIGIN;
const hex = (v) => createHash('sha256').update(v).digest('hex');
const NAME = 'club_bridge_test_' + randomBytes(4).toString('hex');
let admin, db, dbUrl, ext, server, base, cookieGate;

before(async () => {
  assert.ok(process.env.DATABASE_URL, 'set DATABASE_URL');
  admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  await admin.query(`CREATE DATABASE ${NAME}`);
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + NAME; dbUrl = u.toString();
  await migrate({ connectionString: dbUrl, log: () => {} });
  db = new pg.Pool({ connectionString: dbUrl, max: 2 });
  const env = { APP_ENV: 'preview', SITE_PASSWORD: 'rehearsal-pw', DATABASE_URL: dbUrl, CLUB_SITE_ENABLED: 'true', PUBLIC_ORIGIN: ORIGIN, MAIL_MODE: 'log', TURNSTILE_SECRET: 's' };
  ext = await mountClub(env);
  server = createApp({ env, apiDir: at('../../api'), publicDir: at('../../public'), rewrites, extension: ext });
  await new Promise((r) => server.listen(0, r)); base = `http://127.0.0.1:${server.address().port}`;
  const g = await fetch(base + '/_site-gate', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=rehearsal-pw' });
  cookieGate = g.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
});
after(async () => { server?.closeAllConnections(); server?.close(); await ext?.close(); await db?.end(); await admin?.query(`DROP DATABASE IF EXISTS ${NAME}`); await admin?.end(); });

const post = (path, { token, origin = ORIGIN, cookie = '' } = {}) => fetch(base + path, { method: 'POST', redirect: 'manual', headers: { origin, cookie: [cookieGate, cookie].filter(Boolean).join('; '), 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: '{}' });
const get = (path, cookie = '') => fetch(base + path, { redirect: 'manual', headers: { cookie: [cookieGate, cookie].filter(Boolean).join('; ') } });
const sc = (r) => r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');

async function member(n, { state = 'ACTIVE', standing = 'ACTIVE', email = `m${n}@example.test`, verified = true } = {}) {
  await db.query(`INSERT INTO application_participant(participant_id,kind) VALUES($1,'PERSON')`, ['p' + n]);
  await db.query(`INSERT INTO application_membership(membership_id,participant_id,state,established_at,eligibility_policy_version,eligibility_evidence_ids,public_member_id,standing) VALUES($1,$2,$3,now(),'v1',ARRAY['e'],$4,$5)`, ['m' + n, 'p' + n, state, '20000000000' + n, standing]);
  await db.query(`INSERT INTO membership_application(application_id,state,decided_at,decided_by,resulting_membership_id,full_name,email,verified_at) VALUES($1,'APPROVED',now(),$2,$3,$4,$5,$6)`, ['a' + n, 'p' + n, 'm' + n, `Member ${n}`, email, verified ? new Date() : null]);
  const token = 'wfc_' + randomBytes(24).toString('base64url');
  await db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,$2,$3,now()+interval '2 hours')`, [`member-session:${hex(token)}`, 'm' + n, 'p' + n]);
  return token;
}

test('rejects: no token, bad token, foreign origin, revoked or expired session, membership not active', async () => {
  assert.equal((await post('/api/club-session')).status, 401);
  assert.equal((await post('/api/club-session', { token: 'wfc_nope' })).status, 401);
  const t = await member(1);
  assert.equal((await post('/api/club-session', { token: t, origin: 'https://evil.test' })).status, 403);
  await db.query(`UPDATE member_session SET state='REVOKED' WHERE membership_id='m1'`);
  assert.equal((await post('/api/club-session', { token: t })).status, 401);
  const pre = await member(2, { state: 'INACTIVE', standing: 'INITIAL_FEE_DUE' });
  assert.equal((await post('/api/club-session', { token: pre })).status, 403, 'an account or number alone grants nothing; settlement comes first');
  const rest = await member(3, { standing: 'RESTRICTED' });
  assert.equal((await post('/api/club-session', { token: rest })).status, 403);
  assert.equal((await db.query('SELECT count(*)::int n FROM club.users')).rows[0].n, 0, 'no account created by any rejected call');
});

let token4, cookie4;
test('active member: one account, linked by membership id, session bounded by the member session, no password login', async () => {
  token4 = await member(4);
  const r = await post('/api/club-session', { token: token4 }); assert.equal(r.status, 200); cookie4 = sc(r);
  assert.match(cookie4, /^session=/); assert.match(r.headers.getSetCookie()[0], /HttpOnly; Secure; SameSite=Lax/);
  assert.equal((await post('/api/club-session', { token: token4 })).status, 200);
  assert.equal((await db.query('SELECT count(*)::int n FROM club.users')).rows[0].n, 1, 'second call reuses the account');
  const x = (await db.query('SELECT state, canonical_membership_id m, reviewed_by FROM club.identity_crosswalk')).rows;
  assert.deepEqual(x, [{ state: 'CONFIRMED', m: 'm4', reviewed_by: 'system:member-session' }]);
  const exp = Number((await db.query('SELECT max(expires_at) e FROM club.sessions')).rows[0].e), memberExp = (await db.query(`SELECT extract(epoch from expires_at)*1000 e FROM member_session WHERE membership_id='m4'`)).rows[0].e;
  assert.ok(Math.abs(exp - memberExp) < 2000, 'club session expiry equals member session expiry');
  const me = await (await get('/api/me', cookie4)).json(); assert.equal(me.user.name, 'Member 4');
  assert.equal((await get('/account', cookie4)).status, 200);
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { origin: ORIGIN, cookie: cookieGate, 'content-type': 'application/json' }, body: JSON.stringify({ email: 'm4@example.test', password: 'anything-at-all' }) });
  assert.equal(login.status, 401, 'bridged account has no usable password');
});

test('club signup is retired; /join stays the one enrollment journey', async () => {
  const r = await post('/api/signup'); assert.equal(r.status, 410); assert.equal((await r.json()).redirect, '/join');
  assert.equal((await get('/join')).status, 200);
});

test('a member who is later suspended loses club access on the next request, and cannot get back in', async () => {
  await db.query(`UPDATE application_membership SET state='SUSPENDED', standing='SUSPENDED' WHERE membership_id='m4'`);
  assert.equal((await (await get('/api/me', cookie4)).json()).user, null);
  assert.equal((await db.query('SELECT count(*)::int n FROM club.sessions')).rows[0].n, 0);
  assert.equal((await post('/api/club-session', { token: token4 })).status, 403);
});

test('an existing club account with the same verified email is not taken over: review required, nothing created', async () => {
  await db.query(`INSERT INTO club.users(name,email,pw_hash,pw_salt,email_verified) VALUES('Legacy','shared@example.test','h','s',1)`);
  const t = await member(5, { email: 'SHARED@example.test' });
  const r = await post('/api/club-session', { token: t }); assert.equal(r.status, 409); assert.equal((await r.json()).error, 'CLUB_ACCOUNT_REVIEW_REQUIRED');
  assert.equal((await db.query(`SELECT count(*)::int n FROM club.users WHERE lower(email)='shared@example.test'`)).rows[0].n, 1);
  assert.equal((await db.query(`SELECT count(*)::int n FROM club.identity_crosswalk WHERE canonical_membership_id='m5'`)).rows[0].n, 0);
});

test('unverified application email is never used; phone-style member gets a non-routable placeholder', async () => {
  const t = await member(6, { email: 'unverified@example.test', verified: false });
  assert.equal((await post('/api/club-session', { token: t })).status, 200);
  const u = (await db.query(`SELECT u.email, u.email_verified FROM club.users u JOIN club.identity_crosswalk x ON x.account_id=u.id WHERE x.canonical_membership_id='m6'`)).rows[0];
  assert.match(u.email, /@members\.invalid$/); assert.equal(u.email_verified, 0);
});

test('a disabled club account is refused, and concurrent first calls create one account', async () => {
  const t = await member(7);
  const rs = await Promise.all([1, 2, 3, 4].map(() => post('/api/club-session', { token: t })));
  assert.ok(rs.every((r) => r.status === 200));
  assert.equal((await db.query(`SELECT count(*)::int n FROM club.identity_crosswalk WHERE canonical_membership_id='m7'`)).rows[0].n, 1);
  await db.query(`UPDATE club.users SET disabled=1 WHERE id=(SELECT account_id FROM club.identity_crosswalk WHERE canonical_membership_id='m7')`);
  assert.equal((await post('/api/club-session', { token: t })).status, 403);
});

test('member number is untouched', async () => {
  assert.equal((await db.query(`SELECT public_member_id p FROM application_membership WHERE membership_id='m4'`)).rows[0].p, '200000000004');
});

// ---- Regression: canonical session revocation, and canonical-only club administration ----------------------------

async function extraMemberSession(n) {
  const token = 'wfc_' + randomBytes(24).toString('base64url');
  await db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) SELECT $1,membership_id,participant_id,now()+interval '2 hours' FROM application_membership WHERE membership_id=$2`, [`member-session:${hex(token)}`, 'm' + n]);
  return token;
}
const me = async (cookie) => (await (await get('/api/me', cookie)).json()).user;

test('revoking the member session that opened a club session ends that club session on the next request', async () => {
  const a = await member(20); const b = await extraMemberSession(20);
  const ca = sc(await post('/api/club-session', { token: a })), cb = sc(await post('/api/club-session', { token: b }));
  assert.ok(await me(ca)); assert.ok(await me(cb));
  assert.equal((await db.query(`SELECT count(DISTINCT user_id)::int n FROM club.sessions s JOIN club.identity_crosswalk x ON x.account_id=s.user_id WHERE x.canonical_membership_id='m20'`)).rows[0].n, 1, 'one account, two sessions');
  await db.query(`UPDATE member_session SET revoked_at=now() WHERE session_id=$1`, [`member-session:${hex(a)}`]);
  assert.equal(await me(ca), null, 'revoked (revoked_at)');
  assert.ok(await me(cb), 'the other member session is unaffected');
  assert.equal((await db.query(`SELECT count(*)::int n FROM club.sessions WHERE member_session_id=$1`, [`member-session:${hex(a)}`])).rows[0].n, 0, 'row deleted, not just hidden');
  await db.query(`UPDATE member_session SET state='REVOKED' WHERE session_id=$1`, [`member-session:${hex(b)}`]);
  assert.equal(await me(cb), null, 'revoked (state)');
  assert.equal((await post('/api/club-session', { token: a })).status, 401, 'the revoked token cannot open another');
});

test('an expired member session ends its club session', async () => {
  const t = await member(21); const c = sc(await post('/api/club-session', { token: t }));
  assert.ok(await me(c));
  await db.query(`UPDATE member_session SET expires_at=now()-interval '1 second' WHERE membership_id='m21'`);
  assert.equal(await me(c), null);
});

async function employee(n, actions) {
  await db.query(`INSERT INTO application_identity_binding(binding_id,issuer,subject,participant_id,scopes,state,provider_evidence_id,bound_at,bound_by) VALUES($1,'iss',$2,$3,ARRAY['operator:catalog.manage'],'ACTIVE','ev',now(),$3)`, ['b' + n, 'sub' + n, 'p' + n]);
  await db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,valid_from) VALUES($1,$2,$2,$3,now()-interval '1 day')`, ['g' + n, 'p' + n, actions]);
  await db.query(`INSERT INTO employee_session(session_id,participant_id,issued_at,expires_at,step_up_subject,step_up_issuer,step_up_token_iat) VALUES($1,$2,now(),now()+interval '1 hour','s','i',now())`, ['e' + n, 'p' + n]);
}

test('club administration comes only from verified canonical authority, re-checked on every request', async () => {
  const t = await member(30); const c = sc(await post('/api/club-session', { token: t }));
  const admin = async () => (await get('/admin/items', c)).status;
  assert.equal(await admin(), 404, 'a member is not an administrator');
  await assert.rejects(db.query(`UPDATE club.users SET is_admin=1`), /users_is_admin_inert/, 'the stored flag cannot grant anything');
  assert.equal((await post('/api/members/role', { cookie: c })).status, 403 /* not admin */);
  await employee(30, ['operator:catalog.manage']);
  assert.equal(await admin(), 404, 'one operator scope is not enough');
  await db.query(`UPDATE application_authority_grant SET actions=ARRAY['operator:catalog.manage','operator:broadcast.manage'] WHERE grant_id='g30'`);
  assert.equal(await admin(), 200, 'verified grant + employee session + member-session sign-in');
  assert.equal((await post('/api/members/role', { cookie: c })).status, 409, 'role editing is retired');
  await db.query(`UPDATE employee_session SET revoked_at=now() WHERE session_id='e30'`);
  assert.equal(await admin(), 404, 'employee session revoked: effective immediately');
  await db.query(`UPDATE employee_session SET revoked_at=NULL WHERE session_id='e30'`);
  assert.equal(await admin(), 200);
  await db.query(`UPDATE application_authority_grant SET revoked_at=now() WHERE grant_id='g30'`);
  assert.equal(await admin(), 404, 'grant revoked: effective immediately');
  await db.query(`UPDATE application_authority_grant SET revoked_at=NULL WHERE grant_id='g30'`);
  await db.query(`UPDATE application_identity_binding SET state='DISABLED' WHERE binding_id='b30'`);
  assert.equal(await admin(), 404, 'identity binding disabled');
  await db.query(`UPDATE application_identity_binding SET state='ACTIVE' WHERE binding_id='b30'`);
  assert.equal(await admin(), 200);
  await db.query(`UPDATE member_session SET revoked_at=now() WHERE membership_id='m30'`);
  assert.equal(await admin(), 404, 'member session revoked: the administrator is signed out of the club too');
});
