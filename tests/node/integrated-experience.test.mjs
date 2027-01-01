// One coherent site: a single public homepage, one Join action, one Member sign-in entry, a separate employee entry, shared navigation,
// safe compatibility redirects, and no link to a hosting-provider hostname. Runs the real server with the club site mounted.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test, { before, after } from 'node:test';
import { compileRedirects, resolveRedirect, safeDestination } from '../../lib/route-compat.js';
import { startHarness } from './club-harness.mjs';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
let h;
before(async () => { h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' }); });
after(async () => { await h?.close(); });
const text = async (path, o) => { const r = await h.send(path, o); return { r, t: await r.text() }; };
const hrefs = (html) => [...html.matchAll(/href="([^"#?][^"]*)"/g)].map((m) => m[1]).filter((x) => x.startsWith('/'));

test('root opens the canonical workspace; the secondary information page retains one h1 and the safe enrollment entry', async () => {
  const root = await text('/'); assert.equal(root.r.status, 307); assert.equal(root.r.headers.get('location'), '/app');
  const { r, t } = await text('/about');
  assert.equal(r.status, 200);
  assert.equal((t.match(/<h1/g) || []).length, 1);
  assert.match(t, /href="\/join"/); assert.match(t, /href="\/signin"/); assert.match(t, /href="\/employee"/);
  assert.doesNotMatch(t, /<form|\/api\/signup|turnstile|type="password"/i, 'no competing enrollment form on the homepage');
  assert.match(t, /id="wfc-site-header"/); assert.match(t, /href="\/privacy"/);
  assert.doesNotMatch(t, /Food Club Ghana|Preview environment|Sandbox payments/, 'the application dashboard is not the homepage');
});

test('the offers and orders application lives at /app, still intact', async () => {
  const { r, t } = await text('/app');
  assert.equal(r.status, 200);
  for (const id of ['offer-grid', 'auth-chip', 'join-primary']) assert.match(t, new RegExp(`id="${id}"`));
  assert.match(t, /site-nav\.js/); assert.match(t, /member-bridge\.js/); assert.match(t, /Stronger household food purchasing power/);
});

test('every link on the public pages goes to a route that exists, and none to a Vercel or Railway hostname', async () => {
  const pages = ['/about', '/signin', '/login', '/prices', '/privacy', '/join', '/app'];
  const seen = new Set();
  for (const p of pages) {
    const { r, t } = await text(p); assert.ok([200, 302].includes(r.status), `${p} -> ${r.status}`);
    assert.doesNotMatch(t, /vercel\.app|up\.railway\.app|railway\.internal/i, `${p} links to a hosting hostname`);
    for (const x of hrefs(t)) seen.add(x.split('#')[0].split('?')[0]);
  }
  for (const x of seen) { if (/\.(css|js|ics)$/.test(x)) continue; const r = await h.send(x); assert.ok(r.status < 400 || r.status === 401, `${x} -> ${r.status}`); }
});

test('the sign-in page offers the three entries and nothing else', async () => {
  const { t } = await text('/signin');
  const actions = [...t.matchAll(/<a class="btn[^"]*" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(actions, ['/app#signin', '/login', '/employee']);
});

test('club pages carry the same header and link Join to /join, never to a second signup form', async () => {
  for (const p of ['/login', '/prices', '/privacy']) {
    const { t } = await text(p); assert.match(t, /href="\/signin"/, p); assert.match(t, /href="\/join"/, p); assert.doesNotMatch(t, /href="\/#join"|id="join"/, p); assert.match(t, /href="\/about#how"/, p);
  }
  const old = await h.send('/api/signup', { method: 'POST', body: '{}' });
  assert.equal(old.status, 410); assert.equal((await old.json()).redirect, '/join');
});

test('replaced routes redirect with safe query parameters; mail, calendar, callback and API paths never redirect', async () => {
  let r = await h.send('/signup?ref=email');
  assert.equal(r.status, 308); assert.equal(r.headers.get('location'), '/join?ref=email');
  r = await h.send('/index.html'); assert.equal(r.status, 308); assert.equal(r.headers.get('location'), '/about');
  r = await h.send('/app.html'); assert.equal(r.status, 308); assert.equal(r.headers.get('location'), '/app');
  r = await h.send('/signup', { method: 'POST', body: '{}' }); assert.notEqual(r.status, 308, 'only GET and HEAD are redirected');
  for (const p of ['/unsubscribe?k=abc', '/events.ics', '/events/1.ics', '/verify?token=t', '/confirm-email?token=t', '/reset?token=t', '/api/signup']) {
    const x = await h.send(p, { method: p === '/api/signup' ? 'POST' : 'GET', body: p === '/api/signup' ? '{}' : undefined });
    assert.ok(x.status < 300 || x.status >= 400 || x.status === 302, `${p} must not be a compatibility redirect (got ${x.status})`);
    assert.notEqual(x.status, 308, p);
  }
  const loop = JSON.parse(readFileSync(at('../../config/routes.json'), 'utf8')).redirects;
  const table = compileRedirects(loop);
  for (const [, v] of table) assert.ok(!table.has(v.destination.split('?')[0]), 'a destination is never itself redirected (no loops)');
});

test('the redirect table cannot become an open redirect', () => {
  for (const bad of ['//evil.example', 'https://evil.example', '/\\evil.example', '\\\\evil.example', 'javascript:alert(1)', '/a b', '/x\r\nSet-Cookie: a=b', '']) assert.equal(safeDestination(bad), false, JSON.stringify(bad));
  assert.equal(safeDestination('/join'), true);
  const t = compileRedirects([{ source: '/a', destination: '//evil.example' }, { source: '/api/x', destination: '/join' }, { source: '/unsubscribe', destination: '/join' }, { source: '/events.ics', destination: '/join' }, { source: '/ok', destination: '/join' }]);
  assert.deepEqual([...t.keys()], ['/ok'], 'unsafe destinations and protected sources are dropped');
  assert.equal(resolveRedirect(t, 'GET', '/ok', '?next=//evil.example&a=1').location, '/join?next=%2F%2Fevil.example&a=1', 'a query value never becomes the destination');
  assert.equal(resolveRedirect(t, 'POST', '/ok', ''), null);
});

test('no public file or Worker page points people at a hosting-provider hostname', () => {
  for (const f of readdirSync(at('../../public')).filter((x) => /\.(html|js|css)$/.test(x))) assert.doesNotMatch(readFileSync(at(`../../public/${f}`), 'utf8'), /https?:\/\/[a-z0-9.-]*(vercel\.app|railway\.app)/i, f);
  assert.doesNotMatch(readFileSync(at('../../worker-app/worker.mjs'), 'utf8'), /https?:\/\/[a-z0-9.-]*(vercel\.app|railway\.app)/i);
});

test('every application page has the shared header or loads it', () => {
  const pages = ['index', 'signin', 'app', 'join', 'activate', 'household', 'employee', 'backoffice'];
  for (const p of pages) { const t = readFileSync(at(`../../public/${p}.html`), 'utf8'); assert.ok(/site-nav\.js/.test(t) || /id="wfc-site-header"/.test(t), `${p}.html lacks the shared header`); }
});

test('one owner opens the club session: member-auth.js bridges once, member-bridge.js only displays the outcome', () => {
  const bridge = readFileSync(at('../../public/member-bridge.js'), 'utf8'), auth = readFileSync(at('../../public/member-auth.js'), 'utf8');
  assert.doesNotMatch(bridge, /fetch\(/, 'the display script must not call the server (no duplicate bridge request)');
  assert.match(bridge, /foodclub:auth-state/); assert.match(bridge, /clubSession/); assert.match(bridge, /staff check/, 'a review-required answer is shown honestly, never merged');
  assert.equal((auth.match(/\/api\/club-session['"`]/g) || []).length >= 1, true);
  assert.equal((auth.match(/upstream\('\/api\/club-session',/g) || []).length, 1, 'exactly one call site for the bridge request');
  assert.match(auth, /protectedPaths[^;]*\/api\/club-session/);
  assert.match(auth, /\/api\/club-session-end/); assert.match(auth, /\/api\/member-session-end/, 'sign-out ends both representations');
  assert.doesNotMatch(auth, /localStorage\.setItem\([^)]*(token|session)/i, 'no bearer token in storage');
  assert.match(readFileSync(at('../../public/app.html'), 'utf8'), /member-bridge\.js/);
});
