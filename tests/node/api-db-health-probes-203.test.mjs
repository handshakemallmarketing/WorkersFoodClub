import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createApp } from '../../server/app.mjs';
import dbHealthHandler from '../../api/db-health.js';

// WFC-MA-001 / #203-R2 real-handler regression evidence.
//
// These tests invoke the REAL api/db-health.js handler through the REAL
// capability registry (config/api-capabilities.json) and dispatcher
// (server/app.mjs + config/routes.json rewrites), in an isolated synthetic
// environment: DATABASE_URL is removed so no database is ever contacted,
// and every deployment value below is fabricated. They characterize current
// direct-vs-alias probe behavior; they do not ratify it as policy.
// Unresolved actor/owner/consumer/effect policy is recorded in
// docs/remediation/WFC-CONS-005C-DB-HEALTH-PROBE-EVIDENCE.md.

const apiDir = new URL('../../api', import.meta.url).pathname;
const publicDir = new URL('../../public', import.meta.url).pathname;
const routes = JSON.parse(
  readFileSync(new URL('../../config/routes.json', import.meta.url), 'utf8'),
);

const SYNTHETIC_SHA = 'a'.repeat(40);
const SITE_PASSWORD = 'synthetic-site-password-203';

// The handler reads process.env directly, so each scenario sets and then
// restores the exact keys it touches.
const ENV_KEYS = [
  'APP_ENV',
  'DATABASE_URL',
  'RAILWAY_GIT_COMMIT_SHA',
  'RAILWAY_GIT_BRANCH',
  'RAILWAY_PUBLIC_DOMAIN',
  'RAILWAY_DEPLOYMENT_ID',
  'RAILWAY_PROJECT_ID',
  'RAILWAY_ENVIRONMENT_ID',
  'RAILWAY_SERVICE_ID',
  'PRODUCTION_APPLICATION_ACCESS_ENABLED',
  'PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA',
];

function syntheticProcessEnv(appEnv) {
  return {
    APP_ENV: appEnv,
    DATABASE_URL: undefined,
    RAILWAY_GIT_COMMIT_SHA: SYNTHETIC_SHA,
    RAILWAY_GIT_BRANCH: 'synthetic-branch',
    RAILWAY_PUBLIC_DOMAIN: 'synthetic.invalid',
    RAILWAY_DEPLOYMENT_ID: 'synthetic-deployment',
    RAILWAY_PROJECT_ID: undefined,
    RAILWAY_ENVIRONMENT_ID: undefined,
    RAILWAY_SERVICE_ID: undefined,
    PRODUCTION_APPLICATION_ACCESS_ENABLED: undefined,
    PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA: undefined,
  };
}

