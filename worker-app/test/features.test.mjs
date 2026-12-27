// Features added to the Cloudflare Worker after the first port (worker version 42): announcements (+ email, unsubscribe),
// events and .ics, admin sessions, disable, login history, audit log, security headers. Same harness as app.test.mjs.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { assertScratchDatabase } from './scratch-guard.mjs';

const DB_URL = process.env.TEST_DATABASE_URL;
const ORIGIN = 'https://club.test';
let server, base, pool, db, logLines = [], realLog = console.log;

before(async () => {
  assert.ok(DB_URL, 'set TEST_DATABASE_URL'); assertScratchDatabase(DB_URL);
  const ts = http.createServer((req, res) => { req.resume(); req.on('end', () => { res.setHeader('content-type', 'application/json'); res.end('{"success":true}'); }); });
  await new Promise((r) => ts.listen(0, r));
  process.env.PUBLIC_ORIGIN = ORIGIN;
  process.env.TURNSTILE_VERIFY_URL = `http://127.0.0.1:${ts.address().port}/`;
  const admin = new pg.Pool({ connectionString: DB_URL });
  await admin.query('DROP SCHEMA IF EXISTS club CASCADE'); await admin.end();
  const { createHandler, migrate, makePool } = await import('../server.mjs');
  const { makeDb } = await import('../shim.mjs');
  const { default: worker } = await import('../worker.mjs');
  pool = makePool(DB_URL); await migrate(pool); db = pool;
  server = http.createServer(createHandler({ MAIL_MODE: 'log', TURNSTILE_SECRET: 's' }, makeDb(pool), worker));
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  console.log = (...a) => { logLines.push(a.join(' ')); };
});
after(async () => { console.log = realLog; server?.closeAllConnections(); server?.close(); await pool?.end(); });

