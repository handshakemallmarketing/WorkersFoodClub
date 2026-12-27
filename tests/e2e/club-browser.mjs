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
const PASSWORD = process.env.SITE_PASSWORD || '', TOKEN = process.env.MEMBER_TEST_TOKEN || '', EMP_TOKEN = process.env.EMPLOYEE_TEST_TOKEN || '', EXPECTED_SHA = process.env.EXPECTED_COMMIT_SHA || '';
const FORBIDDEN_HOSTS = new Set(['workersfoodclub.com', 'www.workersfoodclub.com']);
const scrub = (text) => [PASSWORD, TOKEN, EMP_TOKEN].filter((v) => v && v.length > 3).reduce((t, v) => String(t).split(v).join('[redacted]'), String(text));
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
  const { rewrites } = JSON.parse(readFileSync(at('../../vercel.json'), 'utf8'));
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
    process.env.PREVIEW_API_AUTH_SECRET = 'b'.repeat(40); process.env.APP_ENV = 'preview';
    ext = await mountClub(env); server = createApp({ env, apiDir: at('../../api'), publicDir: at('../../public'), rewrites, extension: ext });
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
    } });
    console.log(`\n${results.length} browser checks passed`);
  } catch (e) { console.error('FAILED:', e.message); process.exitCode = 1; }
  finally { server?.closeAllConnections(); server?.close(); await ext?.close(); await db.end(); await admin.query(`DROP DATABASE IF EXISTS ${NAME}`); await admin.end(); }
}
