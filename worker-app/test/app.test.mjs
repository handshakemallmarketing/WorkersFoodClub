// End-to-end: the real handler + worker.mjs against a real Postgres. Needs TEST_DATABASE_URL (any empty database).
// Turnstile is stubbed by a local server; email runs in log mode and the test reads the links from the log.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { assertScratchDatabase } from './scratch-guard.mjs';
import { setupCanonStub, grantCanonicalAdmin, markBridged } from './canon-stub.mjs';

const DB_URL = process.env.TEST_DATABASE_URL;
const ORIGIN = 'https://club.test';
let server, base, pool, logLines = [], realLog = console.log;

before(async () => {
  assert.ok(DB_URL, 'set TEST_DATABASE_URL'); assertScratchDatabase(DB_URL);
  const ts = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify(b.includes('name="response"\r\n\r\nok\r\n') ? { success: true } : { success: false, 'error-codes': ['invalid-input-response'] }));
    });
  });
  await new Promise((r) => ts.listen(0, r));
  process.env.PUBLIC_ORIGIN = ORIGIN;
  process.env.TURNSTILE_VERIFY_URL = `http://127.0.0.1:${ts.address().port}/`;
  const admin = new pg.Pool({ connectionString: DB_URL });
  await admin.query('DROP SCHEMA IF EXISTS club CASCADE');
  await admin.end();
  const { createHandler, migrate, makePool } = await import('../server.mjs');
  const { makeDb } = await import('../shim.mjs');
  const { default: worker } = await import('../worker.mjs');
  pool = makePool(DB_URL);
  await migrate(pool);
  const cfg = { MAIL_MODE: 'log', TURNSTILE_SECRET: 'secret' };
  server = http.createServer(createHandler(cfg, makeDb(pool), worker));
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
  console.log = (...a) => { logLines.push(a.join(' ')); };
});
after(async () => { console.log = realLog; server?.closeAllConnections(); server?.close(); await pool?.end(); });

let ipn = 0;
const newIp = () => `10.0.0.${++ipn}`;
async function call(path, { method = 'GET', json, cookie, ip = newIp(), origin = ORIGIN, headers = {} } = {}) {
  const h = { 'x-real-ip': ip, 'x-forwarded-proto': 'https', ...headers };
  if (cookie) h.cookie = cookie;
  if (method === 'POST') { h.origin = origin; h['content-type'] = 'application/json'; }
  const r = await fetch(base + path, { method, headers: h, body: json === undefined ? undefined : JSON.stringify(json), redirect: 'manual' });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch {}
  const sc = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return { status: r.status, text, j, cookie: sc, headers: r.headers };
}
const lastLink = (kind) => { const l = [...logLines].reverse().find((x) => x.includes(`${ORIGIN}/${kind}?token=`)); return l?.match(new RegExp(`${ORIGIN}/${kind}\\?token=[A-Za-z0-9_-]+`))?.[0].replace(ORIGIN, ''); };
const signupBody = (o = {}) => ({ name: 'Test One', email: 'one@example.test', password: 'password-one', party_size: 3, notes: 'no nuts', 'cf-turnstile-response': 'ok', ...o });

test('public pages and health', async () => {
  const home = await call('/'); assert.equal(home.status, 200); assert.match(home.text, /Buying food together/);
  assert.equal((await call('/privacy')).status, 200);
  assert.equal((await call('/nope')).status, 404);
  assert.equal((await call('/healthz')).text, 'ok');
  assert.equal((await call('/account')).status, 302);
  assert.equal((await call('/api/me')).j.user, null);
});

test('API rejects a missing or foreign Origin', async () => {
  assert.equal((await call('/api/login', { method: 'POST', json: {}, origin: 'https://evil.test' })).status, 403);
});

