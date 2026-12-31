import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../../public/member-auth.js', import.meta.url), 'utf8');
const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const flush = () => new Promise(r => setImmediate(r));
class Element {
  children = []; dataset = {}; textContent = ''; value = '';
  set innerHTML(_) { this.children = []; }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.append(child); return child; }
  setAttribute() {}
  addEventListener(type, callback) { this['on' + type] = callback; }
}
function harness(intercept = () => undefined) {
  const nodes = Object.fromEntries(['auth-chip', 'auth-modal', 'auth-modal-body', 'auth-modal-title', 'auth-modal-subtitle'].map(k => [k, new Element()]));
  const events = {}, ended = [], authEvents = [];
  const document = { body: new Element(), readyState: 'complete', visibilityState: 'visible', getElementById: k => nodes[k] || null, querySelectorAll: () => [], createElement: () => new Element(), addEventListener: (k, cb) => { events[k] = cb; } };
  const window = {
    async fetch(path, opts = {}) {
      const bearer = new Headers(opts.headers).get('Authorization');
      const data = opts.body ? JSON.parse(opts.body) : {};
      const overridden = intercept(path, bearer, data);
      if (overridden !== undefined) return overridden;
      if (path === '/api/member-auth-challenge') return json({ challengeId: data.memberId });
      if (path === '/api/member-auth-verify') return json({ sessionToken: 'wfc_' + data.challengeId });
      if (path === '/api/membership-status') return json({ ok: true, memberAccessAvailable: true });
      if (path === '/api/me') return json({}, 401);
      if (path === '/api/club-session-end' || path === '/api/member-session-end') ended.push(bearer);
      return json({ ok: true, bound: true });
    },
    addEventListener: (k, cb) => { events[k] = cb; },
    dispatchEvent: e => authEvents.push(e.detail),
  };
  // No real time or external endpoints: each test controls the response order explicitly.
  let clock = 10000, timer = 0;
  class Clock extends Date { static now() { return clock; } }
  vm.runInNewContext(source, { window, document, location: { origin: 'https://example.invalid', search: '', href: 'https://example.invalid/app' }, Request, Response, Headers, URL, URLSearchParams, AbortController, CustomEvent: class { constructor(_, { detail }) { this.detail = detail; } }, Date: Clock, localStorage: { getItem: () => null, setItem() {} }, crypto: { randomUUID: () => '57a6a531-f5c8-4df1-8f48-74547c452c07' }, setTimeout: () => ++timer, clearTimeout() {} });
  async function start(id) {
    nodes['auth-chip'].onclick();
    const body = nodes['auth-modal-body'];
    body.children.find(n => n.placeholder === 'Member Number').value = id;
    await body.children.find(n => n.textContent === 'Send phone verification code').onclick();
    const button = body.children.find(n => n.textContent === 'Verify and sign in');
    body.children.find(n => n.placeholder === '6-digit code').value = '123456';
    return button.onclick();
  }
  return { window, auth: window.FoodClubAuth, document, ended, authEvents, start, pay: () => nodes['auth-modal-body'].children.find(n => n.textContent === 'Pay now (sandbox)').onclick(), retryVerify: () => nodes['auth-modal-body'].children.find(n => n.textContent === 'Verify and sign in').onclick(), focus: () => { clock += 2000; return events.focus(); } };
}

test('R01: old 401 validation cannot revoke a new member after account switch', async () => {
  const pending = deferred(), entered = deferred(); let aChecks = 0;
  const h = harness((path, bearer) => {
    if (path === '/api/member-orders') return json({ error: 'GATEWAY_UNAUTHORIZED' }, 401);
    if (path === '/api/membership-status' && bearer === 'Bearer wfc_A' && ++aChecks === 2) { entered.resolve(); return pending.promise; }
  });
  await h.start('A');
  const old = h.window.fetch('/api/member-orders'); await entered.promise;
  await h.auth.signOut(); await h.start('B');
  pending.resolve(json({ error: 'MEMBER_SESSION_EXPIRED' }, 401)); await old; await flush();
  assert.equal(h.auth.hasToken, true); assert.equal(h.auth.memberAccessAvailable, true);
  assert.ok(!h.ended.includes('Bearer wfc_B'));
});

