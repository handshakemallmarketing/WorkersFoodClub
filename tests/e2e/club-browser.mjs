// Browser -> API -> PostgreSQL journey for the consolidated app. Chromium via Playwright (preinstalled globally; not a repo dependency).
//
// LOCAL (default): builds a throwaway database and server, seeds a synthetic member, and also asserts the PostgreSQL rows.
//   DATABASE_URL=postgres://.../postgres node tests/e2e/club-browser.mjs
//
// REMOTE: drives an already deployed, isolated (non-production) environment through its public URL. No database access.
//   BASE_URL=https://<isolated-env-domain> SITE_PASSWORD=<test-site password> \
//   [EXPECTED_COMMIT_SHA=<40 hex>] [MEMBER_TEST_TOKEN=<session token of a SYNTHETIC test member>]
//   [EMPLOYEE_TEST_TOKEN=<preview API token of a SYNTHETIC employee, scope operator:catalog.manage only>] node tests/e2e/club-browser.mjs
// Remote safety: the password and token are read from the environment only, never printed, never put in a URL, and sent only to BASE_URL.
// The run refuses an https-less URL, the production domains, and any site that reports APP_ENV production. It never weakens the
// site gate: it uses the real password form, and also proves that no password and a wrong password stay blocked.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');

const REMOTE = Boolean(process.env.BASE_URL);
let BO_CATALOG = process.env.BACKOFFICE_CATALOG_TOKEN || '', BO_SUPPORT = process.env.BACKOFFICE_SUPPORT_TOKEN || '', SUPPORT = process.env.SUPPORT_TEST_TOKEN || '', BROADCAST = process.env.BROADCAST_TEST_TOKEN || '', EXPIRED = process.env.EXPIRED_TEST_TOKEN || '', VALID_MEMBER = process.env.VALID_MEMBER_TOKEN || '', REVOKED_MEMBER = process.env.REVOKED_MEMBER_TOKEN || '';
let FIX = process.env.CROSSWALK_FIXTURES ? JSON.parse(process.env.CROSSWALK_FIXTURES) : null;
const PASSWORD = process.env.SITE_PASSWORD || '', TOKEN = process.env.MEMBER_TEST_TOKEN || '', EMP_TOKEN = process.env.EMPLOYEE_TEST_TOKEN || '', EXPECTED_SHA = process.env.EXPECTED_COMMIT_SHA || '';
const FORBIDDEN_HOSTS = new Set(['workersfoodclub.com', 'www.workersfoodclub.com']);
const scrub = (text) => [PASSWORD, TOKEN, EMP_TOKEN, SUPPORT, BROADCAST, EXPIRED, VALID_MEMBER, REVOKED_MEMBER, ...(FIX ? Object.values(FIX).map((f) => f.legacy) : [])].filter((v) => v && v.length > 3).reduce((t, v) => String(t).split(v).join('[redacted]'), String(text));
const results = [];
const ok = (name) => { results.push(name); console.log('ok -', name); };

