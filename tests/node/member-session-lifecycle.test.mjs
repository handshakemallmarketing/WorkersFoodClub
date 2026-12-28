import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { startHarness } from './club-harness.mjs';

const sha = (v) => createHash('sha256').update(v).digest('hex');
const state = async (h, token) => (await h.db.query('SELECT state FROM member_session WHERE session_id=$1', [`member-session:${sha(token)}`])).rows[0]?.state;
const bridge = async (h, token) => { const r = await h.send('/api/club-session', { method: 'POST', headers: { authorization: `Bearer ${token}` } }); assert.equal(r.status, 200); return h.cookieOf(r); };
const clubCount = async (h) => (await h.db.query('SELECT count(*)::int n FROM club.sessions')).rows[0].n;

test('sign-out from the club cookie alone revokes the member session behind it and clears the cookie', async () => {
  const h = await startHarness(); try {
    const t = await h.membership(1); const cookie = await bridge(h, t);
    const r = await h.send('/api/club-session-end', { method: 'POST', cookie }); assert.equal(r.status, 200);
    assert.match(r.headers.getSetCookie().join(';'), /session=;.*Max-Age=0/);
    assert.equal(await state(h, t), 'REVOKED'); assert.equal(await clubCount(h), 0);
    assert.equal((await h.send('/api/club-session', { method: 'POST', headers: { authorization: `Bearer ${t}` } })).status, 401, 'the ended member session cannot open another club session');
  } finally { await h.close(); }
});

test('sign-out from the member bearer removes every club session it opened, and only those', async () => {
  const h = await startHarness(); try {
    const a = await h.membership(1), b = await h.membership(2); await bridge(h, a); await bridge(h, a); await bridge(h, b);
    assert.equal(await clubCount(h), 3);
    assert.equal((await h.send('/api/club-session-end', { method: 'POST', headers: { authorization: `Bearer ${a}` } })).status, 200);
    assert.equal(await clubCount(h), 1, 'the other member keeps theirs'); assert.equal(await state(h, a), 'REVOKED'); assert.equal(await state(h, b), 'ACTIVE');
  } finally { await h.close(); }
});

test('the account page logout ends the member session too, so the two never disagree', async () => {
  const h = await startHarness(); try {
    const t = await h.membership(1); const cookie = await bridge(h, t);
    await h.send('/api/logout', { method: 'POST', cookie, body: '{}' }); assert.equal(await state(h, t), 'REVOKED'); assert.equal(await clubCount(h), 0);
  } finally { await h.close(); }
});

test('sign-out is idempotent, answers the same for unknown input, and enforces the origin', async () => {
  const h = await startHarness(); try {
    const t = await h.membership(1);
    for (const hdr of [{ authorization: 'Bearer wfc_nonsense' }, {}, { authorization: `Bearer ${t}` }, { authorization: `Bearer ${t}` }]) assert.equal((await h.send('/api/club-session-end', { method: 'POST', headers: hdr })).status, 200);
    assert.equal((await h.send('/api/club-session-end', { method: 'POST', origin: 'https://evil.test' })).status, 403);
    assert.equal((await h.send('/api/club-session-end')).status, 405);
  } finally { await h.close(); }
});

test('the member-session-end API revokes only the presented session and never needs the production access gate', async () => {
  const h = await startHarness({ selfOrigin: true }); try {
    const a = await h.membership(1), b = await h.membership(2);
    assert.equal((await h.send('/api/member-session-end', { method: 'POST' })).status, 401);
    assert.equal((await h.send('/api/member-session-end', { method: 'POST', headers: { authorization: 'Bearer wfc_nope' } })).status, 200, 'unknown token: same answer, no oracle');
    assert.equal((await h.send('/api/member-session-end', { method: 'POST', headers: { authorization: `Bearer ${a}` } })).status, 200);
    assert.equal(await state(h, a), 'REVOKED'); assert.equal(await state(h, b), 'ACTIVE');
    assert.equal((await h.send('/api/member-session-end')).status, 405);
  } finally { await h.close(); }
});

test('member sign-out never touches employee access', async () => {
  const h = await startHarness(); try {
    const t = await h.membership(1), emp = await h.employee(7, ['authority:owner']); const e = await h.enterEmployee(emp); assert.equal(e.status, 200);
    const cookie = await bridge(h, t); await h.send('/api/club-session-end', { method: 'POST', cookie });
    assert.equal((await h.db.query('SELECT count(*)::int n FROM club.employee_access')).rows[0].n, 1);
    assert.equal((await h.db.query('SELECT count(*)::int n FROM employee_session WHERE session_id=$1', [emp.sid])).rows[0].n, 1);
  } finally { await h.close(); }
});

