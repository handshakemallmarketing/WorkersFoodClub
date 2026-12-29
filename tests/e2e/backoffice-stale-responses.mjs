// Real-browser regression for stale responses in /backoffice (PR #185 review finding): a slow answer for a person who has signed out, an identity
// the browser has left, or a request since replaced must never put protected content on the page. Every response here is a REAL server answer
// that the test holds in the browser's network layer and releases at a chosen moment, so the order of events is fixed, not timed.
// Closing line: "backoffice-stale-responses: all N checks passed".
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { chromium } = createRequire(import.meta.url)('playwright');
const HOSTED = Boolean(process.env.BASE_URL);
// Two modes, one set of scenarios. LOCAL: the real server on a migrated scratch database. HOSTED (BASE_URL set): the pinned Railway test service, with the run-labelled synthetic people and the two
// scope-limited credentials that scripts/certify-hosted.mjs seeded and removes afterwards; the credentials arrive in the environment, never on a command line, and are never printed.
let h, BASE, GATE, SUPPORT, CATALOG, P1, P2;
if (HOSTED) {
  BASE = process.env.BASE_URL.replace(/\/$/, ''); GATE = process.env.SITE_PASSWORD || '';
  assert.match(String(process.env.SESSION_JOURNEY_LABEL), /^synthetic-[0-9a-f]{10}$/, 'hosted mode needs the run label');
  P1 = process.env.BACKOFFICE_GRANTEE; P2 = process.env.BACKOFFICE_GRANTOR; SUPPORT = process.env.BACKOFFICE_SUPPORT_TOKEN; CATALOG = process.env.BACKOFFICE_CATALOG_TOKEN;
  for (const [k, v] of Object.entries({ P1, P2 })) assert.ok(String(v).startsWith(process.env.SESSION_JOURNEY_LABEL + '-bo-'), `hosted mode needs the labelled backoffice fixture (${k})`);
  assert.ok(SUPPORT && CATALOG, 'hosted mode needs the two scope-limited credentials');
  h = { base: BASE, close: async () => {} };
} else {
  // loaded only locally: the hosted runner image carries neither the harness nor the server code
  const { mintPreviewApiToken } = await import('../../lib/preview-api-auth.js'); const { OPERATOR_ADMIN_ACTOR_ID } = await import('../../lib/operator-tiers.js'); const { startHarness } = await import('../node/club-harness.mjs');
  const SECRET = 'q'.repeat(40); process.env.PREVIEW_API_AUTH_SECRET = SECRET;
  h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
  process.env.DATABASE_URL = h.db.options.connectionString;
  await h.membership(1); await h.participant(2);
  await h.db.query(`INSERT INTO catalog_category(category_id,name,created_by,updated_by) VALUES('c1','Grains','t','t')`);
  await h.db.query(`INSERT INTO catalog_specification(specification_id,version,name,base_unit,category_id,created_by) VALUES('s1',1,'Rice','bag','c1','t')`);
  await h.db.query(`INSERT INTO catalog_listing(listing_id,sku,specification_id,specification_version,display_name,created_by,updated_by) VALUES('l1','RICE-1','s1',1,'Jasmine rice','t','t')`);
  const tok = (scopes) => mintPreviewApiToken({ secret: SECRET, subject: 's', actorId: OPERATOR_ADMIN_ACTOR_ID, scopes, issuedAt: Math.floor(Date.now() / 1000), expiresAt: Math.floor(Date.now() / 1000) + 600 });
  SUPPORT = tok(['operator:support.manage']); CATALOG = tok(['operator:catalog.manage']);
  BASE = h.base; GATE = 'rehearsal-pw'; P1 = 'p1'; P2 = 'p2';
}
let checks = 0; const ok = (m) => { checks += 1; console.log('ok - ' + m); };
const browser = await chromium.launch();

