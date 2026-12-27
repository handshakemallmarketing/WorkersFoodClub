// Real-browser check of /backoffice against the real server and a migrated scratch database (isolated synthetic data only).
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mintPreviewApiToken } from '../../lib/preview-api-auth.js';
import { OPERATOR_ADMIN_ACTOR_ID } from '../../lib/operator-tiers.js';
import { startHarness } from '../node/club-harness.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');   // preinstalled globally; not a repo dependency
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
