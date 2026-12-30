// Browser test of the REAL employee page (public/employee.html + employee.js) served by the real server, with only the external pieces
// stubbed at the network edge: Google's script and the three API answers. It proves the page wires the club entry to the existing sign-in and
// step-up flow: one credential, the explicit step-up intent header on the session mint, the employee session header on club entry,
// no credential in a URL, and navigation to the area the granted scopes allow. It does not certify a real identity provider.
//   node tests/e2e/employee-entry-ui.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../server/app.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const { rewrites } = JSON.parse(readFileSync(at('../../config/routes.json'), 'utf8'));
const CREDENTIAL = 'aaa.bbb.ccc', SESSION = 'wfc-employee-v1.sess.sig';
const env = { APP_ENV: 'preview', SITE_PASSWORD: 'rehearsal-pw' };
const server = createApp({ env, apiDir: at('../../api'), publicDir: at('../../public'), rewrites });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const gate = await fetch(origin + '/_site-gate', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'password=rehearsal-pw' });
const gateCookie = gate.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ').split('=');
const open = async () => { const c = await browser.newContext(); await c.addCookies([{ name: gateCookie[0], value: gateCookie.slice(1).join('='), url: origin }]); const p = await c.newPage(); return p; };
let failed = false;
try {
  for (const scopes of [['operator:catalog.manage'], ['operator:support.manage'], ['operator:broadcast.manage']]) {
    const page = await open(); const calls = []; const urls = [];
    page.on('request', (r) => { urls.push(r.url()); if (process.env.DBG) console.log('req', r.url().slice(0, 90)); });
    await page.route('**/api/auth-client-config', (r) => r.fulfill({ json: { environment: 'production', provider: 'google', configured: true, clientId: 'test-client' } }));
    await page.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{id:{initialize:(o)=>{window.__cb=o.callback},renderButton:(t)=>{const b=document.createElement('button');b.id='fake-google';b.textContent='Sign in with Google';b.onclick=()=>window.__cb({credential:'${CREDENTIAL}'});t.appendChild(b)}}}}` }));
    await page.route('**/api/employee-session', async (r) => { calls.push(['employee-session', r.request().headers()]); await r.fulfill({ status: 201, json: { ok: true, employeeSessionToken: SESSION } }); });
    await page.route('**/api/authority-directory', async (r) => { calls.push(['directory']); await r.fulfill({ status: 403, json: { ok: false, error: 'AUTHORITY_DIRECTORY_REQUIRES_OWNER_OR_ADMIN' } }); });
    await page.route('**/api/club-employee-session', async (r) => { calls.push(['club', r.request().headers()]); await r.fulfill({ json: { ok: true, scopes } }); });
    await page.route(/\/admin\//, (r) => r.fulfill({ contentType: 'text/html', body: '<p>club admin</p>' }));
    await page.goto(origin + '/employee.html', { waitUntil: 'domcontentloaded' });
    await page.click('#employees-club-open');
    await page.click('#fake-google');
    const expected = scopes[0] === 'operator:catalog.manage' ? '/admin/items' : scopes[0] === 'operator:broadcast.manage' ? '/admin/announcements' : '/admin/members';
    await page.waitForURL('**' + expected, { timeout: 8000 });
    const mint = calls.find((c) => c[0] === 'employee-session')[1], club = calls.find((c) => c[0] === 'club')[1];
    assert.equal(mint.authorization, 'Bearer ' + CREDENTIAL); assert.equal(mint['x-employee-step-up-intent'], 'employee-access', 'explicit step-up intent on the mint');
    assert.equal(club.authorization, 'Bearer ' + CREDENTIAL); assert.equal(club['x-employee-session'], SESSION, 'the freshly minted employee session is what the club entry presents');
    assert.ok(!calls.some((c) => c[0] === 'directory'), 'club entry does not need Owner/Admin directory access');
    assert.ok(!urls.some((u) => u.includes(CREDENTIAL) || u.includes(SESSION)), 'no credential in any URL');
    console.log('ok - employee page opens club administration at', expected, 'for', scopes[0]); await page.close();
  }
  // a refusal stays on the page and says why
  const page = await open();
  await page.route('**/api/auth-client-config', (r) => r.fulfill({ json: { environment: 'production', provider: 'google', configured: true, clientId: 'test-client' } }));
  await page.route('https://accounts.google.com/gsi/client', (r) => r.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{id:{initialize:(o)=>{window.__cb=o.callback},renderButton:(t)=>{const b=document.createElement('button');b.id='fake-google';b.onclick=()=>window.__cb({credential:'${CREDENTIAL}'});t.appendChild(b)}}}}` }));
  await page.route('**/api/employee-session', (r) => r.fulfill({ status: 201, json: { ok: true, employeeSessionToken: SESSION } }));
  await page.route('**/api/club-employee-session', (r) => r.fulfill({ status: 403, json: { ok: false, error: 'EMPLOYEE_AUTHORITY_REQUIRED' } }));
  await page.goto(origin + '/employee.html', { waitUntil: 'domcontentloaded' }); await page.click('#employees-club-open'); await page.click('#fake-google');
  await page.waitForFunction(() => /EMPLOYEE_AUTHORITY_REQUIRED/.test(document.getElementById('employees-gate-status').textContent), null, { timeout: 8000 });
  assert.ok(new URL(page.url()).pathname.endsWith('/employee.html')); console.log('ok - a refused entry stays on the page and explains why');
} catch (e) { console.error('FAILED:', e.message); failed = true; process.exitCode = 1; }
finally { await browser.close(); server.closeAllConnections(); server.close(); }
if (!failed) console.log('employee entry UI checks passed');