test('R02: delayed membership response cannot enable access after logout', async () => {
  const pending = deferred(), entered = deferred();
  const h = harness(path => { if (path === '/api/membership-status') { entered.resolve(); return pending.promise; } });
  const signing = h.start('A'); await entered.promise; await h.auth.signOut();
  pending.resolve(json({ ok: true, memberAccessAvailable: true })); await signing;
  assert.equal(h.auth.hasToken, false); assert.equal(h.auth.memberAccessAvailable, false);
  assert.equal(h.document.body.dataset.memberAccess, 'disabled');
});

test('R02: stale A membership data cannot enable restricted B access or disclose A invoice', async () => {
  const pending = deferred(), entered = deferred();
  const h = harness((path, bearer) => {
    if (path === '/api/membership-status' && bearer === 'Bearer wfc_A') { entered.resolve(); return pending.promise; }
    if (path === '/api/membership-status' && bearer === 'Bearer wfc_B') return json({ ok: true, memberAccessAvailable: false, invoice: { invoiceId: 'B' } });
  });
  const a = h.start('A'); await entered.promise; await h.auth.signOut(); await h.start('B');
  pending.resolve(json({ ok: true, memberAccessAvailable: true, invoice: { invoiceId: 'A' } })); await a;
  assert.equal(h.auth.hasToken, true); assert.equal(h.auth.memberAccessAvailable, false);
  assert.equal(h.authEvents.at(-1).invoice.invoiceId, 'B');
});

test('R03: unclassified gateway 401 on initial club check cannot revoke a live member', async () => {
  const h = harness(path => { if (path === '/api/club-session-check') return json({ error: 'GATEWAY_UNAUTHORIZED' }, 401); });
  await h.start('A'); await flush();
  assert.equal(h.auth.hasToken, true); assert.equal(h.auth.memberAccessAvailable, true);
  assert.notEqual(h.auth.clubSession, 'ok'); assert.ok(!h.ended.includes('Bearer wfc_A'));
});

test('R03: unclassified gateway 401 on reconciliation cannot revoke a live member', async () => {
  let gateway = false;
  const h = harness(path => { if (gateway && path === '/api/club-session-check') return json({ error: 'GATEWAY_UNAUTHORIZED' }, 401); });
  await h.start('A'); gateway = true; await h.focus(); await flush();
  assert.equal(h.auth.hasToken, true); assert.equal(h.auth.memberAccessAvailable, true);
  assert.ok(!h.ended.includes('Bearer wfc_A'));
});

test('authoritative expiry on club check still revokes the current session', async () => {
  const h = harness(path => { if (path === '/api/club-session-check') return json({ error: 'MEMBER_SESSION_EXPIRED' }, 401); });
  await h.start('A'); await flush();
  assert.equal(h.auth.hasToken, false); assert.ok(h.ended.includes('Bearer wfc_A'));
});

test('late verification after logout does not resurrect the session; issued credential is ended', async () => {
  const pending = deferred(), entered = deferred();
  const h = harness(path => { if (path === '/api/member-auth-verify') { entered.resolve(); return pending.promise; } });
  const signing = h.start('A'); await entered.promise; await h.auth.signOut();
  pending.resolve(json({ sessionToken: 'wfc_A' })); await signing; await flush();
  assert.equal(h.auth.hasToken, false); assert.equal(h.auth.memberAccessAvailable, false);
  assert.ok(h.ended.includes('Bearer wfc_A'));
});

test('delayed cookie restoration after logout cannot show signed-in account', async () => {
  const pending = deferred();
  const h = harness(path => { if (path === '/api/me') return pending.promise; });
  await h.auth.signOut(); pending.resolve(json({ user: { id: 1 } })); await flush();
  assert.equal(h.auth.hasToken, false); assert.equal(h.auth.clubSession, 'none');
  assert.equal(h.authEvents.at(-1).clubSignedIn, false);
});

