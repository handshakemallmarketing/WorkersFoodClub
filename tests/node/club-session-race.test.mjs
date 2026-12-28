// Account-switch race (review of PR 186): a stale response for account A can apply Set-Cookie after account B is established, and stale cleanup then runs
// with whatever cookie the browser holds. These tests pin the SERVER side of that: cleanup for one member session must never touch another's, a bridge
// can never open a club session for a member session that was revoked meanwhile, and the binding between cookie and member session is checkable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { startHarness } from './club-harness.mjs';

const sha = (v) => createHash('sha256').update(v).digest('hex');
const state = async (h, token) => (await h.db.query('SELECT state FROM member_session WHERE session_id=$1', [`member-session:${sha(token)}`])).rows[0]?.state;
const bridge = async (h, token) => { const r = await h.send('/api/club-session', { method: 'POST', headers: { authorization: `Bearer ${token}` } }); assert.equal(r.status, 200); return h.cookieOf(r); };
const clubCount = async (h) => (await h.db.query('SELECT count(*)::int n FROM club.sessions')).rows[0].n;
const me = async (h, cookie) => { const r = await h.send('/api/me', { cookie }); return r.status === 200 ? (await r.json()).user : null; };

test('cleanup for account A, sent with account B\'s cookie, ends A only: B keeps its member session, its club session and its cookie', async () => {
  const h = await startHarness(); try {
    const a = await h.membership(1), b = await h.membership(2); await bridge(h, a); const cookieB = await bridge(h, b);
    const r = await h.send('/api/club-session-end', { method: 'POST', headers: { authorization: `Bearer ${a}` }, cookie: cookieB });
    assert.equal(r.status, 200);
    assert.doesNotMatch(r.headers.getSetCookie().join(';'), /session=;/, 'B\'s cookie must not be cleared by a cleanup that named A');
    assert.equal(await state(h, a), 'REVOKED'); assert.equal(await state(h, b), 'ACTIVE', 'B\'s member session is untouched');
    assert.equal(await clubCount(h), 1, 'only B\'s club session remains');
    assert.ok(await me(h, cookieB), 'B\'s cookie still opens B\'s account pages');
  } finally { await h.close(); }
});

test('cleanup naming A with A\'s own cookie (the stale Set-Cookie did apply) removes it and clears the cookie', async () => {
  const h = await startHarness(); try {
    const a = await h.membership(1); const cookieA = await bridge(h, a);
    const r = await h.send('/api/club-session-end', { method: 'POST', headers: { authorization: `Bearer ${a}` }, cookie: cookieA });
    assert.match(r.headers.getSetCookie().join(';'), /session=;.*Max-Age=0/); assert.equal(await clubCount(h), 0); assert.equal(await state(h, a), 'REVOKED');
  } finally { await h.close(); }
});

test('a cookie whose club session no longer exists is still cleared by any end request', async () => {
  const h = await startHarness(); try {
    const a = await h.membership(1); const cookieA = await bridge(h, a); await h.db.query('DELETE FROM club.sessions');
    const r = await h.send('/api/club-session-end', { method: 'POST', headers: { authorization: `Bearer ${a}` }, cookie: cookieA });
    assert.match(r.headers.getSetCookie().join(';'), /session=;.*Max-Age=0/);
  } finally { await h.close(); }
});

test('a bridge that loses the race to a revocation opens nothing (re-checked inside the transaction)', async () => {
  const h = await startHarness(); try {
    const a = await h.membership(1);
    // hold the member session row the way an in-flight revocation does: the bridge must see REVOKED, not the state it read before
    const c = await h.db.connect(); try {
      await c.query('BEGIN'); await c.query(`UPDATE member_session SET state='REVOKED', revoked_at=now() WHERE session_id=$1`, [`member-session:${sha(a)}`]);
      const pending = h.send('/api/club-session', { method: 'POST', headers: { authorization: `Bearer ${a}` } });
      await new Promise((r) => setTimeout(r, 300)); await c.query('COMMIT');
      const r = await pending; assert.equal(r.status, 401, 'a revoked member session cannot open a club session'); assert.equal(await clubCount(h), 0);
    } finally { c.release(); }
  } finally { await h.close(); }
});

test('POST /api/club-session-check says whether the cookie belongs to this member session, and reveals nothing else', async () => {
  const h = await startHarness(); try {
    const a = await h.membership(1), b = await h.membership(2); const cookieA = await bridge(h, a); const cookieB = await bridge(h, b);
    const check = async (token, cookie, extra = {}) => { const r = await h.send('/api/club-session-check', { method: 'POST', headers: { authorization: `Bearer ${token}` }, cookie, ...extra }); return { status: r.status, body: await r.json().catch(() => null), setCookie: r.headers.getSetCookie() }; };
    let r = await check(b, cookieB); assert.deepEqual([r.status, r.body], [200, { ok: true, bound: true, state: 'bound' }]); assert.equal(r.setCookie.length, 0);
    r = await check(b, cookieA); assert.deepEqual([r.status, r.body], [200, { ok: true, bound: false, state: 'other' }], 'a live other account holds the cookie');
    r = await check(b, undefined); assert.deepEqual([r.status, r.body], [200, { ok: true, bound: false, state: 'absent' }], 'no cookie: absent');
    r = await check(b, 'not-a-cookie-the-server-knows'); assert.equal(r.body.state, 'absent');
    const c3 = await h.membership(3); const cookieC = await bridge(h, c3);
    await h.db.query(`UPDATE member_session SET state='REVOKED', revoked_at=now() WHERE session_id=$1`, [`member-session:${sha(c3)}`]);
    r = await check(b, cookieC); assert.deepEqual([r.status, r.body], [200, { ok: true, bound: false, state: 'dead' }], 'a cookie of an ended member session is dead, not another live account');
    r = await check('wfc_forged', cookieB); assert.equal(r.status, 401); assert.ok(!JSON.stringify(r.body).includes('member'), 'no canonical detail');
    r = await check(b, cookieB, { origin: 'https://evil.test' }); assert.equal(r.status, 403);
    assert.equal((await h.send('/api/club-session-check')).status, 405);
    await h.send('/api/club-session-end', { method: 'POST', headers: { authorization: `Bearer ${b}` } });
    r = await check(b, cookieB); assert.equal(r.status, 401, 'an ended member session is not bound to anything');
    assert.equal(await state(h, a), 'ACTIVE');
  } finally { await h.close(); }
});