/** A browser whose credential the test controls, and whose backoffice requests can be held after the server has answered. */
async function open(initial) {
  const cred = { token: initial }; const holds = [];
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await ctx.request.post(BASE + '/_site-gate', { form: { password: GATE }, maxRedirects: 0 }).catch(() => {});
  // every backoffice fetch is counted when it settles (answer delivered or aborted), so "after the stale answer arrived" is observable
  await page.addInitScript(() => {
    window.__bo = { log: [] }; const f = window.fetch.bind(window);
    window.fetch = (...a) => { const p = f(...a); const u = new URL(String(a[0]), location.href).href; if (u.includes('/api/backoffice')) { const e = { url: u, state: 'pending' }; window.__bo.log.push(e); p.then(() => { e.state = 'settled'; }, () => { e.state = 'aborted'; }); } return p; };
  });
  await page.route('**/api/backoffice*', async (route) => {
    const req = route.request(); const headers = { ...req.headers() }; delete headers.authorization; if (cred.token) headers.authorization = 'Bearer ' + cred.token;   // the identity at the moment of the request
    const hold = holds.find((x) => !x.used && x.match(req.url()));
    if (!hold) return route.continue({ headers });
    hold.used = true; hold.url = req.url();
    let resp; try { resp = await route.fetch({ headers }); } catch { hold.arrived(); return; }
    hold.arrived(); await hold.gate;   // the server has answered; the browser has not been told yet
    try { await route.fulfill({ response: resp }); } catch { hold.aborted = true; /* the page aborted this request: nothing to deliver */ }
    hold.done();
  });
  await page.goto(BASE + '/backoffice');
  const hold = (match) => { let release, arrived; const gate = new Promise((r) => { release = r; }); const seen = new Promise((r) => { arrived = r; }); let done; const finished = new Promise((r) => { done = r; }); const rec = { match, gate, arrived, done, used: false, aborted: false }; holds.push(rec); return { release, seen, finished, rec }; };
  // After release, wait until the page's own fetch has settled, then two frames so its continuations have run.
  const deliver = async (g, settledBefore) => { g.release(); await g.finished; await page.waitForFunction((u) => window.__bo.log.some((e) => e.url === u && e.state !== 'pending'), g.rec.url); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); };
  const settled = async () => 0;   // kept for call-site symmetry; delivery is awaited by the held request's own state
  const identity = async (token) => { cred.token = token; await page.evaluate(() => window.dispatchEvent(new CustomEvent('foodclub:auth-state', { detail: {} }))); };
  return { ctx, page, cred, hold, deliver, settled, identity };
}
const view = (page) => page.locator('#bo-view');
// local buttons carry the id plus a label, hosted ids are run-labelled and unique: match exactly only where that is unambiguous
const BTN = (id) => (HOSTED ? { name: id, exact: true } : { name: id });
const esc = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LEAK = HOSTED ? new RegExp(`${esc(P1)}|${esc(P2)}|roles:|Audit timeline|Relationships`) : /p1|p2|RICE|Jasmine|roles:|Audit timeline|Relationships/;
// a failure message never quotes page text from the hosted service (it can hold other people's records); locally it does
const empty = async (page, why) => { assert.equal(await view(page).locator('button, table, h2, h3').count(), 0, why); const t = await view(page).innerText(); assert.ok(!LEAK.test(t), why + (HOSTED ? '' : ' (text: ' + t.slice(0, 80) + ')')); };
// reaching a person goes through the search box in both modes: the hosted people list is longer than one page
const reach = async (page, id) => { await page.fill('#bo-q', id); await page.click('#bo-search-form button'); await page.getByRole('button', BTN(id)).waitFor(); };
const url = (v, extra = '') => (u) => u.includes('/api/backoffice?') && new URL(u).searchParams.get('view') === v && (!extra || u.includes(extra));
const READY = async (page) => { await page.locator('#bo-nav').waitFor({ state: 'visible' }); await page.getByText(/Signed in\. Sections shown/).waitFor(); };