async function withScenario(appEnv, run, { sitePassword = SITE_PASSWORD } = {}) {
  const saved = Object.fromEntries(ENV_KEYS.map(key => [key, process.env[key]]));
  for (const [key, value] of Object.entries(syntheticProcessEnv(appEnv))) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  const env = { APP_ENV: appEnv };
  if (sitePassword !== null) env.SITE_PASSWORD = sitePassword;
  const server = createApp({ env, apiDir, publicDir, rewrites: routes.rewrites });
  await new Promise(resolve => server.listen(0, resolve));
  const port = server.address().port;
  const request = (rawPath, { method = 'GET', headers = {} } = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port, path: rawPath, method, headers },
        res => {
          const chunks = [];
          res.on('data', chunk => chunks.push(chunk));
          res.on('end', () => {
            const body = Buffer.concat(chunks).toString('utf8');
            let json = null;
            try { json = JSON.parse(body); } catch { /* html gate page */ }
            resolve({ status: res.statusCode, headers: res.headers, body, json });
          });
        },
      );
      req.on('error', reject);
      req.end();
    });
  try {
    await run(request);
  } finally {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

const keysOf = value => Object.keys(value).sort();

const BUILD_INFO_KEYS = [
  'branch', 'commitSha', 'deploymentId', 'deploymentUrl', 'environment', 'ok',
];
const READINESS_KEYS = [
  'applicationAccessEnabled', 'authenticationMode', 'environment',
  'googleAuthentication', 'liveFundsAuthorized', 'memberAuthRuntimeReady',
  'memberAuthStoreConfigured', 'ok', 'primaryMemberAuthentication',
  'productionApplicationAccessEnabled',
];
const UNAVAILABLE_KEYS = ['error', 'ok', 'status'];

function previewCookie() {
  const token = createHmac('sha256', SITE_PASSWORD)
    .update('wfc_site_gate')
    .digest('hex');
  return { cookie: `wfc_site_gate=${token}` };
}

test('production: registered aliases and direct probes reach the same real handler', async () => {
  await withScenario('production', async request => {
    // build-info: alias and direct are byte-equivalent in shape and values.
    const aliasBuild = await request('/api/build-info');
    assert.equal(aliasBuild.status, 200);
    assert.equal(aliasBuild.headers['cache-control'], 'no-store');
    assert.deepEqual(keysOf(aliasBuild.json), BUILD_INFO_KEYS);
    assert.equal(aliasBuild.json.environment, 'production');
    assert.equal(aliasBuild.json.commitSha, SYNTHETIC_SHA);
    assert.equal(aliasBuild.json.branch, 'synthetic-branch');

    const directBuild = await request('/api/db-health?probe=build-info');
    assert.equal(directBuild.status, 200);
    assert.deepEqual(directBuild.json, aliasBuild.json);

    // Alias collision: a caller-supplied probe cannot substitute another
    // probe identity through a registered alias, including a preview-only
    // or retired probe.
    for (const collision of [
      '/api/build-info?probe=identity-subject',
      '/api/build-info?probe=isolation-evidence',
      '/api/build-info?probe=unknown-synthetic',
    ]) {
      const res = await request(collision);
      assert.equal(res.status, 200, collision);
      assert.deepEqual(res.json, aliasBuild.json, collision);
    }

    // Readiness aliases: both registered aliases and both direct probe
    // values return the same provider-neutral readiness shape, with no
    // database configured and production access not enabled.
    const readinessBodies = [];
    for (const path of [
      '/api/auth-readiness',
      '/api/auth-client-config',
      '/api/db-health?probe=identity-readiness',
      '/api/db-health?probe=auth-client-config',
    ]) {
      const res = await request(path);
      assert.equal(res.status, 200, path);
      assert.equal(res.headers['cache-control'], 'no-store', path);
      assert.deepEqual(keysOf(res.json), READINESS_KEYS, path);
      assert.equal(res.json.environment, 'production', path);
      assert.equal(res.json.memberAuthStoreConfigured, false, path);
      assert.equal(res.json.memberAuthRuntimeReady, false, path);
      assert.equal(res.json.applicationAccessEnabled, false, path);
      assert.equal(res.json.productionApplicationAccessEnabled, false, path);
      assert.equal(res.json.liveFundsAuthorized, false, path);
      // Consumer-shape gap, characterized not fixed: legacy page consumers
      // reading these fields get nothing from the current handler.
      for (const legacy of ['configured', 'provider', 'clientId']) {
        assert.equal(legacy in res.json, false, `${path} ${legacy}`);
      }
      readinessBodies.push(res.json);
    }
    for (const body of readinessBodies) assert.deepEqual(body, readinessBodies[0]);

    // Collision through a readiness alias also keeps the pinned probe.
    const readinessCollision = await request('/api/auth-client-config?probe=build-info');
    assert.equal(readinessCollision.status, 200);
    assert.deepEqual(readinessCollision.json, readinessBodies[0]);

    // Exact-SHA production access enablement is reflected, but without a
    // configured auth store the runtime is still not ready. No database is
    // contacted: DATABASE_URL remains unset throughout.
    process.env.PRODUCTION_APPLICATION_ACCESS_ENABLED = 'true';
    process.env.PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA = SYNTHETIC_SHA;
    const enabled = await request('/api/auth-readiness');
    assert.equal(enabled.status, 200);
    assert.equal(enabled.json.applicationAccessEnabled, true);
    assert.equal(enabled.json.productionApplicationAccessEnabled, true);
    assert.equal(enabled.json.memberAuthStoreConfigured, false);
    assert.equal(enabled.json.memberAuthRuntimeReady, false);
    assert.equal(enabled.json.liveFundsAuthorized, false);

    // A mismatched authorized SHA fails closed again.
    process.env.PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA = 'b'.repeat(40);
    const mismatched = await request('/api/auth-readiness');
    assert.equal(mismatched.json.applicationAccessEnabled, false);
    assert.equal(mismatched.json.productionApplicationAccessEnabled, false);
  });
});

test('production: retired, preview-only, absent and unknown probes', async () => {
  await withScenario('production', async request => {
    // Retired probes: alias and direct agree on 410.
    for (const path of ['/api/identity-subject', '/api/db-health?probe=identity-subject']) {
      const res = await request(path);
      assert.equal(res.status, 410, path);
      assert.deepEqual(res.json, { ok: false, error: 'LEGACY_OIDC_IDENTITY_PROBE_RETIRED' });
    }
    const configIsolation = await request('/api/db-health?probe=config-isolation');
    assert.equal(configIsolation.status, 410);
    assert.deepEqual(configIsolation.json, {
      ok: false, error: 'LEGACY_CONFIG_ISOLATION_PROBE_RETIRED',
    });
    // There is no registered alias for config-isolation.
    assert.equal((await request('/api/config-isolation')).status, 404);

    // Preview-only probes are denied in production before any database
    // access, even with a syntactically valid nonce, and have no alias.
    const isolation = await request('/api/db-health?probe=isolation-evidence');
    assert.equal(isolation.status, 403);
    assert.deepEqual(isolation.json, { ok: false, error: 'ISOLATION_EVIDENCE_PREVIEW_ONLY' });
    const isolationNonce = await request(
      `/api/db-health?probe=isolation-evidence&nonce=${'0'.repeat(32)}`,
    );
    assert.equal(isolationNonce.status, 403);
    assert.deepEqual(isolationNonce.json, isolation.json);
    const fingerprint = await request('/api/db-health?probe=database-target-fingerprint');
    assert.equal(fingerprint.status, 403);
    assert.deepEqual(fingerprint.json, {
      ok: false, error: 'DATABASE_TARGET_FINGERPRINT_PREVIEW_ONLY',
    });
    assert.equal((await request('/api/isolation-evidence')).status, 404);
    assert.equal((await request('/api/database-target-fingerprint')).status, 404);

    // Absent, empty, unknown and case-variant probes are not allowlisted:
    // all fall through to the default health response, which here (no
    // DATABASE_URL) is the unavailable shape. Characterized, not ratified.
    const unavailable = { ok: false, status: 'unavailable', error: 'DATABASE_URL_MISSING' };
    for (const path of [
      '/api/db-health',
      '/api/db-health?probe=',
      '/api/db-health?probe=unknown-synthetic',
      '/api/db-health?probe=BUILD-INFO',
      '/api/db-health?probe=build_info',
    ]) {
      const res = await request(path);
      assert.equal(res.status, 503, path);
      assert.deepEqual(keysOf(res.json), UNAVAILABLE_KEYS, path);
      assert.deepEqual(res.json, unavailable, path);
    }

    // Duplicate probe parameters: the first value wins (URLSearchParams.get).
    const duplicate = await request('/api/db-health?probe=build-info&probe=identity-subject');
    assert.equal(duplicate.status, 200);
    assert.deepEqual(keysOf(duplicate.json), BUILD_INFO_KEYS);
    const duplicateRetired = await request(
      '/api/db-health?probe=identity-subject&probe=build-info',
    );
    assert.equal(duplicateRetired.status, 410);
  });
});

test('production: method handling fails closed at the registry', async () => {
  await withScenario('production', async request => {
    for (const path of [
      '/api/db-health',
      '/api/db-health?probe=build-info',
      '/api/build-info',
      '/api/auth-readiness',
      '/api/auth-client-config',
      '/api/identity-subject',
    ]) {
      for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']) {
        const res = await request(path, { method });
        assert.equal(res.status, 405, `${method} ${path}`);
        assert.equal(res.headers.allow, 'GET', `${method} ${path}`);
      }
    }
    // Path variants of the direct handler and aliases do not dispatch.
    for (const path of [
      '/api/db-health/',
      '/api/DB-Health?probe=build-info',
      '/api/build-info/',
      '/api/Build-Info',
      '/api/auth-readiness.json',
    ]) {
      assert.equal((await request(path)).status, 404, path);
    }
  });

  // The handler's own method guard (unreachable through the registry, which
  // denies first) also fails closed with Allow: GET.
  const headers = {};
  let statusCode = null;
  let payload = null;
  const res = {
    setHeader(name, value) { headers[name] = value; },
    status(code) { statusCode = code; return this; },
    json(value) { payload = value; return this; },
  };
  await dbHealthHandler({ method: 'POST', url: '/api/db-health?probe=build-info' }, res);
  assert.equal(statusCode, 405);
  assert.equal(headers.Allow, 'GET');
  assert.deepEqual(payload, { ok: false, error: 'METHOD_NOT_ALLOWED' });
});