test('revoking an employee session leaves a valid member session working', async () => {
  const h = await startHarness(); try {
    const t = await h.membership(1), emp = await h.employee(7, ['authority:owner']); await h.enterEmployee(emp);
    await h.db.query(`UPDATE employee_session SET revoked_at=now() WHERE session_id=$1`, [emp.sid]).catch(() => {});
    assert.equal((await h.send('/api/club-session', { method: 'POST', headers: { authorization: `Bearer ${t}` } })).status, 200);
  } finally { await h.close(); }
});

// ---- logout failure path: explicit error, state kept for a safe retry, employee access untouched
const breakIt = (h, table, event) => h.db.query(`CREATE OR REPLACE FUNCTION wfc_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$;
  CREATE TRIGGER wfc_fail_t BEFORE ${event} ON ${table} FOR EACH ROW EXECUTE FUNCTION wfc_fail()`);
const fixIt = (h, table) => h.db.query(`DROP TRIGGER IF EXISTS wfc_fail_t ON ${table}`);
const quiet = async (fn) => { const e = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = e; } };

test('account logout: a database failure while revoking returns an explicit error, keeps the session for retry, and does not run the legacy logout', async () => {
  const h = await startHarness(); try {
    const t = await h.membership(1); const cookie = await bridge(h, t);
    await breakIt(h, 'public.member_session', 'UPDATE');
    const r = await quiet(() => h.send('/api/logout', { method: 'POST', cookie, body: '{}' })); assert.equal(r.status, 503);
    assert.equal((await r.json()).error, 'LOGOUT_NOT_COMPLETED');
    assert.doesNotMatch(r.headers.getSetCookie().join(';'), /session=;/, 'the cookie is not cleared: it is the retry handle');
    assert.equal(await state(h, t), 'ACTIVE'); assert.equal(await clubCount(h), 1, 'the club session still exists, so the user is not silently half signed out');
    await fixIt(h, 'public.member_session');
    const again = await h.send('/api/logout', { method: 'POST', cookie, body: '{}' }); assert.equal(again.status, 200);
    assert.equal(await state(h, t), 'REVOKED'); assert.equal(await clubCount(h), 0);
  } finally { await h.close(); }
});

test('partial completion: revoked but the club session could not be deleted; the retry completes it and never errors on the already revoked session', async () => {
  const h = await startHarness(); try {
    const t = await h.membership(1); const cookie = await bridge(h, t);
    await breakIt(h, 'club.sessions', 'DELETE');
    const r = await quiet(() => h.send('/api/logout', { method: 'POST', cookie, body: '{}' })); assert.equal(r.status, 503);
    assert.equal(await state(h, t), 'REVOKED', 'the canonical revocation did happen'); assert.equal(await clubCount(h), 1, 'the club row remains as the retry handle');
    await fixIt(h, 'club.sessions');
    assert.equal((await h.send('/api/logout', { method: 'POST', cookie, body: '{}' })).status, 200);
    assert.equal(await state(h, t), 'REVOKED'); assert.equal(await clubCount(h), 0);
    assert.equal((await h.send('/api/logout', { method: 'POST', cookie, body: '{}' })).status, 200, 'a further retry is harmless');
  } finally { await h.close(); }
});

test('club-session-end has the same contract: explicit 503 without clearing the cookie, then the retry succeeds', async () => {
  const h = await startHarness(); try {
    const t = await h.membership(1); const cookie = await bridge(h, t);
    await breakIt(h, 'public.member_session', 'UPDATE');
    const r = await quiet(() => h.send('/api/club-session-end', { method: 'POST', cookie })); assert.equal(r.status, 503);
    assert.doesNotMatch(r.headers.getSetCookie().join(';'), /Max-Age=0/);
    await fixIt(h, 'public.member_session');
    const ok = await h.send('/api/club-session-end', { method: 'POST', cookie }); assert.equal(ok.status, 200); assert.match(ok.headers.getSetCookie().join(';'), /Max-Age=0/);
    assert.equal(await state(h, t), 'REVOKED');
  } finally { await h.close(); }
});

test('a failed member logout leaves employee access intact, and a retry also leaves it intact', async () => {
  const h = await startHarness({ employeeMode: 'canonical' }); try {
    const t = await h.membership(1), emp = await h.employee(7, ['authority:owner']); assert.equal((await h.enterEmployee(emp)).status, 200);
    const cookie = await bridge(h, t); const empCount = async () => [(await h.db.query('SELECT count(*)::int n FROM club.employee_access')).rows[0].n, (await h.db.query('SELECT count(*)::int n FROM employee_session WHERE session_id=$1 AND revoked_at IS NULL', [emp.sid])).rows[0].n];
    await breakIt(h, 'public.member_session', 'UPDATE');
    assert.equal((await quiet(() => h.send('/api/logout', { method: 'POST', cookie, body: '{}' }))).status, 503); assert.deepEqual(await empCount(), [1, 1]);
    await fixIt(h, 'public.member_session');
    assert.equal((await h.send('/api/logout', { method: 'POST', cookie, body: '{}' })).status, 200); assert.deepEqual(await empCount(), [1, 1]);
  } finally { await h.close(); }
});
