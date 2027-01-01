// The club site (ported Cloudflare Worker) mounted into the main HTTP server: off by default, claims only its own paths,
// leaves the main app's routes alone, shares one origin. Needs DATABASE_URL (any Postgres; creates schema "club").
import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../server/app.mjs';
import { clubMatches } from '../../worker-app/mount.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
import { readFileSync } from 'node:fs';
const { rewrites, redirects } = JSON.parse(readFileSync(at('../../config/routes.json'), 'utf8'));

test('enterprise positioning remains aligned across integrated, legacy candidate, and acquisition surfaces', async () => {
  const { alignBusinessCopy, port } = await import('../../worker-app/tools/port-worker.mjs');
  const snapshot = readFileSync(at('../../worker-app/source/cloudflare/worker.js'), 'utf8');
  const generated = readFileSync(at('../../worker-app/worker.mjs'), 'utf8');
  const home = readFileSync(at('../../public/index.html'), 'utf8');
  const candidate = alignBusinessCopy(snapshot);
  const required = /greater price resilience/;
  const obsolete = /member-based food purchasing club|buys on their behalf|Register as a member/;
  for (const text of [home, generated, candidate]) {
    assert.match(text, required);
    assert.doesNotMatch(text, obsolete);
  }
  assert.equal(port(snapshot), generated);
  assert.match(snapshot, /member-based food purchasing club/, 'historical snapshot remains unchanged');
  assert.match(candidate, /Creating a website account does not establish membership eligibility/);
  const acquisition = readFileSync(at('../../docs/acquisition/TRACEABILITY.md'), 'utf8');
  assert.match(acquisition, /supply-orchestration and price-resilience enterprise/);
  assert.doesNotMatch(acquisition, /The business is an online discount grocery/);
});

test('route claims: club paths yes, main app paths no, "/" never', () => {
  for (const p of ['/login', '/prices', '/account', '/api/signup', '/api/me', '/events/12.ics', '/img/3', '/admin/members/4/logins', '/admin/sessions']) assert.ok(clubMatches(p), p);
  for (const p of ['/join', '/activate', '/employee', '/settings', '/api/membership-apply', '/api/member-number-recovery-start', '/api/db-health', '/styles.css', '/events/x', '/img/', '/admin']) assert.ok(!clubMatches(p), p);
  assert.ok(!clubMatches('/'), '/ always stays with the main app'); assert.ok(clubMatches('/api/club-session'));
});

test('every main-app API name and page is untouched by the club claims', async () => {
  const { readdirSync } = await import('node:fs');
  for (const f of readdirSync(at('../../api'))) assert.ok(!clubMatches('/api/' + f.replace(/\.js$/, '')), f);
  for (const f of readdirSync(at('../../public')).filter((x) => x.endsWith('.html'))) assert.ok(!clubMatches('/' + f.replace(/\.html$/, '')), f);
});

test('disabled: no extension, nothing is mounted', async () => {
  const { mountClub } = await import('../../worker-app/mount.mjs');
  assert.equal(await mountClub({}), null); assert.equal(await mountClub({ CLUB_SITE_ENABLED: 'false', DATABASE_URL: 'x' }), null);
  await assert.rejects(mountClub({ CLUB_SITE_ENABLED: 'true' }), /DATABASE_URL/);
  await assert.rejects(mountClub({ CLUB_SITE_ENABLED: 'true', DATABASE_URL: 'x' }), /PUBLIC_ORIGIN/);
});

test('mounted end to end on one server', { skip: !process.env.DATABASE_URL && 'set DATABASE_URL' }, async () => {
  const { assertScratchDatabase } = await import('../../worker-app/test/scratch-guard.mjs'); assertScratchDatabase(process.env.DATABASE_URL);
  process.env.PUBLIC_ORIGIN = 'https://club.test';
  const env = { APP_ENV: 'preview', SITE_PASSWORD: 'rehearsal-pw', DATABASE_URL: process.env.DATABASE_URL, CLUB_SITE_ENABLED: 'true', PUBLIC_ORIGIN: 'https://club.test', MAIL_MODE: 'log', TURNSTILE_SECRET: 's' };
  const { mountClub } = await import('../../worker-app/mount.mjs');
  const ext = await mountClub(env);
  const server = createApp({ env, apiDir: at('../../api'), publicDir: at('../../public'), rewrites, redirects, extension: ext });
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const bare = (p) => fetch(base + p, { redirect: 'manual', headers: { 'x-forwarded-proto': 'https' } });
  try {
    for (const p of ['/', '/app', '/about', '/login', '/prices', '/api/me', '/api/login']) assert.equal((await bare(p)).status, 401, `${p} is closed behind the test-site password`);
    const gate = await fetch(base + '/_site-gate', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=rehearsal-pw' });
    const cookie = gate.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    const get = (p, h = {}) => fetch(base + p, { redirect: 'manual', headers: { 'x-forwarded-proto': 'https', cookie, ...h } });
    const root = await get('/'); assert.equal(root.status, 307); assert.equal(root.headers.get('location'), '/app');
    const app = await get('/app'); assert.equal(app.status, 200); assert.match(await app.text(), /id="offer-grid"/);
    const home = await get('/about'); assert.equal(home.status, 200); const homeHtml = await home.text(); assert.ok(homeHtml.includes('id="wfc-site-header"') && !/<form|api\/signup/.test(homeHtml), '/about is the main application\'s secondary information page (shared header, no second signup form), not the Worker page');
    assert.match(homeHtml, /Stronger food purchasing power/); assert.match(homeHtml, /greater price resilience/); assert.doesNotMatch(homeHtml, /member-based food purchasing club|buys on their behalf/);
    const prices = await get('/prices'); assert.equal(prices.status, 200); assert.ok(prices.headers.get('content-security-policy'), 'club response has club security headers');
    assert.equal((await get('/login')).status, 200);
    assert.equal((await get('/account')).status, 302);
    assert.equal((await get('/api/me')).status, 200);
    assert.equal((await get('/join')).status, 200, 'main page still served');
    assert.equal((await get('/api/nope')).status, 404);
    const post = await fetch(base + '/api/login', { method: 'POST', headers: { cookie, origin: 'https://evil.test', 'content-type': 'application/json' }, body: '{}' });
    assert.equal(post.status, 403, 'club origin check still applies');
  } finally { server.closeAllConnections(); server.close(); await ext.close(); }
});
