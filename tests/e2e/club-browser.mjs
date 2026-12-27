// Browser -> API -> PostgreSQL journey for the consolidated app, against a throwaway database. Not part of `pnpm test` (needs Chromium).
//   DATABASE_URL=postgres://.../postgres node tests/e2e/club-browser.mjs
// Same journey against a deployed isolated environment: BASE_URL + SITE_PASSWORD + DATABASE_URL of that environment's scratch copy are NOT supported here; see docs/consolidation/RAILWAY_READINESS.md.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // preinstalled globally; not a repo dependency
import { createApp } from '../../server/app.mjs';
import { mountClub } from '../../worker-app/mount.mjs';
import { migrate } from '../../scripts/migrate.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const { rewrites } = JSON.parse(readFileSync(at('../../vercel.json'), 'utf8'));
const NAME = 'club_e2e_scratch_' + randomBytes(3).toString('hex');
const hex = (v) => createHash('sha256').update(v).digest('hex');
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
await admin.query(`CREATE DATABASE ${NAME}`);
const u = new URL(process.env.DATABASE_URL); u.pathname = '/' + NAME;
await migrate({ connectionString: u.toString(), log: () => {} });
const db = new pg.Pool({ connectionString: u.toString(), max: 2 });
const results = [];
let server, ext, browser;
try {
  const port = 38000 + Math.floor(Math.random() * 1000), ORIGIN = `http://127.0.0.1:${port}`;
  process.env.PUBLIC_ORIGIN = ORIGIN;
  const env = { APP_ENV: 'preview', SITE_PASSWORD: 'rehearsal-pw', DATABASE_URL: u.toString(), CLUB_SITE_ENABLED: 'true', PUBLIC_ORIGIN: ORIGIN, MAIL_MODE: 'log', TURNSTILE_SECRET: '1x0000000000000000000000000000000AA' };
  ext = await mountClub(env);
  server = createApp({ env, apiDir: at('../../api'), publicDir: at('../../public'), rewrites, extension: ext });
  await new Promise((r) => server.listen(port, '127.0.0.1', r));
  const ok = (name) => { results.push(name); console.log('ok -', name); };

  await db.query(`INSERT INTO application_participant(participant_id,kind) VALUES('p1','PERSON')`);
  await db.query(`INSERT INTO application_membership(membership_id,participant_id,state,established_at,eligibility_policy_version,eligibility_evidence_ids,public_member_id,standing) VALUES('m1','p1','ACTIVE',now(),'v1',ARRAY['e'],'200000000001','ACTIVE')`);
  await db.query(`INSERT INTO membership_application(application_id,state,decided_at,decided_by,resulting_membership_id,full_name,email,verified_at) VALUES('a1','APPROVED',now(),'p1','m1','Browser Member','browser@example.test',now())`);
  const token = 'wfc_' + randomBytes(24).toString('base64url');
  await db.query(`INSERT INTO member_session(session_id,membership_id,participant_id,expires_at) VALUES($1,'m1','p1',now()+interval '2 hours')`, ['member-session:' + hex(token)]);

  browser = await chromium.launch({ args: ['--no-sandbox'] });
  const ctx = await browser.newContext(); const page = await ctx.newPage();

  // 1. closed gate
  let r = await page.goto(ORIGIN + '/prices'); assert.equal(r.status(), 401); ok('private site gate blocks the club pages');
  // 2. open gate through the real form
  await page.goto(ORIGIN + '/'); await page.fill('input[name=password]', 'rehearsal-pw'); await page.press('input[name=password]', 'Enter'); await page.waitForLoadState('load'); await page.waitForTimeout(500);
  r = await page.goto(ORIGIN + '/join'); assert.equal(r.status(), 200); assert.ok(await page.locator('#details-form').count()); ok('/join is the enrollment journey');
  // 3. old signup retired, from inside the page context (same-origin, as a browser would call it)
  const old = await page.evaluate(async () => { const x = await fetch('/api/signup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); return { s: x.status, b: await x.json() }; });
  assert.equal(old.s, 410); assert.equal(old.b.redirect, '/join'); ok('club signup answers 410 and points to /join');
  // 4. not signed in: account page does not show an account
  const anon = await page.evaluate(async () => (await fetch('/account', { redirect: 'manual' })).type); assert.equal(anon, 'opaqueredirect'); ok('no account page without a member session (redirected to login)');
  // 5. the member session opens the club session, in the browser
  const st = await page.evaluate(async (t) => (await fetch('/api/club-session', { method: 'POST', headers: { Authorization: 'Bearer ' + t } })).status, token); assert.equal(st, 200);
  await page.goto(ORIGIN + '/account'); assert.ok(/Browser Member/.test(await page.content())); ok('member session opens the club account page');
  const cookies = await ctx.cookies(); const sess = cookies.find((c) => c.name === 'session'); assert.ok(sess && sess.httpOnly && sess.sameSite === 'Lax'); ok('session cookie is HttpOnly and SameSite=Lax');
  // 6. database state
  assert.equal((await db.query('SELECT count(*)::int n FROM club.users')).rows[0].n, 1);
  assert.equal((await db.query(`SELECT canonical_membership_id m, state FROM club.identity_crosswalk`)).rows[0].m, 'm1');
  assert.equal((await db.query(`SELECT public_member_id p FROM application_membership WHERE membership_id='m1'`)).rows[0].p, '200000000001'); ok('PostgreSQL holds one linked account and the member number is unchanged');
  // 7. adverse: a forged club cookie, then suspension
  const evil = await browser.newContext(); await evil.addCookies([{ name: 'session', value: 'forged' + 'x'.repeat(40), url: ORIGIN }, ...(await ctx.cookies()).filter((c) => c.name === 'wfc_site_gate')]);
  const ep = await evil.newPage(); await ep.goto(ORIGIN + '/join'); assert.equal(await ep.evaluate(async () => (await fetch('/account', { redirect: 'manual' })).type), 'opaqueredirect'); ok('forged session cookie is not an account');
  await db.query(`UPDATE application_membership SET state='SUSPENDED', standing='SUSPENDED' WHERE membership_id='m1'`);
  assert.equal(await page.evaluate(async () => (await fetch('/account', { redirect: 'manual' })).type), 'opaqueredirect'); ok('suspension ends club access on the next request');
  assert.equal((await db.query('SELECT count(*)::int n FROM club.sessions')).rows[0].n, 0); ok('suspended member has no club sessions left');
  console.log(`\n${results.length} browser checks passed`);
} catch (e) { console.error('FAILED:', e.message); process.exitCode = 1; }
finally { await browser?.close(); server?.closeAllConnections(); server?.close(); await ext?.close(); await db.end(); await admin.query(`DROP DATABASE IF EXISTS ${NAME}`); await admin.end(); }
