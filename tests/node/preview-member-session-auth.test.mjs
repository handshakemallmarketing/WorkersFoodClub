// Canonical member-session authentication for the designated member endpoints, in preview and (locally) in production mode.
// PREVIEW_API_AUTH_SECRET is configured on purpose: its absence in the local harness is what hid the defect found by hosted request 5.
// Real API handlers on a scratch database, synthetic members only, no message sent, no payment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { startHarness } from './club-harness.mjs';
import { requireApplicationAuth, PREVIEW_MEMBER_SESSION_SCOPES } from '../../lib/application-auth.js';
import { mintPreviewApiToken } from '../../lib/preview-api-auth.js';

const PREVIEW_SECRET = 'p'.repeat(48);
const bearer = (t) => ({ authorization: `Bearer ${t}` });
const SAVED = { ...process.env };
const restore = () => { for (const k of Object.keys(process.env)) if (!(k in SAVED)) delete process.env[k]; Object.assign(process.env, SAVED); };
const body = async (r) => { try { return await r.json(); } catch { return null; } };
const responseStub = () => { const r = { statusCode: null, body: null, headers: {} }; return { r, setHeader(k, v) { r.headers[k] = v; return this; }, status(c) { r.statusCode = c; return this; }, json(b) { r.body = b; return this; } }; };

test('preview: a valid member session reads its own orders and notifications through the real handlers', async () => {
  process.env.PREVIEW_API_AUTH_SECRET = PREVIEW_SECRET; process.env.MAIL_MODE = 'log';
  const h = await startHarness({ selfOrigin: true, appEnv: 'preview' }); try {
    const t = await h.membership(1);
    for (const path of ['/api/member-orders', '/api/member-notifications']) {
      const r = await h.send(path, { headers: bearer(t) }); assert.equal(r.status, 200, `${path}: ${JSON.stringify(await body(r))}`);
    }
  } finally { await h.close(); restore(); }
});

test('preview: expired, revoked, restricted and forged member sessions are refused with the session or membership reason, never as another credential type', async () => {
  process.env.PREVIEW_API_AUTH_SECRET = PREVIEW_SECRET;
  const h = await startHarness({ selfOrigin: true, appEnv: 'preview' }); try {
    const expired = await h.membership(1), revoked = await h.membership(2), restricted = await h.membership(3, { state: 'INACTIVE', standing: 'INITIAL_FEE_DUE' });
    await h.db.query(`UPDATE member_session SET expires_at=now()-interval '1 second' WHERE membership_id='m1'`);
    await h.db.query(`UPDATE member_session SET state='REVOKED', revoked_at=now() WHERE membership_id='m2'`);
    const forged = 'wfc_' + randomBytes(24).toString('base64url');
    const cases = [[expired, 401, 'MEMBER_SESSION_EXPIRED'], [revoked, 401, 'MEMBER_SESSION_EXPIRED'], [forged, 401, 'MEMBER_SESSION_INVALID'], ['wfc_', 401, 'MEMBER_SESSION_INVALID'], [restricted, 403, 'MEMBERSHIP_NOT_ACTIVE']];
    for (const path of ['/api/member-orders', '/api/member-notifications']) for (const [t, status, error] of cases) {
      const r = await h.send(path, { headers: bearer(t) }); assert.equal(r.status, status, `${path} ${error}`); assert.equal((await body(r)).error, error);
    }
    // no credential at all is the preview verifier's answer, unchanged
    const none = await h.send('/api/member-orders'); assert.equal(none.status, 401); assert.equal((await body(none)).error, 'AUTHENTICATION_REQUIRED');
    // a failed session never becomes a preview-token failure: with the preview secret configured, a forged wfc_ value is still judged as a member session
    assert.notEqual((await body(await h.send('/api/member-orders', { headers: bearer(forged) }))).error, 'TOKEN_INVALID');
  } finally { await h.close(); restore(); }
});