const scenarios = [];
scenarios.push([" 1. real page sign-out (the page's own controls) while a people list is held", async () => {
  {
    const ctx = await browser.newContext(); const page = await ctx.newPage(); const holds = []; let release; const gate = new Promise((r) => { release = r; }); let arrived; const seen = new Promise((r) => { arrived = r; });
    await ctx.request.post(BASE + '/_site-gate', { form: { password: GATE }, maxRedirects: 0 }).catch(() => {});
    await page.addInitScript(() => { window.__bo = { log: [] }; const f = window.fetch.bind(window); window.fetch = (...a) => { const p = f(...a); const u = new URL(String(a[0]), location.href).href; if (u.includes('/api/backoffice?view=people')) { const e = { url: u, state: 'pending' }; window.__bo.log.push(e); p.then(() => { e.state = 'settled'; }, () => { e.state = 'aborted'; }); } return p; }; });
    let once = true;
    await page.route('**/api/backoffice?view=people*', async (route) => { if (!once) return route.continue(); once = false; let r; try { r = await route.fetch(); } catch { arrived(); return; } arrived(); await gate; try { await route.fulfill({ response: r }); } catch { /* aborted */ } });
    await page.goto(BASE + '/backoffice'); await page.click('#auth-chip'); await page.getByRole('button', { name: /Sign in as SuperUser/ }).click(); await READY(page);
    await page.click('button[data-view=people]'); await seen; assert.equal((await view(page).innerText()).includes('Loading'), true);
    await page.click('#auth-chip'); await page.getByRole('button', { name: 'Continue as Guest' }).click();
    await page.locator('#bo-nav').waitFor({ state: 'hidden' }); await page.getByText(/Sign in with your employee credential/).waitFor(); await empty(page, 'sign-out cleared the view at once');
    release(); await page.waitForFunction(() => window.__bo.log.length > 0 && window.__bo.log.every((e) => e.state !== 'pending')); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    assert.equal(await page.locator('#bo-nav').isHidden(), true); await empty(page, 'the people list that arrived after sign-out is not shown'); await page.getByText(/Sign in with your employee credential/).waitFor();
    ok('sign-out through the page: a people list answered after sign-out never appears'); await ctx.close();
  }

}]);
scenarios.push([' 2. person detail and its audit timeline held across sign-out', async () => {
  for (const which of ['person', 'audit']) {
    const b = await open(SUPPORT); const { page } = b; await READY(page); await reach(page, P2);
    const g = b.hold(url(which)); await page.getByRole('button', BTN(P2)).click(); await g.seen;
    const n = await b.settled(); await b.identity(null);
    await page.getByText(/Sign in with your employee credential/).waitFor(); await empty(page, which + ': cleared at sign-out');
    await b.deliver(g, n); await empty(page, which + ': the stale ' + which + ' answer shows nothing'); assert.equal(await page.locator('#bo-nav').isHidden(), true);
    ok('sign-out while the ' + which + ' read is pending: no person content afterwards'); await b.ctx.close();
  }

}]);
scenarios.push([' 3. a held search across sign-out', async () => {
  {
    const b = await open(SUPPORT); const { page } = b; await READY(page);
    const g = b.hold(url('search')); await page.fill('#bo-q', P1); await page.click('#bo-search-form button'); await g.seen;
    const n = await b.settled(); await b.identity(null); await page.getByText(/Sign in with your employee credential/).waitFor();
    await b.deliver(g, n); await empty(page, 'stale search'); assert.equal(await page.locator('#bo-q').inputValue(), '', 'the search box was cleared too');
    ok('sign-out while a search is pending: its results never appear, the box is cleared'); await b.ctx.close();
  }

}]);
scenarios.push([' 4. account switch: people authority -> catalog-only authority, people list held', async () => {
  {
    const b = await open(SUPPORT); const { page } = b; await READY(page);
    const g = b.hold(url('people')); await page.click('button[data-view=people]'); await g.seen;
    const n = await b.settled(); await b.identity(CATALOG);
    await page.locator('button[data-view=things]').waitFor({ state: 'visible' }); assert.equal(await page.locator('button[data-view=people]').isHidden(), true);
    await b.deliver(g, n); await empty(page, 'the previous account\'s people list'); assert.equal(await page.locator('button[data-view=people]').isHidden(), true);
    ok('account switch: the previous account\'s people list is discarded; the new account sees only its own sections'); await b.ctx.close();
  }

}]);
scenarios.push([' 5. capabilities held for the old identity, identity changes to none', async () => {
  {
    const b = await open(null); const { page } = b; await page.getByText(/Sign in with your employee credential/).waitFor();
    b.cred.token = SUPPORT; const g = b.hold(url('capabilities')); const n0 = await b.settled();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('foodclub:auth-state', { detail: {} }))); await g.seen;
    const n = await b.settled(); await b.identity(null);
    await b.deliver(g, n); assert.equal(await page.locator('#bo-nav').isHidden(), true, 'the old identity\'s capabilities do not reveal the navigation'); await page.getByText(/Sign in with your employee credential/).waitFor();
    void n0; ok('capabilities answered for an identity that has since signed out reveal nothing'); await b.ctx.close();
  }

}]);
scenarios.push([' 6. an older search cannot overwrite a newer one', async () => {
  {
    const b = await open(SUPPORT); const { page } = b; await READY(page);
    const g = b.hold(url('search', 'q=' + encodeURIComponent(P1))); await page.fill('#bo-q', P1); await page.click('#bo-search-form button'); await g.seen;
    await page.fill('#bo-q', P2); await page.click('#bo-search-form button'); await page.getByRole('button', BTN(P2)).waitFor();
    const n = await b.settled(); await b.deliver(g, n);
    assert.equal(await view(page).getByRole('button', BTN(P2)).count(), 1); assert.equal(await view(page).getByRole('button', BTN(P1)).count(), 0, 'the older search\'s rows did not replace the newer ones');
    ok('an older search answered late does not overwrite the newer results'); await b.ctx.close();
  }

}]);
scenarios.push([' 7. an older selection cannot overwrite a newer selection or navigation', async () => {
  {
    const b = await open(SUPPORT); const { page } = b; await READY(page); await reach(page, P1);
    const g = b.hold(url('person', 'id=' + encodeURIComponent(P1))); await page.getByRole('button', BTN(P1)).click(); await g.seen;
    await page.click('button[data-view=people]'); await reach(page, P2); await page.getByRole('button', BTN(P2)).click(); await page.getByRole('heading', { name: P2 }).waitFor();
    const n = await b.settled(); await b.deliver(g, n);
    assert.equal(await page.getByRole('heading', { name: P2 }).count(), 1); assert.equal(await page.getByRole('heading', { name: P1 }).count(), 0, 'the older selection did not replace the newer one');
    ok('an older selection answered late does not overwrite the newer selection'); await b.ctx.close();
  }

}]);
scenarios.push([" 8. a short query's message is not overwritten by an older search", async () => {
  {
    const b = await open(SUPPORT); const { page } = b; await READY(page);
    const g = b.hold(url('search')); await page.fill('#bo-q', P1); await page.click('#bo-search-form button'); await g.seen;
    await page.fill('#bo-q', 'x'); await page.click('#bo-search-form button'); await page.getByText('Enter at least two characters').waitFor();
    const n = await b.settled(); await b.deliver(g, n);
    await page.getByText('Enter at least two characters').waitFor(); assert.equal(await view(page).getByRole('button').count(), 0);
    ok('the short-query message is not replaced by an older search\'s results'); await b.ctx.close();
  }
}]);
const failures = [];
try {
  for (const [name, fn] of scenarios) { const before = checks; try { await fn(); } catch (e) { checks = before; failures.push(name); console.log('not ok - ' + name + ': ' + String(e.message).split('\n')[0].slice(0, 200)); } }
  if (failures.length) { console.error(`FAILED: ${failures.length} of ${scenarios.length} scenarios failed`); process.exitCode = 1; }
  else { assert.equal(checks, 9, `expected 9 checks, ${checks} completed`); console.log(`\nbackoffice-stale-responses${HOSTED ? ' (hosted)' : ''}: all ${checks} checks passed`); }
} finally { await browser.close(); await h.close(); }