test('preview: site gate first, then preview-only probes stop at missing DB', async () => {
  await withScenario('preview', async request => {
    // Without the site-gate cookie, alias and direct paths alike are
    // stopped before registry dispatch/handler.
    for (const path of [
      '/api/build-info',
      '/api/db-health?probe=build-info',
      '/api/db-health?probe=isolation-evidence',
    ]) {
      const res = await request(path);
      assert.equal(res.status, 401, path);
      assert.match(res.headers['content-type'], /text\/html/, path);
    }
    // A wrong cookie is also denied.
    const wrong = await request('/api/build-info', {
      headers: { cookie: 'wfc_site_gate=synthetic-wrong-token' },
    });
    assert.equal(wrong.status, 401);

    const cookie = previewCookie();
    const build = await request('/api/build-info', { headers: cookie });
    assert.equal(build.status, 200);
    assert.deepEqual(keysOf(build.json), BUILD_INFO_KEYS);
    assert.equal(build.json.environment, 'preview');
    const directBuild = await request('/api/db-health?probe=build-info', { headers: cookie });
    assert.deepEqual(directBuild.json, build.json);

    // Preview readiness: application access is enabled by environment, but
    // no auth store is configured, so runtime-ready stays false.
    const readiness = await request('/api/auth-readiness', { headers: cookie });
    assert.equal(readiness.status, 200);
    assert.deepEqual(keysOf(readiness.json), READINESS_KEYS);
    assert.equal(readiness.json.environment, 'preview');
    assert.equal(readiness.json.applicationAccessEnabled, true);
    assert.equal(readiness.json.productionApplicationAccessEnabled, false);
    assert.equal(readiness.json.memberAuthStoreConfigured, false);
    assert.equal(readiness.json.memberAuthRuntimeReady, false);

    // Preview-only probes pass the environment check in preview and then
    // stop at the missing database configuration — no DB is contacted and
    // no advisory-lock effect is attempted in this fixture.
    for (const probe of ['isolation-evidence', 'database-target-fingerprint']) {
      const res = await request(`/api/db-health?probe=${probe}`, { headers: cookie });
      assert.equal(res.status, 503, probe);
      assert.deepEqual(res.json, { ok: false, error: 'DATABASE_URL_MISSING' }, probe);
    }

    // Retired and unknown probes behave as in production once gated in.
    const retired = await request('/api/identity-subject', { headers: cookie });
    assert.equal(retired.status, 410);
    const unknown = await request('/api/db-health?probe=unknown-synthetic', { headers: cookie });
    assert.equal(unknown.status, 503);
    assert.deepEqual(unknown.json, {
      ok: false, status: 'unavailable', error: 'DATABASE_URL_MISSING',
    });
  });

  // Preview with no site password configured is closed entirely.
  await withScenario('preview', async request => {
    const res = await request('/api/build-info');
    assert.equal(res.status, 503);
    assert.match(res.headers['content-type'], /text\/html/);
  }, { sitePassword: null });
});

test('invalid environment denies the real route before the handler', async () => {
  await withScenario('staging', async request => {
    const res = await request('/api/build-info');
    assert.equal(res.status, 503);
    assert.deepEqual(res.json, { ok: false, error: 'APP_ENV_INVALID' });
    const direct = await request('/api/db-health?probe=build-info');
    assert.equal(direct.status, 503);
    assert.deepEqual(direct.json, { ok: false, error: 'APP_ENV_INVALID' });
  });
});
