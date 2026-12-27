// Employee administration of the club site: canonical employee authentication, independent of membership, per-route scopes,
// bound to the employee session actually presented, re-checked on every request. Real canonical schema, scratch database, no network.
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { startHarness } from './club-harness.mjs';

let h;
before(async () => { assert.ok(process.env.DATABASE_URL, 'set DATABASE_URL'); h = await startHarness({ employeeMode: 'canonical' }); });
after(async () => { await h?.close(); });

const OWNER = ['authority:owner'];
const status = async (path, cookie, extra) => (await h.send(path, { cookie, ...extra })).status;
const enter = async (c) => { const r = await h.enterEmployee(c); assert.equal(r.status, 200, 'entry should succeed'); return h.cookieOf(r); };
const can = async (cookie, area) => (await Promise.all(
  { catalog: ['/admin/items'], broadcast: ['/admin/announcements', '/admin/events'], support: ['/admin/members', '/admin/sessions', '/admin/audit'] }[area].map((p) => status(p, cookie)))).every((s) => s === 200);

test('an Owner with no membership administers every area', async () => {
  const cred = await h.employee(1, OWNER); const c = await enter(cred);
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM application_membership WHERE participant_id='p1'`)).rows[0].n, 0, 'no membership exists, and none is created');
  for (const a of ['catalog', 'broadcast', 'support']) assert.ok(await can(c, a), a);
  assert.equal((await h.db.query('SELECT count(*)::int n FROM application_membership')).rows[0].n, 0);
  assert.equal((await h.db.query('SELECT count(*)::int n FROM club.users')).rows[0].n, 0, 'no club account is created for an employee');
});

test('a scoped employee without membership can use only the areas their scope covers, and writes are attributed to the employee', async () => {
  const cred = await h.employee(2, ['operator:catalog.manage']); const c = await enter(cred);
  assert.ok(await can(c, 'catalog')); assert.ok(!(await can(c, 'broadcast'))); assert.ok(!(await can(c, 'support')));
  assert.equal(await status('/admin/audit', c), 404); assert.equal(await status('/admin/members', c), 404);
  const save = await h.send('/api/items/save', { method: 'POST', cookie: c, body: JSON.stringify({ name: 'Rice', unit: '1 kg', benchmark: '12.50', member: '10', sort: 1, available: true }) });
  assert.equal(save.status, 200);
  assert.equal((await h.send('/api/announcements/save', { method: 'POST', cookie: c, body: JSON.stringify({ title: 't', body: 'b', published: false }) })).status, 403);
  assert.equal((await h.send('/api/members/disable', { method: 'POST', cookie: c, body: JSON.stringify({ id: 1, disabled: true }) })).status, 403, 'catalog authority grants no account-security rights');
  assert.equal((await h.send('/api/sessions/revoke', { method: 'POST', cookie: c, body: JSON.stringify({ user_id: 1 }) })).status, 403);
  assert.equal((await h.send('/api/members/role', { method: 'POST', cookie: c, body: JSON.stringify({ id: 1, admin: true }) })).status, 403);
  const a = (await h.db.query(`SELECT actor_id, actor_email, action FROM club.audit_log WHERE action LIKE 'item.%' ORDER BY id DESC LIMIT 1`)).rows[0];
  assert.equal(a.actor_email, 'employee:p2'); assert.equal(a.actor_id, null);
});

test('each area maps to its own scope: broadcast alone, support alone', async () => {
  const b = await enter(await h.employee(3, ['operator:broadcast.manage']));
  assert.ok(await can(b, 'broadcast')); assert.ok(!(await can(b, 'catalog'))); assert.ok(!(await can(b, 'support')));
  const ann = await h.send('/api/announcements/save', { method: 'POST', cookie: b, body: JSON.stringify({ title: 'Hello', body: 'World', published: false }) }); assert.equal(ann.status, 200, await ann.text());
  const ev = await h.send('/api/events/save', { method: 'POST', cookie: b, body: JSON.stringify({ title: 'Pickup', starts_at: '2027-02-01T10:00', published: false }) }); assert.ok([200, 400].includes(ev.status));
  const s = await enter(await h.employee(4, ['operator:support.manage']));
  assert.ok(await can(s, 'support')); assert.ok(!(await can(s, 'catalog'))); assert.ok(!(await can(s, 'broadcast')));
});

test('a member without employee authority cannot administer, and a member cookie never carries employee authority', async () => {
  const t = await h.membership(5); const r = await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + t } }); assert.equal(r.status, 200);
  const mc = h.cookieOf(r);
  for (const p of ['/admin/items', '/admin/announcements', '/admin/members', '/admin/audit']) assert.equal(await status(p, mc), 404, p);
  assert.equal((await h.enterEmployee({ oidc: 'Bearer oidc:iss|nobody', session: 'x' })).status, 401, 'no employee session presented');
  assert.equal(await status('/admin/items', mc, { headers: { 'x-club-employee': 'all' } }), 404, 'a client-supplied internal header is stripped');
});

test('dual role: the two paths stay separate and a live employee session is not reused implicitly', async () => {
  const mt = await h.membership(6); const cred = await h.employee(6, OWNER);
  const mc = h.cookieOf(await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + mt } }));
  assert.equal(await status('/admin/items', mc), 404, 'member cookie + a live employee session in the database is still not an administrator');
  assert.equal((await h.enterEmployee({ oidc: cred.oidc, session: 'wfc-employee-v1.' + cred.sid + '.forged' })).status, 401, 'unsigned reference to the live session');
  assert.equal((await h.send('/api/club-employee-session', { method: 'POST', headers: { authorization: 'Bearer ' + mt } })).status, 401, 'a member token is not employee authentication');
  assert.equal((await h.send('/api/club-employee-session', { method: 'POST', headers: { authorization: cred.oidc } })).status, 401, 'identity without the employee session');
  const ec = await enter(cred);
  assert.equal(await status('/admin/items', ec), 200);
  assert.equal((await (await h.send('/api/me', { cookie: ec })).json()).user, null, 'the employee cookie carries no member features');
  assert.equal(await status('/account', ec), 302, 'and /account still sends it to member login');
  assert.equal((await (await h.send('/api/me', { cookie: mc })).json()).user.name, 'Person 6', 'the member cookie works as a member');
  assert.equal(await status('/admin/items', [mc, ec].join('; ')), 200, 'only the employee cookie confers administration');
});

test('employee credentials must belong together: another person\'s session, identity or binding fails closed', async () => {
  const a = await h.employee(7, OWNER), b = await h.employee(8, OWNER);
  assert.equal((await h.enterEmployee({ oidc: a.oidc, session: b.session })).status, 403, 'A\'s identity with B\'s live session');
  assert.equal((await h.enterEmployee({ oidc: 'Bearer oidc:other|sub7', session: a.session })).status, 403, 'same subject, wrong issuer');
  await h.db.query(`UPDATE application_identity_binding SET state='DISABLED' WHERE binding_id='b7'`);
  assert.equal((await h.enterEmployee(a)).status, 403, 'binding disabled');
});

test('revocation, expiry and grant limits end access on the next request and fail closed', async () => {
  const cred = await h.employee(9, OWNER); const c = await enter(cred); assert.equal(await status('/admin/items', c), 200);
  const gate = async (label, breakIt, fix) => { await h.db.query(breakIt); assert.equal(await status('/admin/items', c), 404, label); assert.equal(await status('/admin/members', c), 404, label + ' (all areas)'); await h.db.query(fix); };
  await gate('employee session revoked', `UPDATE employee_session SET revoked_at=now() WHERE session_id='e9'`, `UPDATE employee_session SET revoked_at=NULL WHERE session_id='e9'`);
  // the cookie row is deleted when access is lost; a fresh entry is required (and works once the cause is gone)
  const c2 = await enter(cred); assert.equal(await status('/admin/items', c2), 200);
  await h.db.query(`UPDATE application_authority_grant SET revoked_at=now() WHERE grant_id='g9'`); assert.equal(await status('/admin/items', c2), 404, 'grant revoked');
  await h.db.query(`UPDATE application_authority_grant SET revoked_at=NULL WHERE grant_id='g9'`);
  const c3 = await enter(cred); await h.db.query(`UPDATE employee_session SET issued_at=now()-interval '2 hours', expires_at=now()-interval '1 second' WHERE session_id='e9'`); assert.equal(await status('/admin/items', c3), 404, 'employee session expired');
  assert.equal((await h.enterEmployee(cred)).status, 403, 'and cannot be re-entered');
  await h.db.query(`UPDATE employee_session SET issued_at=now(), expires_at=now()+interval '1 hour' WHERE session_id='e9'`);
  const c4 = await enter(cred); await h.db.query(`UPDATE application_authority_grant SET valid_until=now()-interval '1 second' WHERE grant_id='g9'`); assert.equal(await status('/admin/items', c4), 404, 'grant expired');
});

test('a grant limited to a target (or lacking the scope) cannot operate club administration', async () => {
  assert.equal((await h.enterEmployee(await h.employee(10, OWNER, { targetPrefix: 'some:target' }))).status, 403, 'target-scoped authority is not global authority');
  assert.equal((await h.enterEmployee(await h.employee(11, ['operator:orders.read']))).status, 403, 'an unrelated scope');
  assert.equal((await h.enterEmployee(await h.employee(12, ['operator:catalog.manage'], { scopes: [] }))).status, 200, 'the grant decides the club scopes (the binding scopes list only gates member scopes)');
});

test('membership restrictions and employee revocation are independent of each other', async () => {
  const mt = await h.membership(13); const cred = await h.employee(13, ['operator:catalog.manage', 'operator:support.manage']);
  const mc = h.cookieOf(await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + mt } })); const ec = await enter(cred);
  assert.equal(await status('/admin/items', ec), 200);
  await h.db.query(`UPDATE application_membership SET state='SUSPENDED', standing='SUSPENDED' WHERE membership_id='m13'`);
  assert.equal((await (await h.send('/api/me', { cookie: mc })).json()).user, null, 'member capability restricted');
  assert.equal(await status('/admin/items', ec), 200, 'independently authorized employee duties continue');
  await h.db.query(`UPDATE application_membership SET state='ACTIVE', standing='ACTIVE' WHERE membership_id='m13'`);
  const mt2 = await (async () => { const t = 'wfc_' + 'z'.repeat(32); await h.db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,'m13','p13',now()+interval '1 hour')`, ['member-session:' + (await import('./club-harness.mjs')).hex(t)]); return t; })();
  const mc2 = h.cookieOf(await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + mt2 } }));
  await h.db.query(`UPDATE employee_session SET revoked_at=now() WHERE session_id='e13'`);
  assert.equal(await status('/admin/items', ec), 404, 'employee authority removed');
  assert.equal((await (await h.send('/api/me', { cookie: mc2 })).json()).user.name, 'Person 13', 'member access untouched');
});

