// Real-browser check of the integrated public, member and employee entry points (desktop and mobile), on the real server and a
// migrated scratch database with synthetic data only. No real provider, no message sent, no payment.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { startHarness, ORIGIN } from '../node/club-harness.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
const token = await h.membership(1);
const ok = (m) => console.log('ok - ' + m);
const browser = await chromium.launch();
const context = async (viewport = { width: 1280, height: 800 }) => { const ctx = await browser.newContext({ viewport }); await ctx.request.post(h.base + '/_site-gate', { form: { password: 'rehearsal-pw' }, maxRedirects: 0 }).catch(() => {}); return ctx; };
try {
  let ctx = await context(); let page = await ctx.newPage();
  await page.goto(h.base + '/'); await page.waitForURL(h.base + '/app'); await page.locator('#offer-grid').waitFor({ state: 'attached' }); await page.locator('#wfc-site-header').waitFor();
  await page.getByRole('link', { name: 'How it works' }).click(); await page.waitForURL(h.base + '/about#how');
  await page.getByRole('heading', { level: 1 }).waitFor(); assert.equal(await page.locator('h1').count(), 1);
  assert.match(await page.locator('h1').innerText(), /Stronger food purchasing power/);
  assert.match(await page.locator('.hero p').innerText(), /greater price resilience/);
  assert.doesNotMatch(await page.locator('.hero p').innerText(), /buys on their behalf|food-ordering platform/);
  const links = await page.locator('#wfc-site-header nav a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  assert.deepEqual(links, ['/about#how', '/about#faq', '/prices', '/app', '/join', '/employee', '/signin']); ok('homepage: one h1 and the shared header');
  await page.locator('.hero a.btn', { hasText: 'Apply to join' }).click(); await page.waitForURL('**/join'); await page.locator('#wfc-site-header').waitFor(); await page.locator('#details-form').waitFor(); ok('Join leads to the one enrollment journey, header preserved');
  await page.goto(h.base + '/about'); await page.locator('#authlink').click(); await page.waitForURL('**/signin');
  assert.equal(await page.locator('.choice .card').count(), 3); await page.getByRole('link', { name: 'Employee sign in' }).click(); await page.waitForURL('**/employee'); await page.locator('#wfc-site-header').waitFor(); ok('Member sign in offers member, existing-account and employee entries; employee entry needs no membership');
  await page.goto(h.base + '/app#signin'); await page.locator('#auth-modal').waitFor({ state: 'visible' }); ok('/app#signin opens the member sign-in dialog');
  await page.goto(h.base + '/signup?ref=email'); await page.waitForURL('**/join?ref=email'); await page.goto(h.base + '/index.html'); await page.waitForURL(h.base + '/about'); await page.goto(h.base + '/#faq'); await page.waitForURL(h.base + '/about#faq'); ok('legacy URLs redirect and keep the query');

  // signed-in state follows the one member session, and ends with it
  // The member session opens the club session through the real endpoint (the test server is not served from the configured public origin, so the
  // request is made from Node with that Origin); the browser then carries the resulting cookie, as it would after the member page's own call.
  const bridged = await h.send('/api/club-session', { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  assert.equal(bridged.status, 200, 'club session opened from the member session');
  const sess = h.cookieOf(bridged); assert.ok(sess, 'a club session cookie is issued');
  await ctx.addCookies(sess.split('; ').filter(Boolean).map((kv) => ({ name: kv.slice(0, kv.indexOf('=')), value: kv.slice(kv.indexOf('=') + 1), url: h.base })));
  await page.goto(h.base + '/about'); await page.getByRole('link', { name: 'My account' }).waitFor(); await page.getByRole('link', { name: 'My account' }).click(); await page.waitForURL('**/account'); await page.getByRole('heading', { name: /Welcome/ }).waitFor(); ok('signed in: header shows My account on every area and the account page opens');
  await h.db.query(`UPDATE member_session SET revoked_at=now(), state='REVOKED' WHERE session_id=$1`, [`member-session:${createHash('sha256').update(token).digest('hex')}`]);
  await page.goto(h.base + '/about'); const me = await page.evaluate(async () => (await fetch('/api/me', { cache: 'no-store' })).json()); assert.equal(me.user, null, 'the club session ended with the member session'); const acct = await page.evaluate(async () => { const r = await fetch('/account', { redirect: 'manual' }); return r.type === 'opaqueredirect' ? 'redirect' : await r.text(); }); assert.ok(acct === 'redirect' || !acct.includes('Welcome,'), 'no account page without a session'); await page.locator('#authlink', { hasText: 'Member sign in' }).waitFor(); ok('revoking the member session ends the club session; header returns to Member sign in');
  await ctx.close();

  ctx = await context({ width: 375, height: 700 }); page = await ctx.newPage();
  for (const p of ['/', '/about', '/signin', '/join', '/app', '/prices']) {
    await page.goto(h.base + p); await page.locator('#wfc-site-header, header').first().waitFor();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); assert.ok(over <= 1, `${p} overflows horizontally by ${over}px at 375px`);
    for (const a of await page.locator('#wfc-site-header nav a, header nav a').all()) assert.ok(await a.isVisible(), `${p}: nav link hidden on mobile`);
  }
  ok('mobile 375px: no horizontal overflow and every header link reachable on home, sign-in, join, offers, prices');
  await ctx.close();
} finally { await browser.close(); await h.close(); }
