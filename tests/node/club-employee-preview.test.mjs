// Non-production (isolated test site) employee entry: the existing HMAC-signed preview API token, exactly as the main API accepts it.
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import { mintPreviewApiToken } from '../../lib/preview-api-auth.js';
import { startHarness } from './club-harness.mjs';

const SECRET = 'p'.repeat(40);
let h;
before(async () => { process.env.PREVIEW_API_AUTH_SECRET = SECRET; h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' }); });
after(async () => { await h?.close(); delete process.env.PREVIEW_API_AUTH_SECRET; });

const token = (scopes, { sub = 'synthetic', iat = Math.floor(Date.now() / 1000), exp = iat + 600 } = {}) => mintPreviewApiToken({ secret: SECRET, subject: sub, actorId: 'synthetic-' + sub, scopes, issuedAt: iat, expiresAt: exp });
const enter = (t) => h.send('/api/club-employee-session', { method: 'POST', headers: { authorization: 'Bearer ' + t } });
const st = async (p, c) => (await h.send(p, { cookie: c })).status;

test('a preview token with only the catalog scope administers the catalog and nothing else, with no membership', async () => {
  const r = await enter(token(['operator:catalog.manage'])); assert.equal(r.status, 200);
  const c = h.cookieOf(r);
  assert.equal(await st('/admin/items', c), 200); assert.equal(await st('/admin/announcements', c), 404); assert.equal(await st('/admin/members', c), 404);
  assert.equal((await h.db.query('SELECT count(*)::int n FROM application_membership')).rows[0].n, 0);
});

test('missing, forged, expired, unrelated-scope tokens and member-only tokens are denied; the cookie alone is not the credential', async () => {
  assert.equal((await h.send('/api/club-employee-session', { method: 'POST' })).status, 401);
  assert.equal((await enter(token(['operator:catalog.manage']).slice(0, -3) + 'abc')).status, 401);
  const now = Math.floor(Date.now() / 1000);
  assert.equal((await enter(token(['operator:catalog.manage'], { iat: now - 4000, exp: now - 3000 }))).status, 401);
  assert.equal((await enter(token(['member:profile.read']))).status, 403);
  assert.equal(await st('/admin/items', 'emp_session=' + 'a'.repeat(43)), 404);
  const c = h.cookieOf(await enter(token(['operator:support.manage']))); await h.db.query('DELETE FROM club.employee_access');
  assert.equal(await st('/admin/members', c), 404, 'server-side binding gone: access gone');
});

test('preview employee authentication cannot be switched on in a production environment', async () => {
  const { createEmployeeAccess } = await import('../../worker-app/employee-access.mjs');
  assert.throws(() => createEmployeeAccess({ pool: h.db, env: { APP_ENV: 'production' }, mode: 'preview' }), /not available in production/);
});