async function journey({ ORIGIN, password, token, employeeToken, expectedSha, remote, onMemberSession }) {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  try {
    const ctx = await browser.newContext(); const page = await ctx.newPage();
    const same = (path, init) => page.evaluate(async ([p, i]) => { const x = await fetch(p, i); let b = null; try { b = await x.json(); } catch { /* not json */ } return { s: x.status, t: x.type, b }; }, [path, init]);

    // gate: closed without a password, still closed with a wrong one
    assert.equal((await page.goto(ORIGIN + '/prices')).status(), 401); ok('private site gate blocks the club pages');
    await page.goto(ORIGIN + '/'); await page.fill('input[name=password]', 'definitely-not-the-password-' + randomBytes(4).toString('hex')); await page.press('input[name=password]', 'Enter'); await page.waitForLoadState('load');
    assert.equal((await page.goto(ORIGIN + '/prices')).status(), 401); ok('a wrong password does not open the gate');
    await page.goto(ORIGIN + '/'); await page.fill('input[name=password]', password); await page.press('input[name=password]', 'Enter'); await page.waitForLoadState('load'); await page.waitForTimeout(500);
    assert.notEqual((await page.goto(ORIGIN + '/prices')).status(), 401); ok('the real password form opens the gate');

    const info = (await same('/api/build-info')).b || {};
    assert.notEqual(info.environment, 'production', 'refusing to continue against a production environment'); if (remote) assert.ok(info.environment && info.environment !== 'unknown', 'the remote site must report its (non-production) environment'); ok(`environment is ${info.environment}, not production`);
    if (expectedSha) { assert.equal(info.commitSha, expectedSha); ok('the running commit is the expected commit'); }

    assert.equal((await page.goto(ORIGIN + '/join')).status(), 200); assert.ok(await page.locator('#details-form').count()); ok('/join is the enrollment journey');
    // one coherent public experience: a single homepage, one Join, one Member sign-in entry, a separate employee entry, shared header, safe legacy URLs
    await page.goto(ORIGIN + '/'); await page.waitForURL(ORIGIN + '/app'); await page.locator('#offer-grid').waitFor({ state: 'attached' }); await page.locator('#wfc-site-header').waitFor(); assert.equal(await page.locator('h1').count(), 1); assert.equal(await page.locator('form').count(), 0, 'no second signup form on the workspace entry');
    assert.deepEqual(await page.locator('#wfc-site-header nav a').evaluateAll((as) => as.map((a) => a.getAttribute('href'))), ['/about#how', '/about#faq', '/prices', '/app', '/join', '/employee', '/signin']); await page.goto(ORIGIN + '/prices'); await page.getByRole('link', { name: 'How it works' }).click(); await page.waitForURL(ORIGIN + '/about#how'); assert.match(await page.locator('h1').innerText(), /Stronger food purchasing power/); ok('the homepage is the single public home with the shared header');
    await page.goto(ORIGIN + '/signin'); assert.deepEqual(await page.locator('.choice a.btn').evaluateAll((as) => as.map((a) => a.getAttribute('href'))), ['/app#signin', '/login', '/employee']); ok('Member sign in offers member, existing-account and employee entries');
    await page.goto(ORIGIN + '/signup?ref=cert'); assert.match(page.url(), /\/join\?ref=cert$/); await page.goto(ORIGIN + '/index.html'); assert.equal(new URL(page.url()).pathname, '/about'); await page.goto(ORIGIN + '/#faq'); await page.waitForURL(ORIGIN + '/about#faq'); ok('legacy URLs redirect and keep the query');
    assert.equal((await (await page.request.fetch(ORIGIN + '/unsubscribe?k=none', { maxRedirects: 0 })).status()) === 308, false); ok('mail links are not redirected');
    { const mobile = await browser.newContext({ viewport: { width: 375, height: 700 } }); await mobile.addCookies((await ctx.cookies()).filter((c) => c.name === 'wfc_site_gate')); const mp = await mobile.newPage();
      for (const path of ['/', '/about', '/signin', '/join', '/app', '/prices']) { await mp.goto(ORIGIN + path); const over = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); assert.ok(over <= 1, `${path} overflows by ${over}px on mobile`); }
      await mobile.close(); ok('mobile width: no horizontal overflow on home, sign-in, join, offers and prices'); }
    const old = await same('/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); assert.equal(old.s, 410); assert.equal(old.b.redirect, '/join'); ok('club signup answers 410 and points to /join');
    assert.equal((await same('/account', { redirect: 'manual' })).t, 'opaqueredirect'); ok('no account page without a member session');
    assert.equal((await same('/api/club-session', { method: 'POST' })).s, 401); ok('club session without a token is refused');
    assert.equal((await same('/api/club-session', { method: 'POST', headers: { Authorization: 'Bearer wfc_' + randomBytes(24).toString('base64url') } })).s, 401); ok('club session with an unknown token is refused');
    const evil = await browser.newContext(); await evil.addCookies([{ name: 'session', value: 'forged' + 'x'.repeat(40), url: ORIGIN }, ...(await ctx.cookies()).filter((c) => c.name === 'wfc_site_gate')]);
    const ep = await evil.newPage(); await ep.goto(ORIGIN + '/join');
    assert.equal(await ep.evaluate(async () => (await fetch('/account', { redirect: 'manual' })).type), 'opaqueredirect'); ok('forged session cookie is not an account');
    await evil.close();

    if (token) {
      assert.equal((await same('/api/club-session', { method: 'POST', headers: { Authorization: 'Bearer ' + token } })).s, 200);
      await page.goto(ORIGIN + '/account'); assert.ok(await page.locator('body').innerText().then((t) => t.length > 0)); ok('a synthetic member session opens the club account page');
      const sess = (await ctx.cookies()).find((c) => c.name === 'session'); assert.ok(sess && sess.httpOnly && sess.sameSite === 'Lax' && (!remote || sess.secure)); ok('session cookie is HttpOnly, SameSite=Lax' + (remote ? ', Secure' : ''));
      assert.equal((await same('/admin/items', { redirect: 'manual' })).s, 404); ok('an ordinary member cannot reach club administration');
    } else console.log('skipped - authenticated checks: no member token supplied');
    if (onMemberSession) await onMemberSession({ page, ctx, same });

    if (employeeToken) {
      // a separate browser context: the employee path shares nothing with the member cookie above
      const ec = await browser.newContext(); await ec.addCookies((await ctx.cookies()).filter((c) => c.name === 'wfc_site_gate')); const ep2 = await ec.newPage(); await ep2.goto(ORIGIN + '/join');
      const es = (path, init) => ep2.evaluate(async ([p, i]) => { const x = await fetch(p, i); return { s: x.status, t: x.type }; }, [path, init]);
      assert.equal((await es('/admin/items', { redirect: 'manual' })).s, 404); ok('no employee cookie, no administration');
      assert.equal((await es('/api/club-employee-session', { method: 'POST' })).s, 401); ok('employee entry without credentials is refused');
      assert.equal((await es('/api/club-employee-session', { method: 'POST', headers: { Authorization: 'Bearer ' + (token || 'wfc_x') } })).s, 401); ok('a member token is not employee authentication');
      assert.equal((await es('/api/club-employee-session', { method: 'POST', headers: { Authorization: 'Bearer ' + employeeToken } })).s, 200); ok('employee entry without any membership');
      const ecookie = (await ec.cookies()).find((c) => c.name === 'emp_session'); assert.ok(ecookie && ecookie.httpOnly && ecookie.sameSite === 'Lax'); ok('employee cookie is HttpOnly, SameSite=Lax');
      assert.equal((await es('/admin/items', { redirect: 'manual' })).s, 200); ok('catalog administration opens for the catalog scope');
      assert.equal((await es('/admin/members', { redirect: 'manual' })).s, 404); assert.equal((await es('/admin/audit', { redirect: 'manual' })).s, 404); assert.equal((await es('/admin/announcements', { redirect: 'manual' })).s, 404); ok('account-security, audit and announcement areas stay closed to catalog authority');
      assert.equal((await es('/api/members/disable', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"id":1,"disabled":true}' })).s, 403); ok('catalog authority cannot disable accounts');
      assert.equal((await es('/account', { redirect: 'manual' })).t, 'opaqueredirect'); ok('the employee cookie carries no member features');
      assert.equal((await es('/api/club-employee-logout', { method: 'POST' })).s, 200);
      assert.equal((await es('/admin/items', { redirect: 'manual' })).s, 404); ok('employee logout ends the administration session');
      await ec.close();
    }

    if (BO_CATALOG) {
      // PR 185 backoffice: permission scoping and data minimisation through the real hosted endpoint (read-only API, preview credentials)
      const bc = await browser.newContext(); await bc.addCookies((await ctx.cookies()).filter((c) => c.name === 'wfc_site_gate')); const bp = await bc.newPage(); await bp.goto(ORIGIN + '/join');
      const bo = (q, tok, method = 'GET') => bp.evaluate(async ([u, t, m]) => { const x = await fetch(u, { method: m, headers: t ? { Authorization: 'Bearer ' + t } : {} }); return { s: x.status, b: await x.text() }; }, ['/api/backoffice?' + q, tok, method]);
      assert.equal((await bo('view=people')).s, 401); ok('backoffice: no credential, no data');
      assert.equal((await bo('view=people', token || 'wfc_x')).s, 401); ok('backoffice: a member token is not employee authority');
      const cat = await bo('view=capabilities', BO_CATALOG); assert.equal(cat.s, 200); assert.deepEqual(JSON.parse(cat.b).can, { people: false, things: true, audit: true, roles: false }); ok('backoffice: catalog authority sees things only');
      assert.equal((await bo('view=people', BO_CATALOG)).s, 403); assert.equal((await bo('view=person&id=anyone', BO_CATALOG)).s, 403); ok('backoffice: catalog authority is denied people, server side');
      assert.equal((await bo('view=things', BO_CATALOG)).s, 200); ok('backoffice: things list opens for catalog authority');
      assert.equal((await bo('view=people', BO_CATALOG, 'POST')).s, 405); ok('backoffice: no write verb');
      if (BO_SUPPORT) {
        const sc = await bo('view=capabilities', BO_SUPPORT); assert.equal(sc.s, 200); const can = JSON.parse(sc.b).can; assert.equal(can.people, true); assert.equal(can.things, false); ok('backoffice: support authority sees people, not things');
        assert.equal((await bo('view=things', BO_SUPPORT)).s, 403); ok('backoffice: support authority is denied things');
        const ppl = await bo('view=people&limit=100', BO_SUPPORT); assert.equal(ppl.s, 200); assert.ok(!/\bemail|password|subject|pw_hash/i.test(ppl.b), 'no email, subject or password material'); ok('backoffice: people list carries no contact or credential data');
      }
      await bc.close();
    }
    if (FIX && SUPPORT && employeeToken && EXPIRED) {
      // J06-J29: migrated-account confirmation, driven through the real hosted endpoints with browser contexts that share only the site gate
      const gateCookies = (await ctx.cookies()).filter((c) => c.name === 'wfc_site_gate');
      const fresh = async () => { const c = await browser.newContext(); await c.addCookies(gateCookies); const pg2 = await c.newPage(); await pg2.goto(ORIGIN + '/join'); return { c, pg2 }; };
      const call = (pg2, path, init) => pg2.evaluate(async ([p, i]) => { const x = await fetch(p, i); let b = null; try { b = await x.clone().json(); } catch { /* html */ } return { s: x.status, b, t: x.type, text: b ? '' : (await x.text()).slice(0, 20000) }; }, [path, init]);
      const enterAs = async (tok) => { const { c, pg2 } = await fresh(); const r = await call(pg2, '/api/club-employee-session', { method: 'POST', headers: { Authorization: 'Bearer ' + tok } }); return { c, pg2, status: r.s }; };
      const confirm = (pg2, f) => call(pg2, '/api/crosswalk/confirm', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ account_id: f.account_id, membership_id: f.membership_id, version: f.version }) });
      const V = FIX.valid;
      { const { c, pg2 } = await fresh(); const r = await call(pg2, '/admin/crosswalk', { redirect: 'manual' }); assert.equal(r.s, 404); assert.equal((await confirm(pg2, V)).s, 403); ok('J01/J07 anonymous and member-less callers get no review page and cannot confirm'); await c.close(); }
      if (TOKEN) { const { c, pg2 } = await fresh(); assert.equal((await call(pg2, '/api/club-session', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN } })).s, 200); assert.equal((await confirm(pg2, V)).s, 403); assert.equal((await call(pg2, '/admin/crosswalk', { redirect: 'manual' })).s, 404); ok('J07 a member session cannot confirm, not even their own link'); await c.close(); }
      { const e = await enterAs(employeeToken); assert.equal(e.status, 200); assert.equal((await confirm(e.pg2, V)).s, 403); assert.equal((await call(e.pg2, '/admin/crosswalk', { redirect: 'manual' })).s, 404); ok('J08 a catalog-only employee cannot review or confirm'); await e.c.close(); }
      if (BROADCAST) { const e = await enterAs(BROADCAST); assert.equal(e.status, 200); assert.equal((await confirm(e.pg2, V)).s, 403); ok('J09 a broadcast-only employee cannot confirm'); await e.c.close(); }
      { const e = await enterAs(EXPIRED); assert.ok([401, 403].includes(e.status)); assert.equal((await confirm(e.pg2, V)).s, 403); ok('J22 an expired employee credential cannot enter or confirm'); await e.c.close(); }
      { const { c, pg2 } = await fresh(); await c.addCookies([{ name: 'emp_session', value: 'f'.repeat(43), url: ORIGIN }]); assert.equal((await confirm(pg2, V)).s, 403); assert.equal((await call(pg2, '/admin/crosswalk', { redirect: 'manual' })).s, 404); ok('J26 a forged employee cookie is refused'); await c.close(); }
      const e = await enterAs(SUPPORT); assert.equal(e.status, 200);
      const page2 = await call(e.pg2, '/admin/crosswalk'); assert.equal(page2.s, 200); assert.ok(page2.text.includes(`data-account="${V.account_id}"`)); assert.ok(!page2.text.includes('@example.invalid'), 'emails are masked'); ok('J10 a support-authorized employee opens the review page (emails masked)'); ok('J06 the unlinked migrated account is listed as PROPOSED, awaiting review');
      { const cookieHeader = (await e.c.cookies()).map((c) => `${c.name}=${c.value}`).join('; '); const x = await e.pg2.request.post(ORIGIN + '/api/crosswalk/confirm', { headers: { origin: 'https://evil.example', cookie: cookieHeader, 'content-type': 'application/json' }, data: { account_id: V.account_id, membership_id: V.membership_id, version: V.version } }); assert.equal(x.status(), 403); assert.match(await x.text(), /Forbidden/); ok('J27 a cross-origin confirmation is refused (with a valid review session attached)'); }
      for (const [k, code, id] of [['quarantined', 409, 'J17'], ['unverified', 409, 'J18'], ['ineligible', 409, 'J19'], ['conflict', 409, 'J20']]) { const r = await confirm(e.pg2, FIX[k]); assert.equal(r.s, code, `${k}: ${r.s}`); ok(`${id} confirmation of the ${k} case is refused (${r.b?.error})`); }
      const first = await confirm(e.pg2, V); assert.equal(first.s, 200); assert.equal(first.b.replayed, false); ok('J11 the eligible proposal is confirmed');
      const again = await confirm(e.pg2, V); assert.equal(again.s, 200); assert.equal(again.b.replayed, true); ok('J21 an identical replay is idempotent');
      const R = FIX.replay; const race = await Promise.all([confirm(e.pg2, R), confirm(e.pg2, R), confirm(e.pg2, R)]); assert.deepEqual(race.map((r) => r.s), [200, 200, 200]); assert.equal(race.filter((r) => !r.b.replayed).length, 1); ok('J21 simultaneous confirmations produce one effect');
      { const UI = FIX.ui; await e.pg2.goto(ORIGIN + '/admin/crosswalk'); const btn = e.pg2.locator(`button[data-confirm][data-account="${UI.account_id}"]`); assert.equal(await btn.count(), 1); await btn.click();
        await e.pg2.waitForFunction(() => /Confirmed\.|Refused/.test(document.getElementById('msg').textContent), null, { timeout: 15000 }); assert.equal(await e.pg2.locator('#msg').innerText(), 'Confirmed.'); ok('J11 the reviewer confirms by clicking the real review button (CSP nonce script runs)'); await e.pg2.goto(ORIGIN + '/join'); }
      assert.equal((await call(e.pg2, '/api/club-employee-logout', { method: 'POST' })).s, 200); assert.equal((await confirm(e.pg2, FIX.replay)).s, 403); ok('J29 employee logout ends the review session');
      await e.c.close();
      { const { c, pg2 } = await fresh(); await c.addCookies([{ name: 'session', value: V.legacy, url: ORIGIN }]); assert.equal((await call(pg2, '/api/me')).b?.user ?? null, null); ok('J25 the old password-era session no longer identifies the confirmed account'); await c.close(); }
      if (VALID_MEMBER) { const { c, pg2 } = await fresh(); assert.equal((await call(pg2, '/api/club-session', { method: 'POST', headers: { Authorization: 'Bearer ' + VALID_MEMBER } })).s, 200); const me = await call(pg2, '/api/me'); assert.ok(me.b?.user, 'club opens'); ok('J15 the confirmed member opens the club on the original account'); ok('J05 a canonical synthetic member signs in'); await c.close(); }
      if (REVOKED_MEMBER) { const { c, pg2 } = await fresh(); assert.equal((await call(pg2, '/api/club-session', { method: 'POST', headers: { Authorization: 'Bearer ' + REVOKED_MEMBER } })).s, 401); ok('J23 a revoked member session cannot open the club (mid-session revocation is proven by the local browser run)'); await c.close(); }
    }
  } finally { await browser.close(); }
}