test('anonymous, forged and cross-account requests stay denied', async () => {
  assert.equal(await status('/admin/items'), 404); assert.equal(await status('/admin/items', 'emp_session=' + 'f'.repeat(43)), 404);
  assert.equal((await h.send('/api/items/save', { method: 'POST', body: '{"name":"x"}' })).status, 403);
  const a = await enter(await h.employee(14, ['operator:catalog.manage'])); const b = await enter(await h.employee(15, ['operator:broadcast.manage']));
  assert.equal(await status('/admin/announcements', a), 404, 'A\'s cookie has A\'s scopes only'); assert.equal(await status('/admin/items', b), 404);
  assert.equal((await h.send('/api/club-employee-session', { method: 'POST', origin: 'https://evil.test', headers: { authorization: 'Bearer oidc:iss|sub14' } })).status, 403, 'cross-origin entry');
  const out = await h.send('/api/club-employee-logout', { method: 'POST', cookie: a }); assert.equal(out.status, 200);
  assert.equal(await status('/admin/items', a), 404, 'logout removes the server-side binding');
});

test('Owner protection: an account of an Owner (or of the actor) cannot be disabled by support staff', async () => {
  const mt = await h.membership(16); const ownerCred = await h.employee(16, OWNER);
  const mc = h.cookieOf(await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + mt } }));
  const ownerAcct = (await h.db.query(`SELECT account_id FROM club.identity_crosswalk WHERE canonical_membership_id='m16'`)).rows[0].account_id;
  const support = await enter(await h.employee(17, ['operator:support.manage']));
  assert.equal((await h.send('/api/members/disable', { method: 'POST', cookie: support, body: JSON.stringify({ id: ownerAcct, disabled: true }) })).status, 403);
  assert.equal((await h.db.query('SELECT disabled FROM club.users WHERE id=$1', [ownerAcct])).rows[0].disabled, 0);
  const plain = await h.membership(18); const pc = h.cookieOf(await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + plain } }));
  const plainAcct = (await h.db.query(`SELECT account_id FROM club.identity_crosswalk WHERE canonical_membership_id='m18'`)).rows[0].account_id;
  assert.equal((await h.send('/api/members/disable', { method: 'POST', cookie: support, body: JSON.stringify({ id: plainAcct, disabled: true }) })).status, 200);
  assert.equal((await (await h.send('/api/me', { cookie: pc })).json()).user, null, 'disabled member signed out');
  void ownerCred; void mc;
});