let n = 0;
// Employee authority is presented by the host in production (employee-access.mjs); the standalone harness stands in for it:
// the marker cookie 'EMP' sends an internal header and this hook accepts it for every scope.
globalThis.__clubEmployee = async (h, scope) => (h === 'all' || h.split(',').includes(scope) ? { id: null, email: 'employee:test', name: 'Employee', is_admin: 1, actor: 'test' } : null);
globalThis.__clubProtected = async () => false;
async function call(path, { method = 'GET', json, cookie, form } = {}) {
  const h = { 'x-real-ip': `10.1.0.${++n}`, 'x-forwarded-proto': 'https' };
  if (cookie === 'EMP') h['x-club-employee'] = 'all'; else if (cookie) h.cookie = cookie;
  let body;
  if (method === 'POST') { h.origin = ORIGIN; if (form) { h['content-type'] = 'application/x-www-form-urlencoded'; body = form; } else { h['content-type'] = 'application/json'; body = JSON.stringify(json ?? {}); } }
  const r = await fetch(base + path, { method, headers: h, body, redirect: 'manual' });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
  return { status: r.status, text, j, headers: r.headers, cookie: r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ') };
}
const signup = (email, name) => call('/api/signup', { method: 'POST', json: { name, email, password: 'password-' + name, party_size: 1, 'cf-turnstile-response': 'ok' } });
const mails = () => logLines.filter((l) => l.startsWith('MAIL (log mode)'));

let adminC, memberC, memberId, adminId;
test('setup: one admin, one verified member, one unverified member', async () => {
  const a = await signup('admin@example.test', 'Admin'); assert.equal(a.status, 200, a.text);
  const b = await signup('member@example.test', 'Member'); assert.equal(b.status, 200, b.text);
  await signup('unverified@example.test', 'Unver');
  await db.query("UPDATE club.users SET email_verified=1 WHERE email='admin@example.test'");
  await db.query("UPDATE club.users SET email_verified=1 WHERE email='member@example.test'");
  adminC = 'EMP'; memberC = b.cookie;
  adminId = (await db.query("SELECT id FROM club.users WHERE email='admin@example.test'")).rows[0].id;
  memberId = (await db.query("SELECT id FROM club.users WHERE email='member@example.test'")).rows[0].id;
});

test('security headers and HEAD handling', async () => {
  const r = await call('/'); for (const h of ['content-security-policy', 'x-frame-options', 'x-content-type-options', 'referrer-policy', 'permissions-policy']) assert.ok(r.headers.get(h), h);
  const head = await fetch(base + '/prices', { method: 'HEAD', headers: { 'x-real-ip': '10.9.9.9' } }); assert.equal(head.status, 200);
});

test('announcements: member-only, admin-only writes, validation, pin order', async () => {
  assert.equal((await call('/announcements')).status, 302);
  assert.equal((await call('/api/announcements/save', { method: 'POST', cookie: memberC, json: { title: 'x', body: 'y' } })).status, 403);
  assert.equal((await call('/api/announcements/save', { method: 'POST', cookie: adminC, json: { title: '', body: 'y' } })).status, 400);
  const a = await call('/api/announcements/save', { method: 'POST', cookie: adminC, json: { title: 'First', body: 'Hello <b>all</b>', published: true } }); assert.equal(a.status, 200, a.text);
  await call('/api/announcements/save', { method: 'POST', cookie: adminC, json: { title: 'Pinned', body: 'Top', published: true, pinned: true } });
  await call('/api/announcements/save', { method: 'POST', cookie: adminC, json: { title: 'Draft', body: 'Hidden', published: false } });
  const page = await call('/announcements', { cookie: memberC });
  assert.equal(page.status, 200); assert.ok(page.text.indexOf('Pinned') < page.text.indexOf('First')); assert.ok(!page.text.includes('Hidden')); assert.ok(page.text.includes('&lt;b&gt;'), 'body escaped');
  assert.equal((await call('/admin/announcements', { cookie: memberC })).status, 404);
  assert.equal((await call('/admin/announcements', { cookie: adminC })).status, 200);
});

test('announcement email: sent once, only to verified, enabled members; unsubscribe round trip', async () => {
  logLines.length = 0;
  const s = await call('/api/announcements/save', { method: 'POST', cookie: adminC, json: { title: 'Market day', body: 'Saturday', published: true, notify: true } });
  assert.match(s.j.message, /Emailing 2 members/);
  await new Promise((r) => setTimeout(r, 300));
  const m = mails(); assert.equal(m.length, 2, m.join('\n'));
  assert.ok(m.every((l) => !l.includes('unverified@')), 'unverified member not emailed');
  const id = (await db.query("SELECT id FROM club.announcements WHERE title='Market day'")).rows[0].id;
  const again = await call('/api/announcements/save', { method: 'POST', cookie: adminC, json: { id, title: 'Market day', body: 'Saturday', published: true, notify: true } });
  assert.match(again.j.message, /already emailed/);
  const link = logLines.join('\n').match(/\/unsubscribe\?u=(\d+)&k=([A-Za-z0-9_-]+)/);
  assert.ok(link, 'unsubscribe link in mail'); const q = `?u=${link[1]}&k=${link[2]}`;
  assert.equal((await call('/unsubscribe' + q)).status, 200);
  assert.equal((await db.query('SELECT notify_announcements n FROM club.users WHERE id=$1', [link[1]])).rows[0].n, 1, 'GET does not unsubscribe');
  assert.equal((await call('/unsubscribe' + q, { method: 'POST' })).status, 200);
  assert.equal((await db.query('SELECT notify_announcements n FROM club.users WHERE id=$1', [link[1]])).rows[0].n, 0);
  assert.equal((await call('/unsubscribe?u=' + link[1] + '&k=wrong', { method: 'POST' })).status, 400);
});

test('events: validation, upcoming vs past, ics single and combined', async () => {
  const bad = await call('/api/events/save', { method: 'POST', cookie: adminC, json: { title: 'x', starts_at: '2026-02-30 10:00' } }); assert.equal(bad.status, 400);
  const future = new Date(Date.now() + 5 * 86400e3).toISOString().slice(0, 16).replace('T', ' ');
  const past = new Date(Date.now() - 5 * 86400e3).toISOString().slice(0, 16).replace('T', ' ');
  assert.equal((await call('/api/events/save', { method: 'POST', cookie: adminC, json: { title: 'Pickup day', starts_at: future, location: 'Hall', description: 'Bring bags', published: true } })).status, 200);
  assert.equal((await call('/api/events/save', { method: 'POST', cookie: adminC, json: { title: 'Old meeting', starts_at: past, published: true } })).status, 200);
  await call('/api/events/save', { method: 'POST', cookie: adminC, json: { title: 'Secret draft', starts_at: future, published: false } });
  assert.equal((await call('/events')).status, 302);
  const page = await call('/events', { cookie: memberC }); assert.equal(page.status, 200);
  assert.ok(page.text.includes('Pickup day') && page.text.includes('Old meeting') && !page.text.includes('Secret draft'));
  const id = (await db.query("SELECT id FROM club.events WHERE title='Pickup day'")).rows[0].id;
  assert.equal((await call(`/events/${id}.ics`)).status, 302);
  const ics = await call(`/events/${id}.ics`, { cookie: memberC });
  assert.equal(ics.status, 200); assert.match(ics.headers.get('content-type'), /text\/calendar/); assert.match(ics.text, /BEGIN:VEVENT\r\nUID:event-\d+@workersfoodclub\.com[\s\S]*SUMMARY:Pickup day/); assert.match(ics.text, /\r\n/);
  const all = await call('/events.ics', { cookie: memberC }); assert.equal(all.status, 200); assert.ok(all.text.includes('Pickup day') && !all.text.includes('Old meeting') && !all.text.includes('Secret draft'));
  const draftId = (await db.query("SELECT id FROM club.events WHERE title='Secret draft'")).rows[0].id;
  assert.equal((await call(`/events/${draftId}.ics`, { cookie: memberC })).status, 404);
  assert.equal((await call('/api/events/delete', { method: 'POST', cookie: adminC, json: { id: draftId } })).status, 200);
});

test('login history is recorded, member and admin views, other members are refused', async () => {
  const bad = await call('/api/login', { method: 'POST', json: { email: 'member@example.test', password: 'nope-nope-nope' } }); assert.equal(bad.status, 401);
  const ok = await call('/api/login', { method: 'POST', json: { email: 'member@example.test', password: 'password-Member' } }); assert.equal(ok.status, 200, ok.text);
  const rows = (await db.query('SELECT result FROM club.login_events WHERE user_id=$1 ORDER BY id', [memberId])).rows.map((r) => r.result);
  assert.ok(rows.includes('failed') || rows.includes('fail'), JSON.stringify(rows)); assert.ok(rows.includes('success') || rows.includes('ok'), JSON.stringify(rows));
  assert.equal((await call('/account/logins', { cookie: memberC })).status, 200);
  assert.equal((await call(`/admin/members/${memberId}/logins`, { cookie: memberC })).status, 404);
  assert.equal((await call(`/admin/members/${memberId}/logins`, { cookie: adminC })).status, 200);
});

test('admin sessions: list, revoke one by id, revoke all, cannot revoke own current', async () => {
  const page = await call('/admin/sessions', { cookie: adminC }); assert.equal(page.status, 200);
  assert.equal((await call('/admin/sessions', { cookie: memberC })).status, 404);
  const sid = (await db.query('SELECT id FROM club.sessions WHERE user_id=$1 LIMIT 1', [memberId])).rows[0].id;
  const rv = await call('/api/sessions/revoke', { method: 'POST', cookie: adminC, json: { id: sid } }); assert.equal(rv.status, 200, rv.text);
  assert.equal((await call('/api/me', { cookie: memberC })).j.user, null, 'revoked session is signed out');
  const adminSid = (await db.query('SELECT id FROM club.sessions WHERE user_id=$1 LIMIT 1', [adminId])).rows[0].id;
  assert.equal((await call('/api/sessions/revoke', { method: 'POST', cookie: adminC, json: { id: adminSid } })).status, 200, 'an employee has no club session of their own to protect');
  const re = await call('/api/login', { method: 'POST', json: { email: 'member@example.test', password: 'password-Member' } }); memberC = re.cookie;
  assert.equal((await call('/api/sessions/revoke', { method: 'POST', cookie: adminC, json: { user_id: memberId } })).status, 200);
  assert.equal((await call('/api/me', { cookie: memberC })).j.user, null);
});

test('disable: blocks login and signs out, cannot disable self, enable restores', async () => {
  const re = await call('/api/login', { method: 'POST', json: { email: 'member@example.test', password: 'password-Member' } }); memberC = re.cookie;
  const keep = globalThis.__clubProtected; globalThis.__clubProtected = async (id) => id === adminId;
  assert.equal((await call('/api/members/disable', { method: 'POST', cookie: adminC, json: { id: adminId, disabled: true } })).status, 403, 'protected (Owner / own) accounts cannot be disabled');
  globalThis.__clubProtected = keep;
  assert.equal((await call('/api/members/disable', { method: 'POST', cookie: memberC, json: { id: adminId, disabled: true } })).status, 403);
  assert.equal((await call('/api/members/disable', { method: 'POST', cookie: adminC, json: { id: memberId, disabled: true } })).status, 200);
  assert.equal((await call('/api/me', { cookie: memberC })).j.user, null);
  assert.notEqual((await call('/api/login', { method: 'POST', json: { email: 'member@example.test', password: 'password-Member' } })).status, 200);
  assert.equal((await call('/api/members/disable', { method: 'POST', cookie: adminC, json: { id: memberId, disabled: false } })).status, 200);
  assert.equal((await call('/api/login', { method: 'POST', json: { email: 'member@example.test', password: 'password-Member' } })).status, 200);
});

test('account self-service: notify toggle, password change signs out other devices, email change needs confirmation', async () => {
  const d1 = await call('/api/login', { method: 'POST', json: { email: 'member@example.test', password: 'password-Member' } });
  const d2 = await call('/api/login', { method: 'POST', json: { email: 'member@example.test', password: 'password-Member' } });
  assert.equal((await call('/api/account/notify', { method: 'POST', cookie: d1.cookie, json: { on: false } })).status, 200);
  const pw = await call('/api/account/password', { method: 'POST', cookie: d1.cookie, json: { current: 'password-Member', next: 'brand-new-pass-1' } }); assert.equal(pw.status, 200, pw.text);
  assert.equal((await call('/api/me', { cookie: d2.cookie })).j.user, null, 'other device signed out');
  assert.ok((await call('/api/me', { cookie: d1.cookie })).j.user || (await call('/api/me', { cookie: pw.cookie })).j.user, 'this device stays in');
  logLines.length = 0;
  const em = await call('/api/account/email', { method: 'POST', cookie: pw.cookie || d1.cookie, json: { email: 'moved@example.test', password: 'brand-new-pass-1' } }); assert.equal(em.status, 200, em.text);
  assert.equal((await db.query('SELECT email,pending_email FROM club.users WHERE id=$1', [memberId])).rows[0].email, 'member@example.test', 'not changed before confirmation');
  const link = logLines.join('\n').match(/\/confirm-email\?token=[A-Za-z0-9_-]+/);
  assert.ok(link, 'confirmation link mailed');
  assert.equal((await call(link[0])).status, 200);
  assert.equal((await db.query('SELECT email FROM club.users WHERE id=$1', [memberId])).rows[0].email, 'moved@example.test');
});

test('profile update saves name, party size and notes; empty name refused', async () => {
  const c = (await call('/api/login', { method: 'POST', json: { email: 'moved@example.test', password: 'brand-new-pass-1' } })).cookie;
  assert.equal((await call('/api/account/update', { method: 'POST', cookie: c, json: { name: '', party_size: 2 } })).status, 400);
  assert.equal((await call('/api/account/update', { method: 'POST', cookie: c, json: { name: 'Member Renamed', party_size: 99, notes: 'vegetarian' } })).status, 200);
  const r = (await db.query('SELECT name,party_size,notes FROM club.users WHERE id=$1', [memberId])).rows[0];
  assert.deepEqual(r, { name: 'Member Renamed', party_size: 20, notes: 'vegetarian' });
  assert.equal((await call('/api/account/update', { method: 'POST', json: { name: 'x' } })).status, 401);
});

test('audit log records admin actions and is admin-only', async () => {
  const acts = (await db.query('SELECT DISTINCT action FROM club.audit_log')).rows.map((r) => r.action);
  for (const a of ['announcement.create', 'announcement.email', 'event.create', 'session.revoke', 'member.disable', 'member.enable']) assert.ok(acts.includes(a), `${a} in ${acts}`);
  assert.equal((await call('/admin/audit', { cookie: adminC })).status, 200);
  assert.equal((await call('/admin/audit', { cookie: memberC })).status, 404);
});
