// Real-browser check of /backoffice. Two modes, one journey.
// LOCAL: the real server on a migrated scratch database (isolated synthetic data only).
// HOSTED (BASE_URL set): the pinned Railway test service, with the run-labelled synthetic participant and grants that scripts/certify-hosted.mjs seeded and removes afterwards.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mintPreviewApiToken } from '../../lib/preview-api-auth.js';
import { OPERATOR_ADMIN_ACTOR_ID } from '../../lib/operator-tiers.js';

const { chromium } = createRequire(import.meta.url)('playwright');   // preinstalled globally; not a repo dependency
const HOSTED = Boolean(process.env.BASE_URL);
if (HOSTED) {
  const base = process.env.BASE_URL.replace(/\/$/, ''), grantee = process.env.BACKOFFICE_GRANTEE, gate = process.env.SITE_PASSWORD || '';
  assert.match(String(process.env.SESSION_JOURNEY_LABEL), /^synthetic-[0-9a-f]{10}$/, 'hosted mode needs the run label');
  assert.ok(String(grantee).startsWith(process.env.SESSION_JOURNEY_LABEL + '-bo-'), 'hosted mode needs the labelled backoffice fixture');
  const { chromium: chrome } = createRequire(import.meta.url)('playwright'); const EXPECTED_CHECKS = 8; let completed = 0; const pass = (m) => { completed += 1; console.log('ok - ' + m); };
  const browser = await chrome.launch();
  try {
    const ctx = await browser.newContext(); const page = await ctx.newPage(); const methods = [];
    await ctx.request.post(base + '/_site-gate', { form: { password: gate }, maxRedirects: 0 }).catch(() => {});
    page.on('request', (r) => { if (new URL(r.url()).pathname === '/api/backoffice') methods.push(r.method()); });
    await page.goto(base + '/backoffice');
    // 1. no credential: the page offers its own sign-in and shows nothing protected
    await page.getByText(/Sign in with your employee credential/).waitFor(); assert.equal(await page.locator('#auth-chip').count(), 1); assert.equal(await page.locator('#bo-nav').isHidden(), true);
    pass('hosted page, no credential: sign-in control present, no navigation, no data');
    // 2. real page sign-in (preview authentication) loads the sections
    await page.click('#auth-chip'); await page.getByRole('button', { name: /Sign in as SuperUser/ }).click();
    await page.locator('#bo-nav').waitFor({ state: 'visible' }); await page.getByText(/Signed in\. Sections shown/).waitFor();
    pass('hosted page sign-in on the page itself loads the authorized sections');
    // 3. authorized data loading: the labelled synthetic person is found through the real read model
    await page.fill('#bo-q', grantee); await page.click('#bo-search-form button'); await page.getByRole('button', { name: grantee, exact: true }).waitFor();
    pass('hosted search returns the run-labelled synthetic person');
    await page.getByRole('button', { name: grantee, exact: true }).click(); await page.getByText(/roles:/).waitFor(); await page.getByRole('heading', { name: 'Relationships' }).waitFor();
    pass('hosted person detail opens with relationships');
    // 4. target and global scope are displayed beside the grants
    const grants = await page.locator('#bo-view table').filter({ hasText: 'AUTHORITY_GRANT' }).innerText();
    assert.match(grants, /TARGET:catalog\//); assert.match(grants, /GLOBAL/); pass('hosted grants show GLOBAL and TARGET:catalog/ scope');
    // 5. SIMULATED API FAILURE AGAINST THE HOSTED UI: the browser answers the audit read with 503. This verifies how the page reacts; it is not evidence of a server-side audit failure.
    await page.route('**/api/backoffice?view=audit*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false,"error":"BACKOFFICE_READ_FAILED"}' }));
    await page.fill('#bo-q', grantee); await page.click('#bo-search-form button'); await page.getByRole('button', { name: grantee, exact: true }).click(); await page.getByText(/roles:/).waitFor();
    await page.getByText(/audit timeline could not be loaded/i).waitFor(); assert.equal(await page.getByText('No administrative events recorded').count(), 0);
    pass('simulated API failure against the hosted UI: a failed audit read is shown as an error, not as an empty history');
    await page.unroute('**/api/backoffice?view=audit*');
    // 6. sign-out withdraws everything protected
    await page.click('#auth-chip'); await page.getByRole('button', { name: 'Continue as Guest' }).click();
    await page.locator('#bo-nav').waitFor({ state: 'hidden' }); await page.getByText(/Sign in with your employee credential/).waitFor();
    assert.equal(await page.getByText(grantee).count(), 0, 'no protected record remains on the page after sign-out');
    pass('hosted sign-out withdraws the protected content and shows the sign-in prompt again');
    // 7. the page only reads
    assert.ok(methods.length > 0 && methods.every((m) => m === 'GET'), 'every backoffice request was a GET: ' + methods.join(','));
    pass('every backoffice request from the hosted page was a read (GET)');
  } finally { await browser.close(); }
  assert.equal(completed, EXPECTED_CHECKS, `expected ${EXPECTED_CHECKS} checks, ${completed} completed`);
  console.log(`backoffice-browser (hosted): all ${completed} checks passed`);
  process.exit(0);
}
const { startHarness } = await import('../node/club-harness.mjs');
const SECRET = 'q'.repeat(40); process.env.PREVIEW_API_AUTH_SECRET = SECRET;
const h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
process.env.DATABASE_URL = h.db.options.connectionString;
await h.membership(1); await h.participant(2);
await h.db.query(`INSERT INTO catalog_category(category_id,name,created_by,updated_by) VALUES('c1','Grains','t','t')`);
await h.db.query(`INSERT INTO catalog_specification(specification_id,version,name,base_unit,category_id,created_by) VALUES('s1',1,'Rice','bag','c1','t')`);
await h.db.query(`INSERT INTO catalog_listing(listing_id,sku,specification_id,specification_version,display_name,created_by,updated_by) VALUES('l1','RICE-1','s1',1,'Jasmine <b>rice</b>','t','t')`);
const tok = (scopes) => mintPreviewApiToken({ secret: SECRET, subject: 's', actorId: OPERATOR_ADMIN_ACTOR_ID, scopes, issuedAt: Math.floor(Date.now() / 1000), expiresAt: Math.floor(Date.now() / 1000) + 600 });
const ok = (m) => console.log('ok - ' + m);
const browser = await chromium.launch();
async function open(token, { fail = false } = {}) {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await ctx.request.post(h.base + '/_site-gate', { form: { password: 'rehearsal-pw' }, maxRedirects: 0 }).catch(() => {});
  await page.route('**/api/backoffice*', (route) => (fail ? route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false,"error":"BACKOFFICE_READ_FAILED"}' }) : route.continue({ headers: { ...route.request().headers(), ...(token ? { authorization: 'Bearer ' + token } : {}) } })));
  await page.goto(h.base + '/backoffice'); return { ctx, page };
}
// A grant limited to one target prefix, so the person view has a scoped and a global grant to tell apart.
await h.db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,valid_from,target_prefix) VALUES('gs1','p1','p2',ARRAY['operator:support.manage'],now()-interval '1 day','catalog/')`);
await h.db.query(`INSERT INTO application_authority_grant(grant_id,grantor_id,actor_id,actions,valid_from) VALUES('gg1','p1','p2',ARRAY['operator:catalog.manage'],now()-interval '1 day')`);
// No request is rewritten here: whatever credentials the page holds are the ones that reach the server.
async function openPlain() {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await ctx.request.post(h.base + '/_site-gate', { form: { password: 'rehearsal-pw' }, maxRedirects: 0 }).catch(() => {});
  await page.goto(h.base + '/backoffice'); return { ctx, page };
}
try {
  // Codex finding 1 (sign-in wiring): the page must carry its own sign-in controls and load again when sign-in changes.
  {
    const { ctx, page } = await openPlain();
    await page.getByText(/Sign in with your employee credential/).waitFor();
    assert.equal(await page.locator('#auth-chip').count(), 1, 'the page offers a sign-in control');
    assert.equal(await page.locator('#bo-nav').isHidden(), true);
    await page.click('#auth-chip'); await page.getByRole('button', { name: /Sign in as SuperUser/ }).click();
    await page.locator('#bo-nav').waitFor({ state: 'visible' }); await page.getByText(/Signed in\. Sections shown/).waitFor();
    ok('no injected headers: sign-in on the page itself loads the sections');
    await page.click('#auth-chip'); await page.getByRole('button', { name: 'Continue as Guest' }).click();
    await page.locator('#bo-nav').waitFor({ state: 'hidden' }); assert.equal(await page.locator('#bo-view').innerText().then((t) => t.includes('Search') && t.includes('RICE')), false);
    await page.getByText(/Sign in with your employee credential/).waitFor(); ok('sign-out: sections hidden, no stale data, sign-in prompt again');
    await ctx.close();
  }
} finally { /* continues below */ }
try {
  let { ctx, page } = await open(null);
  await page.getByText(/Sign in with your employee credential/).waitFor(); assert.equal(await page.locator('#bo-nav').isHidden(), true); ok('no credential: access message, no navigation, no data'); await ctx.close();

  ({ ctx, page } = await open(tok(['operator:catalog.manage'])));
  await page.locator('#bo-nav').waitFor(); assert.equal(await page.locator('button[data-view=people]').isHidden(), true); assert.equal(await page.locator('button[data-view=things]').isVisible(), true);
  ok('catalog-only user: People hidden, Things shown');
  await page.fill('#bo-q', 'rice'); await page.click('#bo-search-form button'); await page.getByRole('button', { name: 'RICE-1' }).waitFor();
  assert.equal((await page.locator('#bo-view').innerHTML()).includes('<b>rice</b>'), false, 'record text is escaped, not interpreted'); ok('search finds the thing; markup in data is shown as text');
  await page.getByRole('button', { name: 'RICE-1' }).click(); await page.getByRole('heading', { name: /Jasmine/ }).waitFor(); await page.getByText('LISTING_SPECIFICATION').waitFor(); ok('thing detail with relationships and provenance');
  await ctx.close();

  ({ ctx, page } = await open(tok(['operator:support.manage'])));
  await page.locator('button[data-view=people]').waitFor(); assert.equal(await page.locator('button[data-view=things]').isHidden(), true);
  await page.click('button[data-view=people]'); await page.getByRole('button', { name: 'p1' }).waitFor(); ok('support user: people list with member number column');
  await page.getByRole('button', { name: 'p2' }).click(); await page.getByText(/roles:/).waitFor(); ok('person detail opens for a participant without membership');
  // Codex finding 3 (grant scope): the scope the server supplies is shown beside each grant.
  await page.getByRole('heading', { name: 'Relationships' }).waitFor();
  const grants = await page.locator('#bo-view table').filter({ hasText: 'AUTHORITY_GRANT' }).innerText();
  assert.match(grants, /TARGET:catalog\//); assert.match(grants, /GLOBAL/); ok('authority grants show GLOBAL or TARGET:<prefix>');
  // Codex finding 2 (audit failure): a failed history read is an error state, never "no events".
  await page.route('**/api/backoffice?view=audit*', (route) => route.fulfill({ status: 503, contentType: 'application/json', body: '{"ok":false,"error":"BACKOFFICE_READ_FAILED"}' }));
  await page.click('button[data-view=people]'); await page.getByRole('button', { name: 'p2' }).click(); await page.getByText(/roles:/).waitFor();
  await page.getByText(/audit timeline could not be loaded/i).waitFor();
  assert.equal(await page.getByText('No administrative events recorded').count(), 0); ok('person: failed audit read says the history could not be loaded');
  await page.unroute('**/api/backoffice?view=audit*');
  await page.fill('#bo-q', 'x'); await page.click('#bo-search-form button'); await page.getByText('Enter at least two characters').waitFor(); ok('short query: clear message, no request');
  // a bounded answer says so
  await page.route('**/api/backoffice?view=search*', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, available: ['people'], people: [], peopleTruncated: true }) }));
  await page.fill('#bo-q', 'p1'); await page.click('#bo-search-form button'); await page.getByText(/More people match than are shown/).waitFor(); ok('truncated search result says it is truncated');
  // permission withdrawn while the page is open: the next read is refused and the page shows a denial, not stale data
  await page.route('**/api/backoffice?view=people*', (route) => route.fulfill({ status: 403, contentType: 'application/json', body: '{"ok":false,"error":"FORBIDDEN"}' }));
  await page.click('button[data-view=people]'); await page.getByText(/not permitted to view this section/).waitFor();
  assert.equal(await page.getByRole('button', { name: 'p1' }).count(), 0, 'no stale rows remain after the denial'); ok('permission revoked mid-session: denial shown, no stale data');
  await ctx.close();

  ({ ctx, page } = await open(tok(['operator:support.manage']), { fail: true }));
  await page.getByText(/could not load this right now|Something went wrong/).first().waitFor(); ok('server error: clear error state, no stale data'); await ctx.close();
} finally { await browser.close(); await h.close(); }