test('preview: a member session never satisfies employee, operator or other member scopes', async () => {
  process.env.PREVIEW_API_AUTH_SECRET = PREVIEW_SECRET;
  const h = await startHarness({ selfOrigin: true, appEnv: 'preview' }); try {
    const t = await h.membership(1);
    for (const path of ['/api/catalog-admin', '/api/catalog-offers', '/api/operator-orders', '/api/support-case', '/api/authorize-refund', '/api/promotions', '/api/workforce-tasks', '/api/backoffice', '/api/pay-sandbox', '/api/commit-sandbox', '/api/accept-fulfillment']) for (const method of ['GET', 'POST']) {
      const r = await h.send(path, { method, headers: { ...bearer(t), ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) }, ...(method === 'POST' ? { body: '{}' } : {}) });
      assert.ok([401, 403, 404, 405].includes(r.status), `${method} ${path} refuses a member session (got ${r.status})`);
    }
    // the explicit refusal for scopes outside the designated set is its own code (MEMBER_SESSION_NOT_ACCEPTED), never a session code, so a client cannot mistake it for an ended session
    const res = responseStub(); const p = await requireApplicationAuth({ headers: bearer(t) }, res, 'operator:catalog.manage', undefined, { env: process.env });
    assert.equal(p, null); assert.equal(res.r.statusCode, 401); assert.equal(res.r.body.error, 'MEMBER_SESSION_NOT_ACCEPTED');
    assert.deepEqual([...PREVIEW_MEMBER_SESSION_SCOPES].sort(), ['member:notifications.read', 'member:orders.read']);
    // an employee preview credential does not satisfy the member scopes either
    const now = Math.floor(Date.now() / 1000), emp = mintPreviewApiToken({ secret: PREVIEW_SECRET, subject: 's', actorId: 'preview:operator:001', scopes: ['operator:catalog.manage'], issuedAt: now, expiresAt: now + 300 });
    const r = await h.send('/api/member-orders', { headers: bearer(emp) }); assert.equal(r.status, 403); assert.equal((await body(r)).error, 'AUTHORIZATION_SCOPE_REQUIRED');
  } finally { await h.close(); restore(); }
});

test('environment isolation: outside preview a member session is never accepted by the preview path', async () => {
  const boom = new Proxy(() => { throw new Error('the member-session lookup must not run'); }, { get: () => () => { throw new Error('no lookup'); } });
  for (const env of [{}, { APP_ENV: 'staging' }, { APP_ENV: 'Preview' }]) {
    delete process.env.APP_ENV; if (env.APP_ENV) process.env.APP_ENV = env.APP_ENV;
    const res = responseStub(); const p = await requireApplicationAuth({ headers: bearer('wfc_' + 'a'.repeat(32)) }, res, 'member:orders.read', undefined, { env, sql: boom });
    assert.equal(p, null); assert.equal(res.r.statusCode, 403, JSON.stringify(env)); assert.equal(res.r.body.error, 'PREVIEW_AUTH_PREVIEW_ONLY');
  }
  restore();
});

test('production mode, locally: native member sessions and OIDC are separate paths and the preview credential is never accepted', async () => {
  Object.assign(process.env, { PREVIEW_API_AUTH_SECRET: PREVIEW_SECRET, MAIL_MODE: 'log', PRODUCTION_APPLICATION_ACCESS_ENABLED: 'true', PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA: 'a'.repeat(40), RAILWAY_GIT_COMMIT_SHA: 'a'.repeat(40) });
  const h = await startHarness({ selfOrigin: true, appEnv: 'production' }); try {
    process.env.APP_ENV = 'production';
    const good = await h.membership(1), expired = await h.membership(2), restricted = await h.membership(3, { state: 'INACTIVE', standing: 'INITIAL_FEE_DUE' });
    await h.db.query(`UPDATE member_session SET expires_at=now()-interval '1 second' WHERE membership_id='m2'`);
    for (const path of ['/api/member-orders', '/api/member-notifications']) {
      assert.equal((await h.send(path, { headers: bearer(good) })).status, 200, path);
      assert.equal((await body(await h.send(path, { headers: bearer(expired) }))).error, 'MEMBER_SESSION_EXPIRED');
      assert.equal((await body(await h.send(path, { headers: bearer(restricted) }))).error, 'MEMBERSHIP_NOT_ACTIVE');
      assert.equal((await body(await h.send(path, { headers: bearer('wfc_' + randomBytes(24).toString('base64url')) }))).error, 'MEMBER_SESSION_INVALID');
    }
    const now = Math.floor(Date.now() / 1000), prev = mintPreviewApiToken({ secret: PREVIEW_SECRET, subject: 's', actorId: 'preview:member:001', scopes: ['member:orders.read'], issuedAt: now, expiresAt: now + 300 });
    const r = await h.send('/api/member-orders', { headers: bearer(prev) }); assert.ok([401, 503].includes(r.status) && (await body(r)).ok === false, 'a preview token is not a production credential: refused, fail closed');
    // a member session on an employee scope falls to the OIDC path (not the member validator) and is refused
    const op = await h.send('/api/catalog-admin', { headers: bearer(good) }); assert.ok([401, 403, 404, 405, 503].includes(op.status), `got ${op.status}`);
    // and directly: for an operator scope the member-session validator is never consulted, so the member session cannot become employee authority
    const boom = () => { throw new Error('the member-session lookup must not run for an operator scope'); }; const res = responseStub();
    assert.equal(await requireApplicationAuth({ headers: bearer(good) }, res, 'operator:catalog.manage', undefined, { env: process.env, sql: boom }), null); assert.ok([401, 403, 503].includes(res.r.statusCode));
  } finally { await h.close(); restore(); }
});