test('an invalid code does not disable a second verification attempt', async () => {
  let attempts = 0;
  const h = harness(path => { if (path === '/api/member-auth-verify' && ++attempts === 1) return json({ error: 'VERIFY_FAILED' }, 401); });
  // Exercise the same retained modal button after the first failed code.
  await h.start('A');
  assert.equal(h.auth.hasToken, false);
  await h.retryVerify();
  assert.equal(attempts, 2);
  assert.equal(h.auth.hasToken, true);
});

test('gateway 401 with authoritative expired membership fallback still ends the current session', async () => {
  let checks = 0;
  const h = harness(path => {
    if (path === '/api/club-session-check') return json({ error: 'GATEWAY_UNAUTHORIZED' }, 401);
    if (path === '/api/membership-status' && ++checks === 2) return json({ error: 'MEMBER_SESSION_EXPIRED' }, 401);
  });
  await h.start('A'); await flush();
  assert.equal(h.auth.hasToken, false); assert.ok(h.ended.includes('Bearer wfc_A'));
});

test('a delayed sandbox payment response cannot refresh a different member session', async () => {
  const pending = deferred(), entered = deferred(); let bChecks = 0;
  const h = harness((path, bearer) => {
    if (path === '/api/membership-status' && bearer === 'Bearer wfc_A') return json({ ok: true, memberAccessAvailable: false, sandboxPaymentAvailable: true, invoice: { invoiceId: 'A' } });
    if (path === '/api/membership-status' && bearer === 'Bearer wfc_B') { bChecks++; return json({ ok: true, memberAccessAvailable: false, invoice: { invoiceId: 'B' } }); }
    if (path === '/api/membership-subscription-pay-sandbox') { entered.resolve(); return pending.promise; }
  });
  await h.start('A'); const paying = h.pay(); await entered.promise;
  await h.auth.signOut(); await h.start('B'); pending.resolve(json({ ok: true })); await paying;
  assert.equal(bChecks, 1); assert.equal(h.authEvents.at(-1).invoice.invoiceId, 'B');
});

test('late verification for A must not replace or revoke B', async () => {
  const pending = deferred(), entered = deferred();
  const h = harness((path, _, data) => { if (path === '/api/member-auth-verify' && data.challengeId === 'A') { entered.resolve(); return pending.promise; } });
  const a = h.start('A'); await entered.promise; await h.auth.signOut(); await h.start('B');
  pending.resolve(json({ sessionToken: 'wfc_A' })); await a; await flush();
  assert.equal(h.auth.hasToken, true); assert.ok(h.ended.includes('Bearer wfc_A')); assert.ok(!h.ended.includes('Bearer wfc_B'));
});

test('member page header does not race the member-auth owner with a second cookie lookup', () => {
  const nav = readFileSync(new URL('../../public/site-nav.js', import.meta.url), 'utf8');
  let calls = 0;
  const document = { getElementById: () => ({}), querySelectorAll: () => [] };
  vm.runInNewContext(nav, { document, location: { pathname: '/app', origin: 'https://example.invalid' }, window: { FoodClubAuth: {} }, fetch: () => { calls++; return Promise.resolve(json({ user: {} })); } });
  assert.equal(calls, 0);
});

test('pickup-code request uses current canonical member bearer and never sends a guest credential', async () => {
  const seen=[];
  const h=harness((path,bearer)=>{
    if(path==='/api/fulfillment-release-code'){seen.push(bearer);return json({ok:!!bearer},bearer?200:403);}
  });
  await h.start('A');
  await h.window.fetch('/api/fulfillment-release-code',{method:'POST'});
  await h.auth.signOut();
  await h.window.fetch('/api/fulfillment-release-code',{method:'POST'});
  await h.start('B');
  await h.window.fetch('/api/fulfillment-release-code',{method:'POST'});
  assert.deepEqual(seen,['Bearer wfc_A',null,'Bearer wfc_B']);
});