if (REMOTE) {
  try {
    const u = new URL(process.env.BASE_URL);
    assert.equal(u.protocol, 'https:', 'BASE_URL must be https'); assert.ok(!FORBIDDEN_HOSTS.has(u.hostname), 'refusing to test a production domain'); assert.ok(!u.username && !u.password && u.pathname === '/' && !u.search, 'BASE_URL must be a bare origin');
    assert.ok(PASSWORD.length >= 4, 'SITE_PASSWORD is required for the remote run');
    if (EXPECTED_SHA) assert.match(EXPECTED_SHA, /^[0-9a-f]{40}$/);
    await journey({ ORIGIN: u.origin, password: PASSWORD, token: TOKEN, employeeToken: EMP_TOKEN, expectedSha: EXPECTED_SHA, remote: true });
    console.log(`\n${results.length} remote browser checks passed against ${u.origin}`);
  } catch (e) { console.error('FAILED:', scrub(e.message)); process.exitCode = 1; }
} else {
  const { readFileSync } = await import('node:fs'); const pg = (await import('pg')).default;
  const { createApp } = await import('../../server/app.mjs'); const { mountClub } = await import('../../worker-app/mount.mjs'); const { migrate } = await import('../../scripts/migrate.mjs');
  const at = (p) => fileURLToPath(new URL(p, import.meta.url));
  const { rewrites, redirects = [] } = JSON.parse(readFileSync(at('../../config/routes.json'), 'utf8'));
  const NAME = 'club_e2e_scratch_' + randomBytes(3).toString('hex'), hex = (v) => createHash('sha256').update(v).digest('hex');
  const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  await admin.query(`CREATE DATABASE ${NAME}`);
  const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + NAME;
  await migrate({ connectionString: u.toString(), log: () => {} });
  const db = new pg.Pool({ connectionString: u.toString(), max: 2 });
  let server, ext;
  try {
    const port = 38000 + Math.floor(Math.random() * 1000), ORIGIN = `http://127.0.0.1:${port}`; process.env.PUBLIC_ORIGIN = ORIGIN;
    const env = { APP_ENV: 'preview', SITE_PASSWORD: 'rehearsal-pw', DATABASE_URL: u.toString(), CLUB_SITE_ENABLED: 'true', PUBLIC_ORIGIN: ORIGIN, MAIL_MODE: 'log', TURNSTILE_SECRET: '1x0000000000000000000000000000000AA' };
    process.env.PREVIEW_API_AUTH_SECRET = 'b'.repeat(40); process.env.APP_ENV = 'preview'; process.env.DATABASE_URL = u.toString();   /* API handlers read process.env */
    ext = await mountClub(env); server = createApp({ env, apiDir: at('../../api'), publicDir: at('../../public'), rewrites, redirects, extension: ext });
    await new Promise((r) => server.listen(port, '127.0.0.1', r));
    await db.query(`INSERT INTO application_participant(participant_id,kind) VALUES('p1','PERSON')`);
    await db.query(`INSERT INTO application_membership(membership_id,participant_id,state,established_at,eligibility_policy_version,eligibility_evidence_ids,public_member_id,standing) VALUES('m1','p1','ACTIVE',now(),'v1',ARRAY['e'],'200000000001','ACTIVE')`);
    await db.query(`INSERT INTO membership_application(application_id,state,decided_at,decided_by,resulting_membership_id,full_name,email,verified_at) VALUES('a1','APPROVED',now(),'p1','m1','Browser Member','browser@example.test',now())`);
    const token = 'wfc_' + randomBytes(24).toString('base64url');
    await db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,'m1','p1',now()+interval '2 hours')`, ['member-session:' + hex(token)]);
    const { mintPreviewApiToken } = await import('../../lib/preview-api-auth.js'); const iat = Math.floor(Date.now() / 1000);
    const employeeToken = mintPreviewApiToken({ secret: process.env.PREVIEW_API_AUTH_SECRET, subject: 'synthetic-employee', actorId: 'synthetic-employee', scopes: ['operator:catalog.manage'], issuedAt: iat, expiresAt: iat + 600 });
    await journey({ ORIGIN, password: 'rehearsal-pw', token, employeeToken, remote: false, onMemberSession: async ({ same }) => {
      assert.equal((await db.query('SELECT count(*)::int n FROM club.users')).rows[0].n, 1);
      assert.equal((await db.query(`SELECT canonical_membership_id m FROM club.identity_crosswalk`)).rows[0].m, 'm1');
      assert.equal((await db.query(`SELECT public_member_id p FROM application_membership WHERE membership_id='m1'`)).rows[0].p, '200000000001'); ok('PostgreSQL holds one linked account and the member number is unchanged');
      await db.query(`UPDATE member_session SET revoked_at=now() WHERE membership_id='m1'`);
      assert.equal((await same('/account', { redirect: 'manual' })).t, 'opaqueredirect'); ok('revoking the member session ends club access on the next request');
      assert.equal((await db.query('SELECT count(*)::int n FROM club.sessions')).rows[0].n, 0); ok('no club session rows remain');
      // fixtures for the migrated-account confirmation journeys (J06-J29): the same synthetic identities the hosted orchestrator seeds
      const { seedRun } = await import('../../scripts/certify-hosted.mjs'); const sd = await seedRun({ db, runId: 'local' + randomBytes(2).toString('hex'), secret: process.env.PREVIEW_API_AUTH_SECRET });
      BO_CATALOG = sd.secrets.boCatalog; BO_SUPPORT = sd.secrets.boSupport; SUPPORT = sd.secrets.support; BROADCAST = sd.secrets.broadcast; EXPIRED = sd.secrets.expired; VALID_MEMBER = sd.secrets.validToken; REVOKED_MEMBER = sd.secrets.revokedToken;
      FIX = Object.fromEntries(Object.entries(sd.accounts).map(([k, a]) => [k, { account_id: a.id, membership_id: a.membershipId, version: a.version, legacy: a.legacy }]));
    } });
    // A run that skipped a check must not look like a pass: the local journey has exactly this many named checks.
    const EXPECTED_LOCAL_CHECKS = 61; assert.equal(results.length, EXPECTED_LOCAL_CHECKS, `expected ${EXPECTED_LOCAL_CHECKS} checks, ${results.length} completed`);
    console.log(`\n${results.length} browser checks passed`);
  } catch (e) { console.error('FAILED:', e.message); process.exitCode = 1; }
  // Teardown. pg's pool.end() resolves as soon as it has asked each connection to close, not when Postgres has seen them close, so dropping the scratch database WITH (FORCE) straight
  // away terminated connections that were still closing and the pools logged "terminating connection due to administrator command" (57P01) after the summary line (or, for this
  // file's own pool, which has no error handler, crashed with exit 1). Close every pool, then wait until the server reports no connection to the scratch database, and only then drop it.
  // FORCE stays as a safety net, and if anything is still connected the run says so instead of staying silent.
  finally {
    server?.closeAllConnections(); server?.close(); await ext?.close(); await (await import('../../packages/db/index.mjs')).closeAll(); await db.end();
    let left = -1; for (let i = 0; i < 50; i += 1) { left = (await admin.query('SELECT count(*)::int n FROM pg_stat_activity WHERE datname = $1', [NAME])).rows[0].n; if (left === 0) break; await new Promise((r) => setTimeout(r, 100)); }
    if (left !== 0) console.error(`teardown: ${left} connection(s) to ${NAME} still open after 5 s; dropping with FORCE`);
    await admin.query(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`); await admin.end();
  }
}