let member;
test('signup: validation, turnstile, duplicate, session, verification mail', async () => {
  assert.equal((await call('/api/signup', { method: 'POST', json: signupBody({ 'cf-turnstile-response': 'bad' }) })).status, 400);
  assert.equal((await call('/api/signup', { method: 'POST', json: signupBody({ name: '' }) })).status, 400);
  assert.equal((await call('/api/signup', { method: 'POST', json: signupBody({ email: 'nope' }) })).status, 400);
  assert.equal((await call('/api/signup', { method: 'POST', json: signupBody({ password: 'short' }) })).status, 400);
  assert.equal((await call('/api/signup', { method: 'POST', json: signupBody({ website: 'bot' }) })).status, 400);
  const ok = await call('/api/signup', { method: 'POST', json: signupBody() });
  assert.equal(ok.status, 200, ok.text); assert.equal(ok.j.redirect, '/account'); assert.match(ok.cookie, /^session=/);
  member = ok.cookie;
  assert.ok(lastLink('verify'), 'verification link logged');
  assert.equal((await call('/api/signup', { method: 'POST', json: signupBody() })).status, 409);
  const acct = await call('/account', { cookie: member });
  assert.equal(acct.status, 200); assert.match(acct.text, /Welcome, Test One/); assert.match(acct.text, /not verified/);
  assert.match(acct.text, new RegExp('Member since</dt><dd>\\d{4}-\\d{2}-\\d{2}<'));
  assert.equal((await call('/api/me', { cookie: member })).j.user.name, 'Test One');
});

test('verify email link works once', async () => {
  const link = lastLink('verify');
  assert.equal((await call(link)).status, 200);
  assert.equal((await call(link)).status, 400);
  assert.match((await call('/account', { cookie: member })).text, /\(verified\)/);
});

test('login: wrong password, right password, rate limit', async () => {
  const ip = newIp();
  assert.equal((await call('/api/login', { method: 'POST', ip, json: { email: 'one@example.test', password: 'wrong-wrong' } })).status, 401);
  assert.equal((await call('/api/login', { method: 'POST', ip, json: { email: 'nobody@example.test', password: 'wrong-wrong' } })).status, 401);
  const ok = await call('/api/login', { method: 'POST', ip, json: { email: 'ONE@example.test', password: 'password-one' } });
  assert.equal(ok.status, 200); assert.match(ok.cookie, /^session=/);
  const lim = newIp(); let last;
  for (let i = 0; i < 11; i++) last = await call('/api/login', { method: 'POST', ip: lim, json: { email: 'x@example.test', password: 'wrong-wrong' } });
  assert.equal(last.status, 429);
});

test('account lockout after 10 failures', async () => {
  await call('/api/signup', { method: 'POST', json: signupBody({ email: 'lock@example.test', name: 'Lock' }) });
  let last;
  for (let i = 0; i < 10; i++) last = await call('/api/login', { method: 'POST', json: { email: 'lock@example.test', password: 'wrong-wrong' } });
  assert.equal(last.status, 401);
  const locked = await call('/api/login', { method: 'POST', json: { email: 'lock@example.test', password: 'wrong-wrong' } });
  assert.equal(locked.status, 429);
  assert.equal((await call('/api/login', { method: 'POST', json: { email: 'lock@example.test', password: 'password-one' } })).status, 429);
});

