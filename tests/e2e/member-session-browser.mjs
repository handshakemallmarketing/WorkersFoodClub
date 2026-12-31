// The member session lifecycle through the real browser wiring: /signin, the member sign-in dialog, the application's own JavaScript opening the
// club session, account pages, reload, sign-out, account switching, and the failure paths. Synthetic members, preview-provider challenge
// (MEMBER_AUTH_PREVIEW_* test code, NOT a real identity provider), no message sent, no payment. No cookie is injected and nothing is called from Node on the member's behalf.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { installInjection, installInjectionLocal, dropInjections } from '../../scripts/failure-injection.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
// Two modes, one journey. LOCAL: the real server on a scratch database. HOSTED (BASE_URL set): the pinned Railway test service, with synthetic members
// that scripts/certify-hosted.mjs seeded under the run label (SESSION_JOURNEY_LABEL, SESSION_JOURNEY_FIXTURES) and removes afterwards.
const HOSTED = Boolean(process.env.BASE_URL);
let h, mid, numberOf, GATE = 'rehearsal-pw'; const fixtureToken = {};
if (HOSTED) {
  const pg = (await import('pg')).default; const fx = JSON.parse(process.env.SESSION_JOURNEY_FIXTURES || '{}'); const P = process.env.SESSION_JOURNEY_LABEL;
  assert.match(String(P), /^synthetic-[0-9a-f]{10}$/, 'hosted mode needs the run label'); GATE = process.env.SITE_PASSWORD || '';
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  h = { base: process.env.BASE_URL.replace(/\/$/, ''), db, close: async () => { await db.end(); } }; mid = (n) => `${P}-sj${n}-m`; numberOf = (n) => fx['sj' + n];
  for (let n = 1; n <= 11; n++) assert.ok(numberOf(n), `fixture sj${n} missing`);
} else {
  // loaded only locally: the hosted runner image carries neither the harness nor the server code
  const { startHarness } = await import('../node/club-harness.mjs');
  // the preview API secret is configured on purpose: its absence in this harness is what concealed the defect hosted request 5 found
  process.env.PREVIEW_API_AUTH_SECRET = 'p'.repeat(48);
  process.env.MEMBER_AUTH_PREVIEW_EXPOSE_CODE = 'true'; process.env.MEMBER_AUTH_PREVIEW_FIXED_OTP = '123456';
  h = await startHarness({ employeeMode: 'canonical', appEnv: 'preview', selfOrigin: true }); mid = (n) => 'm' + n; numberOf = (n) => '30000000000' + n;
  for (const n of [1, 2, 5, 6, 7, 8, 9, 10, 11]) fixtureToken[n] = await h.membership(n);
  await h.membership(3, { state: 'INACTIVE', standing: 'INITIAL_FEE_DUE' }); await h.membership(4, { email: 'shared4@example.test' });
  await h.db.query(`INSERT INTO club.users (name,email,party_size,pw_hash,pw_salt,email_verified,unsub_key) VALUES ('Someone Else','shared4@example.test',1,'!x','s',1,'k4')`);
  for (const n of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]) await h.db.query(`UPDATE membership_application SET phone=$2 WHERE resulting_membership_id=$1`, ['m' + n, '+2335550' + String(n).padStart(4, '0')]);
}
const nameOf = (n) => new RegExp(HOSTED ? `Synthetic sj${n}\\b` : `Person ${n}\\b`);
let completed = 0; const ok = (m) => { completed += 1; console.log('ok - ' + m); };
// Expected versus completed: section 10 (employee entry) runs locally only. The certifier requires the closing line below, which names this number.
const EXPECTED_CHECKS = HOSTED ? 25 : 26;
const sha = (v) => createHash('sha256').update(v).digest('hex');
const browser = await chromium.launch();
const open = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await ctx.request.post(h.base + '/_site-gate', { form: { password: GATE }, maxRedirects: 0 }).catch(() => {});
  const page = await ctx.newPage(); const calls = []; const statuses = [];
  if (process.env.DEBUG_AUTH) page.on('response', async (r) => { const u = new URL(r.url()); if (/member-auth|club-session/.test(u.pathname)) console.log('  [net]', r.request().method(), u.pathname, r.status(), (await r.text().catch(() => '')).slice(0, 120)); });
  page.on('response', (r) => { const u = new URL(r.url()); if (/^\/api\/(member-orders|member-notifications|membership-status)$/.test(u.pathname)) statuses.push([u.pathname, r.status()]); });
  page.on('request', (r) => { const u = new URL(r.url()); if (r.method() === 'POST' && /^\/api\/(club-session|club-session-end|member-session-end)$/.test(u.pathname)) calls.push(u.pathname); });
  return { ctx, page, calls, statuses };
};
const clubState = (page) => page.evaluate(() => document.body.dataset.clubSession);
// the preview provider shows the code in the dialog (MEMBER_AUTH_PREVIEW_EXPOSE_CODE); it is a test provider, not a real identity provider
async function previewCode(page) { const t = await page.locator('#auth-modal-body code').innerText(); const m = /(\d{6})/.exec(t); assert.ok(m, 'preview code shown'); return m[1]; }
async function signIn(page, n) {
  await page.goto(h.base + '/signin'); await page.locator('.choice a.btn[href="/app#signin"]').click(); await page.waitForURL('**/app#signin');
  await page.locator('#auth-modal').waitFor({ state: 'visible' });
  await page.getByPlaceholder('Member Number').fill(numberOf(n)); await page.getByRole('button', { name: 'Send phone verification code' }).click();
  await page.getByPlaceholder('6-digit code').fill(await previewCode(page));
  await page.getByRole('button', { name: 'Verify and sign in' }).click();
}
const signedInAs = async (page) => { const r = await page.request.get(h.base + '/account', { maxRedirects: 0 }); return r.status() === 200 ? r.text() : ''; };
try {
  // ---- 1. the full journey, by the page's own JavaScript
  let { ctx, page, calls, statuses } = await open();
  await signIn(page, 1);
  await page.waitForFunction(() => document.body.dataset.clubSession === 'ok'); assert.equal(await clubState(page), 'ok');
  assert.equal(calls.filter((c) => c === '/api/club-session').length, 1, 'one bridge request for one sign-in');
  ok('member sign-in through /signin: the page opened the club session itself');
  // the defect of hosted request 5: the page's own calls to the member endpoints must be accepted, and nothing may sign the member out behind the page's back
  await page.waitForFunction(() => document.body.dataset.authState === 'verified'); await page.waitForTimeout(1500);
  const seen = (path) => statuses.filter(([p]) => p === path).map(([, st]) => st);
  assert.ok(seen('/api/member-orders').length > 0 && seen('/api/member-notifications').length > 0, 'the page called orders and notifications');
  assert.deepEqual([...new Set([...seen('/api/member-orders'), ...seen('/api/member-notifications')])], [200], 'orders and notifications answer 200 for the member session');
  assert.equal(calls.filter((c) => c === '/api/club-session-end' || c === '/api/member-session-end').length, 0, 'nothing ended the session');
  assert.equal(await clubState(page), 'ok'); assert.equal(await page.evaluate(() => document.body.dataset.authState), 'verified');
  // Feature preservation: real canonical session exposes the former member workspace, not just club profile pages.
  for (const selector of ['[data-view="orders"]', '[data-view="notifications"]', '#membership-link', '#household-link', '#auth-chip']) {
    await page.locator(selector).waitFor({ state: 'visible' });
  }
  await page.locator('[data-view="orders"]').click();
  assert.equal(await page.locator('#orders').isVisible(), true, 'member can reach the canonical order history');
  await page.locator('[data-view="dashboard"]').click();
  ok('orders and notifications are accepted for the signed-in member and the session stays open');
  // an endpoint refusing this credential (401 that is not about the session) neither ends the session nor lets the request through
  await page.route('**/api/member-orders', (route) => route.fulfill({ status: 401, contentType: 'application/json', body: '{"ok":false,"error":"TOKEN_INVALID"}' }));
  const refused = await page.evaluate(async () => (await fetch('/api/member-orders')).status); assert.equal(refused, 401, 'the refused request still fails closed');
  await page.waitForTimeout(800); assert.equal(await page.evaluate(() => document.body.dataset.authState), 'verified', 'an endpoint-level 401 does not sign the member out'); assert.equal(await clubState(page), 'ok');
  assert.ok(seen('/api/membership-status').length >= 1, 'the session was checked against the authoritative status before deciding');
  await page.unroute('**/api/member-orders');
  ok('an endpoint authorization failure is told apart from a confirmed session failure');
  // member to employee: the member's browser gets no administration, whatever it sends
  for (const p of ['/api/backoffice', '/api/catalog-admin']) assert.ok([401, 403, 404, 405].includes(await page.evaluate(async (u) => (await fetch(u)).status, p)), p + ' is closed to a member');
  ok('a signed-in member has no employee authority');
  await page.goto(h.base + '/account'); await page.getByRole('heading', { name: /Welcome/ }).waitFor(); assert.match(await page.content(), nameOf(1));
  for (const p of ['/announcements', '/events']) { const r = await page.goto(h.base + p); assert.equal(r.status(), 200, p + ' opens for a signed-in member'); }
  ok('account, announcements and events open');
  await page.goto(h.base + '/'); await page.locator('#authlink', { hasText: 'My account' }).waitFor();
  await page.goto(h.base + '/app'); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok');
  assert.match(await page.locator('#auth-chip-label').innerText(), /Account signed in|Member/); assert.equal(await page.locator('#authlink').innerText().catch(() => 'My account'), 'My account');
  await page.reload(); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok');
  await page.goto(h.base + '/'); assert.equal(await page.locator('#authlink').innerText(), 'My account');
  ok('navigating /app, /account, home and reloading never contradict: signed in everywhere, no re-authentication');

  // ---- 2. sign-out ends both representations and protected requests fail
  await page.goto(h.base + '/app'); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok');
  await page.locator('#auth-chip').click(); await page.getByRole('button', { name: 'Sign out' }).click();
  await page.waitForFunction(() => document.body.dataset.clubSession === 'none');
  assert.equal(await page.locator('[data-view="orders"]').isVisible(), false);
  assert.equal(await page.locator('[data-view="notifications"]').isVisible(), false);
  assert.equal(await page.locator('#membership-link').count(), 0);
  assert.equal(await page.locator('#household-link').count(), 0);
  assert.equal(await page.evaluate(async () => (await (await fetch('/api/me', { cache: 'no-store' })).json()).user), null, 'club cookie no longer signs anyone in');
  assert.notEqual((await page.request.get(h.base + '/account', { maxRedirects: 0 })).status(), 200, '/account refuses a signed-out browser'); assert.doesNotMatch(await signedInAs(page), nameOf(1));
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM member_session WHERE membership_id='${mid(1)}' AND state='ACTIVE' AND expires_at>now() AND session_id<>'member-session:${sha(fixtureToken[1] || 'none')}'`)).rows[0].n, 0, 'the canonical member session is revoked');
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM club.sessions WHERE member_session_id IN (SELECT session_id FROM member_session WHERE membership_id=$1)`, [mid(1)])).rows[0].n, 0, 'no club session remains');
  await page.goto(h.base + '/'); assert.equal(await page.locator('#authlink').innerText(), 'Member sign in');
  ok('sign-out revokes the member session, removes the club session and clears the cookie');
  // ---- 3. a different member on the same browser sees none of the previous member's data
  await signIn(page, 2); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok');
  await page.goto(h.base + '/account'); await page.getByRole('heading', { name: /Welcome/ }).waitFor();
  const html = await page.content(); assert.match(html, nameOf(2)); assert.doesNotMatch(html, nameOf(1)); ok('signing in as another member shows only that member');
  // ---- 3b. logout failure and retry: a failing revocation is an explicit error that keeps the session; the retry completes it.
  // The failure is injected by a trigger that matches ONLY this synthetic member's row, and it is dropped straight away (and again in the finally block).
  // Same code in both modes. Hosted: the label-scoped installer (synthetic membership of THIS run only, self-disarming, bounded lock waits). Local: the scratch-database form.
  const inject = (kind, membershipId, memberSessionId) => HOSTED ? installInjection(h.db, { label: process.env.SESSION_JOURNEY_LABEL, kind, membershipId, memberSessionId }) : installInjectionLocal(h.db, { kind, membershipId, memberSessionId });
  const dropTriggers = () => dropInjections(h.db, HOSTED ? process.env.SESSION_JOURNEY_LABEL : 'synthetic-0000000000');
  const memberSessionState = async () => (await h.db.query(`SELECT state FROM member_session WHERE membership_id=$1 ORDER BY created_at DESC NULLS LAST LIMIT 1`, [mid(2)])).rows[0]?.state;
  const logout = async () => { const r = await page.evaluate(async () => { const x = await fetch('/api/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); let j = null; try { j = await x.json(); } catch {} return { status: x.status, json: j }; }); return { status: () => r.status, json: async () => r.json }; };
  try {
    await inject('revoke', mid(2));
    const failed = await logout();
     assert.equal(failed.status(), 503, 'the revocation failed, so the answer is an explicit error'); assert.equal((await failed.json()).error, 'LOGOUT_NOT_COMPLETED');
    assert.equal(await memberSessionState(), 'ACTIVE', 'the member session is still active');
    assert.ok((await ctx.cookies()).some((c) => c.name === 'session'), 'the club cookie is kept as the retry handle');
    await dropTriggers();
    const retried = await logout(); assert.equal(retried.status(), 200, 'the retry completes the logout');
    assert.equal(await memberSessionState(), 'REVOKED');
    assert.equal((await h.db.query(`SELECT count(*)::int n FROM club.sessions WHERE member_session_id IN (SELECT session_id FROM member_session WHERE membership_id=$1)`, [mid(2)])).rows[0].n, 0);
    // partial completion: revoked, but the club session row could not be deleted
    await ctx.close(); ({ ctx, page, calls } = await open()); await signIn(page, 2); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok');
    const liveId = (await h.db.query(`SELECT cs.member_session_id AS session_id FROM club.sessions cs JOIN member_session ms ON ms.session_id=cs.member_session_id WHERE ms.membership_id=$1 AND ms.state='ACTIVE' LIMIT 1`, [mid(2)])).rows[0].session_id;
    await inject('delete', mid(2), liveId);
    const partial = await logout(); assert.equal(partial.status(), 503); assert.equal(await memberSessionState(), 'REVOKED', 'the canonical revocation happened');
    assert.equal((await h.db.query(`SELECT count(*)::int n FROM club.sessions WHERE member_session_id IN (SELECT session_id FROM member_session WHERE membership_id=$1)`, [mid(2)])).rows[0].n, 1, 'the club row remains as the retry handle');
    await dropTriggers(); assert.equal((await logout()).status(), 200); assert.equal((await logout()).status(), 200, 'a further retry is harmless');
  } finally { await dropTriggers().catch((e) => console.error('injection cleanup:', e.message)); }
  ok('logout failure is explicit, keeps state for retry, retry completes it, partial completion recovers');
  await ctx.close();

  // ---- 4. double click on the verify button opens one club session
  ({ ctx, page, calls } = await open()); const bridgeCalls = []; page.on('request', (r) => { if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/club-session') bridgeCalls.push(1); });
  await page.goto(h.base + '/app#signin'); await page.getByPlaceholder('Member Number').fill(numberOf(5)); await page.getByRole('button', { name: 'Send phone verification code' }).click();
  await page.getByPlaceholder('6-digit code').fill(await previewCode(page)); await page.getByRole('button', { name: 'Verify and sign in' }).dblclick();
  await page.waitForFunction(() => document.body.dataset.clubSession === 'ok'); await page.waitForTimeout(300);
  assert.equal(bridgeCalls.length, 1, 'exactly one /api/club-session request'); assert.equal((await h.db.query(`SELECT count(*)::int n FROM club.sessions WHERE member_session_id LIKE 'member-session:%' AND user_id=(SELECT account_id FROM club.identity_crosswalk WHERE canonical_membership_id='${mid(5)}')`)).rows[0].n, 1);
  ok('verify double-click and the auth-state event produce a single bridge request and a single club session');

  // ---- 5. revocation while signed in: the next protected call returns the page to a clean signed-out state
  await h.db.query(`UPDATE member_session SET state='REVOKED', revoked_at=now() WHERE membership_id='${mid(5)}' AND state='ACTIVE'`);
  await page.evaluate(() => fetch('/api/member-orders'));
  await page.waitForFunction(() => document.body.dataset.authState === 'anonymous'); assert.equal(await clubState(page), 'none');
  assert.equal(await page.evaluate(async () => (await (await fetch('/api/me', { cache: 'no-store' })).json()).user), null);
  ok('a revoked member session (seen by a member endpoint) signs the page out and drops the club cookie'); await ctx.close();

  // ---- 6. expiry
  ({ ctx, page } = await open()); await signIn(page, 6); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok');
  await h.db.query(`UPDATE member_session SET expires_at=now()-interval '1 second' WHERE membership_id='${mid(6)}'`);
  await page.evaluate(() => fetch('/api/membership-status')); await page.waitForFunction(() => document.body.dataset.authState === 'anonymous');
  await page.goto(h.base + '/'); assert.equal(await page.evaluate(async () => (await (await fetch('/api/me', { cache: 'no-store' })).json()).user), null, 'an expired member session leaves no working club session');
  ok('an expired member session ends the club session too'); await ctx.close();

  // ---- 7. 409 handover conflict: never signed in, never merged, explained
  ({ ctx, page } = await open()); await signIn(page, 4);
  await page.waitForFunction(() => document.body.dataset.clubSession === 'review'); assert.match(await page.locator('#club-bridge-note').innerText(), /staff check/);
  assert.equal(await page.evaluate(async () => (await (await fetch('/api/me', { cache: 'no-store' })).json()).user), null);
  await page.goto(h.base + '/'); assert.equal(await page.locator('#authlink').innerText(), 'Member sign in');
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM club.identity_crosswalk WHERE canonical_membership_id='${mid(4)}'`)).rows[0].n, 0, 'nothing merged');
  ok('a club-account conflict shows "needs a staff check", never "My account", and merges nothing'); await ctx.close();

  // ---- 8. restricted membership: no club request at all
  ({ ctx, page, calls } = await open()); let restrictedBridge = 0; page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/club-session') restrictedBridge++; });
  await signIn(page, 3); await page.locator('#auth-modal-body', { hasText: 'Annual membership invoice' }).waitFor(); assert.equal(restrictedBridge, 0); assert.equal(await clubState(page), 'none');
  assert.equal(await page.evaluate(async () => (await fetch('/api/member-orders')).status), 403, 'a restricted membership is refused by the member endpoints'); assert.equal(await page.evaluate(() => document.body.dataset.authState), 'verified', 'a membership restriction is not a session ending');
  ok('a restricted membership gets no club session'); await ctx.close();

  // ---- 9. failed bridge: explained, retry works, nothing looks signed in meanwhile
  ({ ctx, page } = await open()); let failures = 2;
  await page.route('**/api/club-session', (route) => (failures-- > 0 ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"CLUB_SESSION_FAILED"}' }) : route.continue()));
  await signIn(page, 1); await page.waitForFunction(() => document.body.dataset.clubSession === 'unavailable', null, { timeout: 8000 });
  assert.equal(await page.locator('#authlink').innerText(), 'Member sign in'); await page.locator('#club-bridge-retry').click();
  await page.waitForFunction(() => document.body.dataset.clubSession === 'ok'); await page.goto(h.base + '/'); await page.locator('#authlink', { hasText: 'My account' }).waitFor();
  ok('a failed bridge says so, offers retry, and recovers without a second sign-in'); await ctx.close();

  // ---- 10. employee session is a separate representation (local only: hosted employee entry needs the preview-token path, covered by the existing remote suite)
  if (!HOSTED) {
  const emp = await h.employee(7, ['authority:owner']); ({ ctx, page } = await open());
  const entered = await h.enterEmployee(emp); assert.equal(entered.status, 200);
  const empCookie = h.cookieOf(entered).split('; ').filter(Boolean).map((kv) => ({ name: kv.slice(0, kv.indexOf('=')), value: kv.slice(kv.indexOf('=') + 1), url: h.base }));
  await ctx.addCookies(empCookie); await signIn(page, 1); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok');
  await page.locator('#auth-chip').click(); await page.getByRole('button', { name: 'Sign out' }).click(); await page.waitForFunction(() => document.body.dataset.clubSession === 'none');
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM club.employee_access`)).rows[0].n, 1, 'member sign-out leaves the employee access alone');
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM employee_session WHERE session_id=$1`, [emp.sid])).rows[0].n, 1);
  ok('member sign-out does not touch employee authority'); await ctx.close();
  }

  // ---- 11. the account-switch cookie race (review of PR 186). The browser applies Set-Cookie when a response arrives, whether or not the page still wants it, so a stale response
  // for account A can change the cookie jar after account B is established. Response ordering is controlled here: the held response is the real server response (cookie included).
  // Every step asserts the cookie-backed identity (what /api/me and /account say for the cookie the browser actually holds) and the displayed state, never one alone.
  {
    const meOf = (pg) => pg.evaluate(async () => { const j = await (await fetch('/api/me', { cache: 'no-store' })).json(); return j.user ? JSON.stringify(j.user) : null; });
    const gate = () => { let release; const wait = new Promise((r) => { release = r; }); return { wait, release }; };
    // each POST /api/club-session takes the next scripted behaviour: 'pass', or { hold, outcome: 'real' | 503 } (the response is made, then held until the gate opens)
    const script = async (pg, steps) => { const held = []; await pg.route('**/api/club-session', async (route) => {
      if (route.request().method() !== 'POST') return route.continue(); const step = steps.shift() || 'pass'; if (step === 'pass') return route.continue();
      // a scripted failure never reaches the server; a held success is the real server response, whose cookie the browser jar already holds (route.fetch shares the context's cookies)
      const real = step.outcome === 503 ? { headers: () => ({}) } : await route.fetch().catch(() => null); if (!real) return; held.push({ setCookie: real.headers()['set-cookie'] || '' }); await step.hold.wait;
      if (step.outcome === 503) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"CLUB_SESSION_FAILED"}' }).catch(() => {});
      return route.fulfill({ response: real }).catch(() => {}); }); return held; };
    const waitHeld = async (held, n) => { for (let i = 0; i < 100 && held.length < n; i++) await new Promise((r) => setTimeout(r, 100)); assert.ok(held.length >= n, 'the held bridge request reached the server'); };
    const inPageSignIn = async (pg, n) => { await pg.locator('#auth-modal').waitFor({ state: 'visible' }); await pg.getByPlaceholder('Member Number').fill(numberOf(n)); await pg.getByRole('button', { name: 'Send phone verification code' }).click();
      await pg.getByPlaceholder('6-digit code').fill(await previewCode(pg)); await pg.getByRole('button', { name: 'Verify and sign in' }).click(); };
    const inPageSignOut = async (pg) => { await pg.locator('#auth-chip').click(); await pg.getByRole('button', { name: 'Sign out' }).click(); await pg.waitForFunction(() => document.body.dataset.clubSession === 'none'); };
    const cookieOf = (setCookie) => { const m = /(?:^|\n|,\s*)session=([A-Za-z0-9_-]+)/.exec(setCookie); return m && m[1]; };
    // a member has at most 5 sign-in challenges per 15 minutes, so the scenarios spread over members 1, 2, 5 and 6
    const assertIdentity = async (pg, n, why, other = n === 1 ? 2 : 1) => {
      const me = await meOf(pg); assert.ok(me, why + ': the cookie signs someone in'); assert.match(me, nameOf(n), why + ': the cookie-backed identity is member ' + n);
      assert.doesNotMatch(me, nameOf(other), why + ': and not the other member');
      assert.equal(await clubState(pg), 'ok', why + ': the displayed state'); assert.equal(await pg.locator('#authlink').innerText(), 'My account');
      // protected account access, from a second tab of the same browser so the page under test keeps its in-memory state
      const tab = await pg.context().newPage(); try { const r = await tab.goto(h.base + '/account'); assert.equal(r.status(), 200, why + ': /account opens'); const html = await tab.content(); assert.match(html, nameOf(n)); assert.doesNotMatch(html, nameOf(other)); } finally { await tab.close(); }
    };
    // earlier sections leave their own sessions behind, so ask about the NEWEST member session of a member (the one this scenario created)
    const newest = async (n) => (await h.db.query(`SELECT session_id, state FROM member_session WHERE membership_id=$1 ORDER BY created_at DESC NULLS LAST LIMIT 1`, [mid(n)])).rows[0];
    const clubRows = async (n) => { const r = await newest(n); return (await h.db.query(`SELECT count(*)::int n FROM club.sessions WHERE member_session_id=$1`, [r.session_id])).rows[0].n; };
    const reload = async (pg, n, why) => { await pg.reload(); await pg.waitForFunction(() => document.body.dataset.clubSession === 'ok'); assert.match(await meOf(pg), nameOf(n), why + ': after reload'); };

    // Ending the old session is asynchronous by contract (see public/member-auth.js): the stopped tab drops its credential at once, and the server-side end follows. These helpers watch the
    // end request itself and wait for the page's own reported outcome, so a harmless delay is told apart from a real failure and a failure is never hidden by a sleep or a lenient read.
    const watchEnd = (pg) => { const log = { bearerPaths: [], ends: [] };
      pg.on('request', (r) => { const a = r.headers().authorization || ''; if (/^Bearer wfc_/.test(a)) log.bearerPaths.push(new URL(r.url()).pathname); });
      pg.on('response', (r) => { if (r.request().method() === 'POST' && new URL(r.url()).pathname === '/api/club-session-end') log.ends.push(r.status()); });
      pg.on('requestfailed', (r) => { if (new URL(r.url()).pathname === '/api/club-session-end') log.ends.push('failed'); }); return log; };
    // each POST /api/club-session-end takes the next scripted step: 'pass', 503, 'abort', or { hold: gate } (held before it reaches the server); after the steps, ctl.then applies
    const endScript = async (pg, steps, then = 'pass') => { const ctl = { then, held: 0 }; await pg.route('**/api/club-session-end', async (route) => {
      if (route.request().method() !== 'POST') return route.continue(); const step = steps.length ? steps.shift() : ctl.then;
      if (step === 'pass') return route.continue(); if (step === 'abort') return route.abort('connectionfailed');
      if (step === 503) return route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"CLUB_SESSION_END_FAILED"}' });
      ctl.held += 1; await step.hold.wait; return route.continue(); }); return ctl; };
    const END_TERMINAL = ['done', 'failed'];
    const endOutcome = async (pg, want, log, why) => {
      try { await pg.waitForFunction((t) => t.includes(document.body.dataset.sessionEnd), END_TERMINAL, { timeout: (await pg.evaluate(() => window.FoodClubAuth.budget)).endBudgetMs }); }   // the page's own declared end budget, not a guess
      catch { assert.fail(`${why}: the session end never reached a final outcome (page reports '${await pg.evaluate(() => document.body.dataset.sessionEnd)}'); end requests: ${JSON.stringify(log.ends)}`); }
      const got = await pg.evaluate(() => document.body.dataset.sessionEnd); assert.equal(got, want, `${why}: the page reports '${got}', expected '${want}'; end requests: ${JSON.stringify(log.ends)}`); };
    const onlyEndsWithOldCredential = (log, why) => { const i = log.bearerPaths.indexOf('/api/club-session-end'); assert.ok(i >= 0, why + ': an end request carried the old credential');
      assert.deepEqual([...new Set(log.bearerPaths.slice(i))], ['/api/club-session-end'], why + ': after the change the old credential is used for nothing but ending its own session; ' + JSON.stringify(log.bearerPaths)); };

    // 11a. the reviewer's ordering: A is bridging, the person signs out of A and in as B on the same page, B is established, THEN A's response arrives and applies its Set-Cookie
    ({ ctx, page } = await open()); const gA = gate(); const heldA = await script(page, [{ hold: gA }, 'pass']);
    await signIn(page, 1); await waitHeld(heldA, 1); assert.equal(await clubState(page), 'pending', 'A is still bridging');
    await inPageSignOut(page); await inPageSignIn(page, 2); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok');
    await assertIdentity(page, 2, '11a before the stale response');
    gA.release(); await page.waitForTimeout(800);   // the stale response for A is delivered (or, aborted, dropped) now
    await assertIdentity(page, 2, '11a after the stale response');
    // abort is not proof that the cookie jar was spared: put A's cookie in the jar the way a late Set-Cookie would. The window must NOT silently take the cookie back for B: it
    // stops acting as B, says why, and only an explicit sign-in switches.
    const aCookie = cookieOf(heldA[0].setCookie); assert.ok(aCookie, 'the held response carried A\'s cookie');
    await ctx.addCookies([{ name: 'session', value: aCookie, url: h.base, httpOnly: true, secure: h.base.startsWith('https') }]);
    assert.equal(await meOf(page), null, 'A\'s ended club session signs nobody in: a late cookie for it is inert');
    await page.waitForTimeout(1100);   // the page re-checks at most once a second
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => document.body.dataset.identityChange, null, { timeout: 8000 });
    await page.waitForTimeout(800);
    assert.equal(await meOf(page), null, '11a: focus did not take the cookie back for B'); assert.equal(await clubState(page), 'none'); assert.equal(await page.locator('#authlink').innerText(), 'Member sign in');
    assert.equal((await newest(2)).state, 'REVOKED', 'B\'s tab ended its own member session when the identity changed'); assert.equal(await clubRows(2), 0, 'no club session was opened for B');
    assert.notEqual(await page.evaluate(async () => (await fetch('/api/member-orders', { cache: 'no-store' })).status), 200, 'the stopped tab no longer acts as B');
    await page.locator('#auth-chip').click(); await page.getByText(/signed out of your account|signed out in another tab/).waitFor();   // the dialog says why
    await inPageSignIn(page, 2); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok');
    await assertIdentity(page, 2, '11a after the explicit sign-in'); await reload(page, 2, '11a'); await assertIdentity(page, 2, '11a after reload');
    assert.equal((await newest(1)).state, 'REVOKED', 'A\'s member session ended with the sign-out'); assert.equal((await newest(2)).state, 'ACTIVE', 'the new member session for B is live');
    ok('stale response for the account the person left cannot remove or replace the current account\'s session; a surprise cookie stops the window, never reclaimed silently; explicit sign-in switches'); await ctx.close();

    // 11b/11c. repeated switching A, B, A with the earlier responses released out of order (the first is a stale failure, the second a stale success): the last account wins everywhere
    ({ ctx, page } = await open()); const g1 = gate(), g2 = gate(); const held = await script(page, [{ hold: g1, outcome: 503 }, { hold: g2 }, 'pass']);   // the first response is a stale FAILURE, the second a stale success
    await signIn(page, 5); await waitHeld(held, 1); await inPageSignOut(page); await inPageSignIn(page, 6); await waitHeld(held, 2); await inPageSignOut(page); await inPageSignIn(page, 5);
    await page.waitForFunction(() => document.body.dataset.clubSession === 'ok'); await assertIdentity(page, 5, '11c before the stale responses', 6);
    g2.release(); await page.waitForTimeout(400); g1.release(); await page.waitForTimeout(800);
    await assertIdentity(page, 5, '11c after the stale responses', 6); await reload(page, 5, '11c'); assert.equal((await newest(6)).state, 'REVOKED', 'the abandoned member session ended'); assert.equal((await newest(5)).state, 'ACTIVE', 'the current account\'s member session is live');
    ok('repeated switching with out-of-order stale responses ends on the last account'); await ctx.close();

    // 11d. sign out while bridging: nothing signed in afterwards, whatever the held response does
    ({ ctx, page } = await open()); const gL = gate(); const heldL = await script(page, [{ hold: gL }]);
    await signIn(page, 6); await waitHeld(heldL, 1); await inPageSignOut(page); gL.release(); await page.waitForTimeout(800);
    assert.equal(await meOf(page), null, 'no cookie signs anyone in'); assert.equal(await clubState(page), 'none'); assert.equal(await page.locator('#authlink').innerText(), 'Member sign in');
    assert.equal((await newest(6)).state, 'REVOKED', 'the member session is revoked'); assert.equal(await clubRows(6), 0, 'no club session remains');
    assert.notEqual((await page.request.get(h.base + '/account', { maxRedirects: 0 })).status(), 200); await page.reload(); assert.equal(await meOf(page), null, 'still signed out after reload');
    ok('sign-out during bridging leaves nothing signed in'); await ctx.close();

    // 11e. a delayed failed bridge, then the automatic retry fails too, then the person's retry succeeds: nothing looks signed in until the server-backed identity is real
    ({ ctx, page } = await open()); const gD = gate(), gOpen = gate(); gOpen.release(); const heldD = await script(page, [{ hold: gD, outcome: 503 }, { hold: gOpen, outcome: 503 }, 'pass']);
    await signIn(page, 2); await waitHeld(heldD, 1); assert.equal(await clubState(page), 'pending'); assert.equal(await meOf(page), null, 'pending is not signed in'); assert.equal(await page.locator('#authlink').innerText(), 'Member sign in');
    gD.release(); await page.waitForFunction(() => document.body.dataset.clubSession === 'unavailable', null, { timeout: 8000 });
    assert.equal(await meOf(page), null, 'a failed bridge leaves no cookie behind'); assert.equal(await page.locator('#authlink').innerText(), 'Member sign in');
    await page.waitForTimeout(2200);   // the one automatic retry also fails (held response 503)
    assert.equal(await clubState(page), 'unavailable'); assert.equal((await newest(2)).state, 'ACTIVE', 'the member session itself is fine');
    await page.locator('#club-bridge-retry').click(); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok'); await assertIdentity(page, 2, '11e after the retry', 1);
    await reload(page, 2, '11e'); ok('a delayed failed bridge and its retry end on the server-backed identity'); await ctx.close();

    // ---- 12. one active member identity per browser profile: two tabs of one profile
    // 12a. tab 1 is still bridging as member 1 (its response held) when tab 2 signs in as member 5 and is ESTABLISHED; the held response is then released. The browser has ONE club cookie, and which
    // cookie is written last depends on whether the browser applies the Set-Cookie of the released response after tab 2's own: both outcomes were observed from this same ordering. The contract is
    // therefore asserted, not one outcome: exactly one tab stops (and says why, and never takes the cookie back by itself), the other stays signed in, and the server agrees with the survivor.
    // The two outcomes are also forced one at a time in member-session-ordering.mjs.
    ({ ctx, page } = await open()); const gT = gate(); const heldT = await script(page, [{ hold: gT }]);
    await signIn(page, 1); await waitHeld(heldT, 1); assert.equal(await clubState(page), 'pending');
    const tab2 = await ctx.newPage(); await tab2.goto(h.base + '/app'); await tab2.locator('#auth-chip').click(); await tab2.waitForTimeout(500); if (await tab2.getByRole('button', { name: 'Verify to place orders' }).count()) await tab2.getByRole('button', { name: 'Verify to place orders' }).click(); await inPageSignIn(tab2, 5);   // switching is an explicit sign-in
    await tab2.waitForFunction(() => document.body.dataset.clubSession === 'ok');   // tab 2 is established BEFORE the held response is released: the order of the requests is fixed, not raced
    const budget12 = await page.evaluate(() => window.FoodClubAuth.budget);   // the deadline is one bounded request plus scheduling slack, declared by the page itself
    gT.release(); const changed = (pg) => pg.waitForFunction(() => document.body.dataset.identityChange === 'other', null, { timeout: budget12.requestTimeoutMs + budget12.slackMs * 2 }).then(() => pg);
    const stopped = await Promise.race([changed(page), changed(tab2)]).catch(async () => assert.fail('12a: neither tab reported the identity change: ' + JSON.stringify([await page.evaluate(() => ({ ...document.body.dataset })), await tab2.evaluate(() => ({ ...document.body.dataset }))])));
    const kept = stopped === page ? tab2 : page, stoppedN = stopped === page ? 1 : 5, keptN = stopped === page ? 5 : 1;
    assert.equal(await clubState(stopped), 'none', '12a: one tab stopped'); await kept.waitForFunction(() => document.body.dataset.clubSession === 'ok'); assert.equal(await clubState(kept), 'ok', '12a: and the other did not');
    assert.match(await meOf(kept), nameOf(keptN), '12a: the cookie-backed identity is the surviving account'); assert.doesNotMatch(await meOf(kept), nameOf(stoppedN));
    assert.equal(await kept.locator('#authlink').innerText(), 'My account'); assert.equal(await stopped.locator('#authlink').innerText(), 'My account', 'both tabs show the one account the server knows');
    await stopped.evaluate(() => window.dispatchEvent(new Event('focus'))); await stopped.waitForTimeout(1500);
    assert.match(await meOf(stopped), nameOf(keptN), '12a: focusing the stopped tab did not take the cookie'); assert.equal(await clubState(stopped), 'none');
    await endOutcome(stopped, 'done', { ends: ['not captured in 12a'] }, '12a'); assert.equal((await newest(stoppedN)).state, 'REVOKED', 'the stopped tab ended its own member session'); assert.equal((await newest(keptN)).state, 'ACTIVE', 'the signed-in account is untouched');
    await stopped.reload(); await stopped.waitForFunction(() => document.body.dataset.clubSession === 'ok'); assert.match(await meOf(stopped), nameOf(keptN), '12a: after reload the stopped page shows the server identity');
    await assertIdentity(kept, keptN, '12a final', stoppedN); ok('two tabs: one stops and the other stays, with a delayed response in between, whichever cookie lands last; the server-backed account is the survivor; reload shows that account'); await ctx.close();

    // 12b. plain two-tab switch: the later explicit sign-in wins, the earlier tab stops at once (no focus needed) and its account actions are refused
    ({ ctx, page } = await open()); const tabB = await ctx.newPage(); await tabB.goto(h.base + '/app');   // tab B knows of no account yet
    await signIn(page, 5); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok'); await assertIdentity(page, 5, '12b tab 1 alone', 6);
    await tabB.locator('#auth-chip').click(); await inPageSignIn(tabB, 6); await tabB.waitForFunction(() => document.body.dataset.clubSession === 'ok');
    await page.waitForFunction(() => document.body.dataset.identityChange === 'other', null, { timeout: 8000 });
    assert.equal(await clubState(page), 'none'); assert.notEqual(await page.evaluate(async () => (await fetch('/api/member-orders', { cache: 'no-store' })).status), 200, '12b: the stopped tab cannot act as member 5');
    await endOutcome(page, 'done', { ends: ['not captured in 12b'] }, '12b'); assert.equal((await newest(5)).state, 'REVOKED', '12b: the stopped tab ended its own member session'); assert.equal((await newest(6)).state, 'ACTIVE'); assert.match(await meOf(tabB), nameOf(6)); assert.match(await meOf(page), nameOf(6), '12b: the stopped tab reads the same server identity');
    await page.locator('#auth-chip').click(); await page.getByText(/Another account is now signed in in this browser/).waitFor(); ok('plain two-tab switch: later sign-in wins, the earlier tab stops at once and says why'); await ctx.close();

    // ---- 13. the session-end contract under controlled latency and failure. Member 8 is the account that signs in second in every scenario; A is a different member each time.
    // The old tab must stop acting at once whatever the server-side end is doing; the end must complete, be retried, or fail visibly, and a failure must stay retryable.
    const switchedTabs = async (A, steps, then) => {
      ({ ctx, page } = await open()); const log = watchEnd(page); const ctl = await endScript(page, steps, then);
      const tabB = await ctx.newPage(); await tabB.goto(h.base + '/app');   // tab B knows of no account yet
      await signIn(page, A); await page.waitForFunction(() => document.body.dataset.clubSession === 'ok'); await assertIdentity(page, A, `13 member ${A} alone`, 8);
      await tabB.locator('#auth-chip').click(); await inPageSignIn(tabB, 8); await tabB.waitForFunction(() => document.body.dataset.clubSession === 'ok');
      await page.waitForFunction(() => document.body.dataset.identityChange === 'other', null, { timeout: 8000 });
      return { tabB, log, ctl }; };
    const stoppedAtOnce = async (pg, tabB, A, why) => {
      assert.equal(await clubState(pg), 'none', why + ': the old tab stopped'); assert.notEqual(await pg.evaluate(async () => (await fetch('/api/member-orders', { cache: 'no-store' })).status), 200, why + ': the old tab cannot act as member ' + A);
      assert.match(await meOf(pg), nameOf(8), why + ': the cookie-backed identity is the account that signed in second'); assert.match(await meOf(tabB), nameOf(8)); };
    // 13a. slow end: the request is held before it reaches the server. This is the harmless scheduling delay: the old tab is already blocked, the server still shows ACTIVE, and the
    // page reports 'pending' (not 'done'); when the request is released it succeeds and the final state is REVOKED.
    { const g = gate(); const { tabB, log, ctl } = await switchedTabs(7, [{ hold: g }]);
      await stoppedAtOnce(page, tabB, 7, '13a');
      for (let i = 0; i < 100 && ctl.held < 1; i++) await new Promise((r) => setTimeout(r, 100)); assert.equal(ctl.held, 1, '13a: the end request started');
      assert.equal(await page.evaluate(() => document.body.dataset.sessionEnd), 'pending', '13a: while the end request is slow the page reports pending, not done');
      assert.equal((await newest(7)).state, 'ACTIVE', '13a: the server has not been asked yet, so the old session is still ACTIVE: that is the delay window, and the old tab is blocked inside it'); assert.deepEqual(log.ends, [], '13a: no end response yet');
      g.release(); await endOutcome(page, 'done', log, '13a'); assert.deepEqual(log.ends, [200], '13a: the end request succeeded'); assert.equal((await newest(7)).state, 'REVOKED', '13a: the final state is REVOKED');
      assert.equal((await newest(8)).state, 'ACTIVE', '13a: the signed-in account is untouched'); onlyEndsWithOldCredential(log, '13a');
      ok('slow session end: the old tab is blocked at once, the server end is pending then completes, final state REVOKED'); await ctx.close(); }
    // 13b. refused twice, then succeeds: bounded retries, final state REVOKED
    { const { tabB, log } = await switchedTabs(9, [503, 503]); await stoppedAtOnce(page, tabB, 9, '13b');
      await endOutcome(page, 'done', log, '13b'); assert.deepEqual(log.ends, [503, 503, 200], '13b: two refusals, then success'); assert.equal((await newest(9)).state, 'REVOKED', '13b: the retry revoked the session'); onlyEndsWithOldCredential(log, '13b');
      ok('failed session end: retried with bounded attempts until the server confirms; final state REVOKED'); await ctx.close(); }
    // 13c. every attempt fails: the page says so (never 'done'), the old session is honestly still ACTIVE, the old tab stays blocked, and one explicit retry is offered that completes once the server answers
    { const { tabB, log, ctl } = await switchedTabs(10, [], 503); await stoppedAtOnce(page, tabB, 10, '13c');
      await endOutcome(page, 'failed', log, '13c'); assert.deepEqual(log.ends, [503, 503, 503, 503], '13c: exactly the bounded number of attempts, all refused');
      assert.equal((await newest(10)).state, 'ACTIVE', '13c: the failure is real, so the session is still ACTIVE and the page does not claim otherwise'); await stoppedAtOnce(page, tabB, 10, '13c after failure');
      await page.locator('#auth-chip').click(); await page.getByText(/could not be confirmed as ended on the server/).waitFor(); const retry = page.locator('#session-end-retry'); await retry.waitFor();
      ctl.then = 'pass'; await retry.click(); await endOutcome(page, 'done', log, '13c retry'); assert.deepEqual(log.ends, [503, 503, 503, 503, 200], '13c: the explicit retry succeeded');
      assert.equal((await newest(10)).state, 'REVOKED', '13c: final state REVOKED'); assert.equal(await page.locator('#session-end-retry').count(), 0, '13c: nothing left to retry'); onlyEndsWithOldCredential(log, '13c');
      ok('session end that keeps failing: reported as failed, not hidden; old tab stays blocked; explicit retry completes and revokes'); await ctx.close(); }
    // 13d. interrupted request (connection lost before any response), then success
    { const { tabB, log } = await switchedTabs(11, ['abort']); await stoppedAtOnce(page, tabB, 11, '13d');
      await endOutcome(page, 'done', log, '13d'); assert.deepEqual(log.ends, ['failed', 200], '13d: the interrupted request was retried'); assert.equal((await newest(11)).state, 'REVOKED', '13d: final state REVOKED'); onlyEndsWithOldCredential(log, '13d');
      ok('interrupted session end: the lost request is retried and the session ends REVOKED'); await ctx.close(); }
  }
} finally { await browser.close(); await h.close(); }
assert.equal(completed, EXPECTED_CHECKS, `expected ${EXPECTED_CHECKS} checks, ${completed} completed`);
console.log(`member-session-browser: all ${completed} checks passed`);