test('a human-confirmed crosswalk: the legacy password-era session does not survive, the canonical member session is held to membership rules, employee duties are unaffected', async () => {
  const mt0 = await h.membership(19); const cred = await h.employee(19, ['operator:catalog.manage']);
  const id = (await h.db.query(`INSERT INTO club.users(name,email,pw_hash,pw_salt,email_verified) VALUES('Person 19','m19@example.test','x','y',1) RETURNING id`)).rows[0].id;
  await h.db.query(`INSERT INTO club.identity_crosswalk(account_id,state,canonical_membership_id,reason,reviewed_by,reviewed_at) VALUES($1,'CONFIRMED','m19','human review','person:reviewer',now())`, [id]);
  const tok = 'legacy-' + 'q'.repeat(40);
  const { createHash } = await import('node:crypto');
  await h.db.query(`INSERT INTO club.sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)`, [createHash('sha256').update(tok).digest('base64'), id, Date.now() + 3600_000]);
  const ec = await enter(cred);
  assert.equal((await (await h.send('/api/me', { cookie: 'session=' + tok })).json()).user, null, 'a session that was not opened from a member session does not outlive the confirmation');
  const mc = h.cookieOf(await h.send('/api/club-session', { method: 'POST', headers: { authorization: 'Bearer ' + mt0 } }));
  assert.equal((await (await h.send('/api/me', { cookie: mc })).json()).user.name, 'Person 19', 'the canonical member session attaches to the existing account');
  await h.db.query(`UPDATE application_membership SET state='SUSPENDED', standing='SUSPENDED' WHERE membership_id='m19'`);
  assert.equal((await (await h.send('/api/me', { cookie: mc })).json()).user, null, 'suspension ends the member session');
  assert.equal((await h.db.query('SELECT count(*)::int n FROM club.sessions WHERE user_id=$1', [id])).rows[0].n, 0);
  assert.equal(await status('/admin/items', ec), 200, 'employee duties continue');
});