let admin;
test('admin: items, prices, votes, csv, import, members, roles', async () => {
  assert.equal((await call('/admin/items', { cookie: (await call('/api/login', { method: 'POST', json: { email: 'one@example.test', password: 'password-one' } })).cookie })).status, 404, 'a password sign-in alone administers nothing');
  await setupCanonStub(pool); const who = await grantCanonicalAdmin(pool, 'one@example.test');
  admin = (await call('/api/login', { method: 'POST', json: { email: 'one@example.test', password: 'password-one' } })).cookie;
  assert.equal((await call('/admin/items', { cookie: admin })).status, 404, 'canonical grant without a member-session sign-in is not enough');
  await markBridged(pool, who.id);
  assert.equal((await call('/admin/items')).status, 404, 'anonymous gets the not-found page');
  assert.equal((await call('/admin/items', { cookie: admin })).status, 200);
  assert.equal((await call('/api/items/save', { method: 'POST', json: { name: 'Rice' } })).status, 403);
  assert.equal((await call('/api/items/save', { method: 'POST', cookie: admin, json: { name: 'Rice', unit: '1 kg', benchmark: '12.50', member: '10', sort: 1, available: true } })).status, 200);
  assert.equal((await call('/api/items/save', { method: 'POST', cookie: admin, json: { name: 'Hidden', benchmark: '1', available: false } })).status, 200);
  assert.equal((await call('/api/items/save', { method: 'POST', cookie: admin, json: { name: 'Bad', benchmark: 'abc' } })).status, 400);
  const anon = await call('/prices'); assert.match(anon.text, /Rice/); assert.doesNotMatch(anon.text, /Hidden/); assert.doesNotMatch(anon.text, /Member price \(GH/);
  const mem = await call('/prices', { cookie: member }); assert.match(mem.text, /Member price \(GH/); assert.match(mem.text, /10\.00/); assert.match(mem.text, /20%/);
  const id = (await pool.query("SELECT id FROM items WHERE name='Rice'")).rows[0].id;
  // anonymous vote toggles, cookie issued once
  const v1 = await call('/api/items/vote', { method: 'POST', json: { id } });
  assert.deepEqual(v1.j, { voted: true, count: 1 }); const vid = v1.cookie; assert.match(vid, /^vid=/);
  assert.equal((await call('/prices?sort=votes', { cookie: vid })).status, 200);
  const v2 = await call('/api/items/vote', { method: 'POST', json: { id }, cookie: vid });
  assert.deepEqual(v2.j, { voted: false, count: 0 });
  assert.equal((await call('/api/items/vote', { method: 'POST', json: { id: 99999 } })).status, 404);
  assert.equal((await call('/api/items/vote', { method: 'POST', json: { id: '99999999999999' } })).status, 404, 'huge id is a 404 not a 500');
  // anonymous per-network cap of 30 per day
  const capIp = newIp();
  await pool.query("INSERT INTO items (name) SELECT 'bulk'||g FROM generate_series(1,31) g");
  const bulk = (await pool.query("SELECT id FROM items WHERE name LIKE 'bulk%' ORDER BY id")).rows.map((r) => r.id);
  let res; for (let i = 0; i < 31; i++) { res = await call('/api/items/vote', { method: 'POST', ip: capIp, json: { id: bulk[i] }, cookie: 'vid=abcdefabcdefabcdefabcdef' + (i % 3) }); }
  assert.equal(res.status, 429); await pool.query("DELETE FROM items WHERE name LIKE 'bulk%'"); await pool.query('DELETE FROM votes');
  // csv + import
  const csv = await call('/admin/items.csv', { cookie: admin });
  assert.equal(csv.status, 200); assert.match(csv.text, /^\ufeff?id,name,unit,retail_benchmark_ghs,member_price_ghs,listed,sort,votes/); assert.match(csv.text, /Rice,1 kg,12\.50,10\.00,yes,1,0/);
  assert.equal((await call('/admin/items.csv')).status, 404);
  const dry = await call('/api/items/import', { method: 'POST', cookie: admin, json: { dry: true, csv: `id,name,unit,member_price_ghs\n${id},Rice,1 kg,9.50\n,Beans,2 kg,\n` } });
  assert.deepEqual(dry.j, { created: 1, updated: 1 });
  assert.equal((await pool.query("SELECT member_pesewas FROM items WHERE id=$1", [id])).rows[0].member_pesewas, 1000, 'dry run changes nothing');
  assert.equal((await call('/api/items/import', { method: 'POST', cookie: admin, json: { csv: `id,name,unit,member_price_ghs\n${id},Rice,1 kg,9.50\n,Beans,2 kg,\n` } })).status, 200);
  assert.equal((await pool.query("SELECT member_pesewas FROM items WHERE id=$1", [id])).rows[0].member_pesewas, 950);
  assert.equal((await call('/api/items/import', { method: 'POST', cookie: admin, json: { csv: 'name,member_price_ghs\nX,abc\n' } })).status, 400);
  const beans = (await pool.query("SELECT id FROM items WHERE name='Beans'")).rows[0].id;
  assert.equal((await call('/api/items/delete', { method: 'POST', cookie: admin, json: { id: beans } })).status, 500, 'no image storage configured, so deleting an item fails loudly rather than leaving a half-delete');
  assert.equal((await pool.query('SELECT 1 FROM items WHERE id=$1', [beans])).rowCount, 1, 'item is still there');
  // members + roles
  await pool.query("UPDATE users SET email_verified=1 WHERE email='lock@example.test'");
  const list = await call('/admin/members', { cookie: admin }); assert.equal(list.status, 200); assert.match(list.text, /lock@example\.test/);
  const plain = await call('/api/signup', { method: 'POST', json: signupBody({ email: 'plain@example.test', name: 'Plain' }) });
  assert.equal((await call('/admin/members', { cookie: plain.cookie })).status, 404, 'a non-admin member gets the not-found page');
  assert.equal((await call('/admin/items', { cookie: plain.cookie })).status, 404);
  assert.equal((await call('/api/items/save', { method: 'POST', cookie: plain.cookie, json: { name: 'x' } })).status, 403);
  const lockId = (await pool.query("SELECT id FROM users WHERE email='lock@example.test'")).rows[0].id;
  const selfId = (await pool.query("SELECT id FROM users WHERE email='one@example.test'")).rows[0].id;
  assert.equal((await call('/api/members/role', { method: 'POST', cookie: admin, json: { id: lockId, admin: true } })).status, 409, 'roles are no longer editable here');
  assert.equal((await pool.query('SELECT is_admin FROM users WHERE id=$1', [lockId])).rows[0].is_admin, 0);
  assert.equal((await call('/api/members/role', { method: 'POST', json: { id: lockId, admin: false } })).status, 403);
});

test('images: not found without storage, upload rejected for non-admin and for bad types', async () => {
  const id = (await pool.query("SELECT id FROM items WHERE name='Rice'")).rows[0].id;
  assert.equal((await call(`/img/${id}`)).status, 404);
  assert.equal((await call(`/api/items/image?id=${id}`, { method: 'POST', json: {} })).status, 403);
  const r = await fetch(`${base}/api/items/image?id=${id}`, { method: 'POST', headers: { origin: ORIGIN, cookie: admin, 'x-real-ip': newIp(), 'content-type': 'text/plain' }, body: 'not an image' });
  assert.equal(r.status, 400);
});

test('forgot + reset password; old sessions end', async () => {
  const ip = newIp();
  assert.equal((await call('/api/forgot', { method: 'POST', ip, json: { email: 'one@example.test' } })).status, 400, 'needs turnstile');
  const ok = await call('/api/forgot', { method: 'POST', ip, json: { email: 'one@example.test', 'cf-turnstile-response': 'ok' } });
  assert.equal(ok.status, 200);
  await new Promise((r) => setTimeout(r, 300));
  const link = lastLink('reset'); assert.ok(link, 'reset link logged');
  const token = link.split('token=')[1];
  assert.equal((await call(link)).status, 200);
  assert.equal((await call('/api/reset', { method: 'POST', json: { token, password: 'short' } })).status, 400);
  const done = await call('/api/reset', { method: 'POST', json: { token, password: 'brand-new-pass' } });
  assert.equal(done.status, 200); assert.match(done.cookie, /^session=/);
  assert.equal((await call('/api/me', { cookie: admin })).j.user, null, 'old session ended');
  assert.equal((await call('/api/login', { method: 'POST', json: { email: 'one@example.test', password: 'password-one' } })).status, 401);
  assert.equal((await call('/api/login', { method: 'POST', json: { email: 'one@example.test', password: 'brand-new-pass' } })).status, 200);
  assert.equal((await call(link)).status, 400, 'link is single use');
  // unknown email gives the same answer and sends nothing
  const before = logLines.length;
  const unk = await call('/api/forgot', { method: 'POST', json: { email: 'ghost@example.test', 'cf-turnstile-response': 'ok' } });
  assert.equal(unk.status, 200); await new Promise((r) => setTimeout(r, 200));
  assert.equal(logLines.slice(before).filter((l) => l.startsWith('MAIL')).length, 0);
});

test('resend verification is throttled; logout; account delete', async () => {
  const email = 'del@example.test';
  const s = await call('/api/signup', { method: 'POST', json: signupBody({ email, name: 'Del' }) });
  const c = s.cookie;
  assert.equal((await call('/api/resend-verification', { method: 'POST', cookie: c, json: {} })).status, 429, 'inside the one-minute throttle');
  assert.equal((await call('/api/account/delete', { method: 'POST', cookie: c, json: { password: 'nope-nope' } })).status, 403);
  const del = await call('/api/account/delete', { method: 'POST', cookie: c, json: { password: 'password-one' } });
  assert.equal(del.status, 200, del.text.slice(0, 200));
  assert.equal((await pool.query('SELECT 1 FROM users WHERE email=$1', [email])).rowCount, 0);
  assert.equal((await pool.query('SELECT 1 FROM sessions s LEFT JOIN users u ON u.id=s.user_id WHERE u.id IS NULL')).rowCount, 0, 'no orphan sessions');
  const lo = await call('/api/logout', { method: 'POST', cookie: member, json: {} });
  assert.equal(lo.status, 200); assert.equal((await call('/api/me', { cookie: member })).j.user, null);
});

test('last admin cannot delete themselves', async () => {
  await pool.query("UPDATE users SET is_admin=0 WHERE email<>'one@example.test'");
  const c = (await call('/api/login', { method: 'POST', json: { email: 'one@example.test', password: 'brand-new-pass' } })).cookie;
  await markBridged(pool, (await pool.query("SELECT id FROM users WHERE email='one@example.test'")).rows[0].id);
  const r = await call('/api/account/delete', { method: 'POST', cookie: c, json: { password: 'brand-new-pass' } });
  assert.equal(r.status, 400); assert.match(r.j.error, /only admin/);
});

test('signup limiter: 4th signup in a minute from one address is refused', async () => {
  const ip = newIp(); const out = [];
  for (let i = 0; i < 4; i++) out.push((await call('/api/signup', { method: 'POST', ip, json: signupBody({ email: `rl${i}@example.test`, name: 'RL' }) })).status);
  assert.deepEqual(out, [200, 200, 200, 429]);
});

test('a client-supplied cf-connecting-ip cannot dodge the limiter', async () => {
  const ip = newIp(); const out = [];
  for (let i = 0; i < 4; i++) out.push((await call('/api/forgot', { method: 'POST', ip, headers: { 'cf-connecting-ip': `1.1.1.${i}` }, json: { email: 'x@example.test', 'cf-turnstile-response': 'ok' } })).status);
  assert.deepEqual(out, [200, 200, 200, 429]);
});

test('password gate for test copies', async () => {
  const { createHandler } = await import('../server.mjs'); const { makeDb } = await import('../shim.mjs'); const { default: worker } = await import('../worker.mjs');
  const s = http.createServer(createHandler({ MAIL_MODE: 'log', SITE_PASSWORD: 'let-me-in' }, makeDb(pool), worker));
  await new Promise((r) => s.listen(0, r)); const b = `http://127.0.0.1:${s.address().port}`;
  assert.equal((await fetch(b + '/')).status, 401);
  assert.equal((await fetch(b + '/', { headers: { authorization: 'Basic ' + Buffer.from('x:wrong').toString('base64') } })).status, 401);
  assert.equal((await fetch(b + '/', { headers: { authorization: 'Basic ' + Buffer.from('x:let-me-in').toString('base64') } })).status, 200);
  assert.equal((await fetch(b + '/healthz')).status, 200);
  s.closeAllConnections(); s.close();
});
