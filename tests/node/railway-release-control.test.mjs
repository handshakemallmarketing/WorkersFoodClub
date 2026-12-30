import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pinTarget, client, verifyBinding, setDurable, deployExact, verifyServed, runningCommit, probe, contain, requireNames, dryRun, parseRequiredNames, BASELINE_IDENTITY_NAMES } from '../../scripts/railway-release-control.mjs';
import { assertSafeWorkflow } from '../../scripts/check-production-authorization-workflows.mjs';

const SHA = 'a'.repeat(40), OLD = 'c'.repeat(40), BRANCH_TIP = 'b'.repeat(40);
const P = 'proj-1', E = 'env-live', S = 'svc-web', HOST = 'app.example.test';
const TARGETS = { production: { projectId: P, environmentId: E, serviceId: S, origin: `https://${HOST}` }, unapproved: { projectId: P, environmentId: E, serviceId: null, origin: null } };
const T = () => pinTarget({}, { name: 'production', targets: TARGETS });
const noSleep = async () => {};

/** A recorded-API fake with a deployment ledger, so tests can express stale, delayed, branch-tip and failing deployments. */
function fake(o = {}) {
  const { envProject = P, svcProject = P, domains = [HOST], persist = true, deploy = {}, failOn = null, returnId = true } = o;
  const calls = [], vars = { EXISTING: 'x' }; let seq = 0, polls = 0;
  const ledger = [{ id: 'dep-old', status: 'SUCCESS', createdAt: '2026-12-28T00:00:00Z', meta: { commitHash: OLD }, serviceId: S, environmentId: E, projectId: P }];
  const gql = async (q, v) => {
    const name = q.trim().split(/[({]/)[0].replace(/\s+/g, ' ').trim() + (q.match(/\b(variableUpsert|serviceInstanceDeployV2|environment\(|service\(|domains\(|deployments\(|deployment\(|variables\()/)?.[1] ?? '');
    calls.push(name); if (failOn && q.includes(failOn)) throw Object.assign(new Error('RAILWAY_API_ERROR: 502'), { code: 'RAILWAY_API_ERROR' });
    if (q.includes('environment(')) return { environment: { id: v.i, projectId: envProject } };
    if (q.includes('service(')) return { service: { id: v.i, projectId: svcProject } };
    if (q.includes('domains(')) return { domains: { serviceDomains: domains.map((domain) => ({ domain })), customDomains: [] } };
    if (q.includes('variableUpsert')) { if (persist) vars[v.i.name] = v.i.value; return { variableUpsert: true }; }
    if (q.includes('variables(')) return { variables: { ...vars } };
    if (q.includes('serviceInstanceDeployV2')) {
      const id = `dep-new-${++seq}`; ledger.unshift({ id, status: deploy.status ?? 'SUCCESS', createdAt: new Date().toISOString(), meta: { commitHash: deploy.commit ?? v.c }, serviceId: deploy.serviceId ?? S, environmentId: deploy.environmentId ?? E, projectId: P, visibleAfter: deploy.visibleAfter ?? 0 });
      return { serviceInstanceDeployV2: returnId ? id : true };
    }
    if (q.includes('deployments(')) return { deployments: { edges: ledger.filter((d) => polls >= (d.visibleAfter || 0)).map((node) => ({ node })) } };
    if (q.includes('deployment(')) { polls++; const d = ledger.find((x) => x.id === v.i && polls > (x.visibleAfter || 0)); return { deployment: d || null }; }
    throw new Error('unexpected query ' + q.slice(0, 40));
  };
  return { gql, calls, vars, ledger };
}
const served = (sha, depId) => async () => ({ ok: true, status: 200, json: async () => ({ commitSha: sha, deploymentId: depId }) });
const closedBoundary = (sha = SHA) => async (url) => String(url).endsWith('/api/build-info') ? { ok: true, status: 200, json: async () => ({ commitSha: sha }) } : { status: 503, text: async () => '{"error":"PRODUCTION_APPLICATION_ACCESS_DISABLED"}' };
const openBoundary = async (url) => String(url).endsWith('/api/build-info') ? { ok: true, status: 200, json: async () => ({ commitSha: SHA }) } : { status: 200, text: async () => 'open' };

test('the target comes only from the committed approval; variables may repeat it but never widen or replace it', () => {
  assert.equal(T().serviceId, S);
  assert.throws(() => pinTarget({}, { name: 'unapproved', targets: TARGETS }), /TARGET_NOT_APPROVED/);
  assert.throws(() => pinTarget({}, { name: 'nope', targets: TARGETS }), /TARGET_UNKNOWN/);
  assert.equal(pinTarget({ RAILWAY_SERVICE_ID: S, PRODUCTION_BASE_URL: `https://${HOST}/` }, { name: 'production', targets: TARGETS }).serviceId, S);
  for (const [k, v] of [['RAILWAY_PROJECT_ID', 'other'], ['RAILWAY_ENVIRONMENT_ID', 'env-test'], ['RAILWAY_SERVICE_ID', 'svc-other'], ['PRODUCTION_BASE_URL', 'https://evil.example.test']]) assert.throws(() => pinTarget({ [k]: v }, { name: 'production', targets: TARGETS }), /TARGET_MISMATCH/, k);
  assert.throws(() => pinTarget({}, { name: 'production', targets: { production: { ...TARGETS.production, origin: 'https://workers-food-club.vercel.app' } } }), /RETIRED_HOST/);
  assert.throws(() => pinTarget({}, { name: 'production', targets: { production: { ...TARGETS.production, origin: 'http://x.test' } } }), /ORIGIN_INVALID/);
  assert.throws(() => pinTarget({ RAILWAY_FORBIDDEN_ENVIRONMENT_ID: E }, { name: 'production', targets: TARGETS }), /FORBIDDEN/);
  const real = JSON.parse(readFileSync(new URL('../../config/release-targets.json', import.meta.url), 'utf8'));
  assert.throws(() => pinTarget({}, { name: 'production', targets: real }), /TARGET_NOT_APPROVED/, 'the committed production target is not approved yet, so every command refuses');
  assert.equal(pinTarget({}, { name: 'test', targets: real }).serviceId, 'bfbb43cb-c634-4145-b1a6-22a12e9af2c8');
});

test('binding: the service and environment must belong to the approved project and the origin must be a domain of that service; ambiguity and absence refuse before any write', async () => {
  assert.deepEqual(await verifyBinding(fake().gql, T()), { verified: true, domains: 1 });
  await assert.rejects(verifyBinding(fake({ envProject: 'other' }).gql, T()), /BINDING_ENVIRONMENT_NOT_IN_PROJECT/);
  await assert.rejects(verifyBinding(fake({ svcProject: 'other' }).gql, T()), /BINDING_SERVICE_NOT_IN_PROJECT/);
  await assert.rejects(verifyBinding(fake({ domains: ['elsewhere.example.test'] }).gql, T()), /ORIGIN_NOT_A_DOMAIN_OF_SERVICE/);
  await assert.rejects(verifyBinding(fake({ domains: [] }).gql, T()), /ORIGIN_NOT_A_DOMAIN_OF_SERVICE/);
  await assert.rejects(verifyBinding(fake({ domains: [HOST, HOST.toUpperCase()] }).gql, T()), /ORIGIN_AMBIGUOUS/);
  for (const bad of [{ envProject: 'other' }, { svcProject: 'other' }, { domains: [] }]) {
    const f = fake(bad); await assert.rejects(contain({ gql: f.gql, target: T(), sha: SHA, fetchImpl: closedBoundary(), sleep: noSleep }), /CONTAINMENT_NOT_EFFECTIVE/);
    assert.ok(!f.calls.some((c) => /variableUpsert|serviceInstanceDeployV2/.test(c)), 'no mutation happened: ' + JSON.stringify(bad));
  }
});

test('a missing token or an API error fails closed', async () => {
  assert.throws(() => client({}), /RAILWAY_TOKEN_MISSING/);
  const g = client({ token: 't', fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ errors: [{ message: 'nope' }] }) }) });
  await assert.rejects(g('query{x}'), /RAILWAY_API_ERROR/);
});

test('durable write is proven by readback and fails when it did not persist', async () => {
  assert.deepEqual(await setDurable(fake().gql, T(), 'PRODUCTION_APPLICATION_ACCESS_ENABLED', 'false'), { name: 'PRODUCTION_APPLICATION_ACCESS_ENABLED', persisted: true });
  await assert.rejects(setDurable(fake({ persist: false }).gql, T(), 'X', 'false'), /DURABLE_READBACK_MISMATCH/);
});

test('a deployment is proven by correlation, not by "the latest SUCCESS": stale, branch-tip, wrong-service, failed and never-visible deployments all fail', async () => {
  const opts = { sleep: noSleep, attempts: 4 };
  const ok = await deployExact(fake().gql, T(), SHA, { ...opts, fetchImpl: served(SHA, 'dep-new-1') });
  assert.equal(ok.commit, SHA); assert.equal(ok.deploymentId, 'dep-new-1'); assert.equal(ok.served.commitSha, SHA);
  for (const bad of ['main', 'abc123', 'A'.repeat(40), '']) await assert.rejects(deployExact(fake().gql, T(), bad, opts), /CANDIDATE_SHA_NOT_EXACT/);
  // the old SUCCESS deployment at another commit is sitting in the list: it must not be taken as proof
  await assert.rejects(deployExact(fake({ deploy: { status: 'BUILDING' } }).gql, T(), SHA, { ...opts, fetchImpl: served(SHA, 'x') }), /DEPLOYMENT_NOT_CONFIRMED/);
  await assert.rejects(deployExact(fake({ deploy: { commit: BRANCH_TIP } }).gql, T(), SHA, opts), /RUNNING_COMMIT_MISMATCH/, 'branch tip deployed instead of the pinned commit');
  await assert.rejects(deployExact(fake({ deploy: { status: 'FAILED' } }).gql, T(), SHA, opts), /DEPLOYMENT_FAILED/);
  await assert.rejects(deployExact(fake({ deploy: { serviceId: 'svc-other' } }).gql, T(), SHA, opts), /DEPLOYMENT_NOT_OF_TARGET/);
  await assert.rejects(deployExact(fake({ deploy: { environmentId: 'env-test' } }).gql, T(), SHA, opts), /DEPLOYMENT_NOT_OF_TARGET/);
  const reused = fake(); reused.gql.__skip = true;
  const g = async (q, v) => (q.includes('serviceInstanceDeployV2') ? { serviceInstanceDeployV2: 'dep-old' } : reused.gql(q, v));
  await assert.rejects(deployExact(g, T(), SHA, opts), /DEPLOYMENT_ID_NOT_NEW/, 'an id that existed before the request is stale');
});

test('delayed visibility: the deployment appears a few polls late and is still correlated; one that never appears is not confirmed', async () => {
  const f = fake({ deploy: { visibleAfter: 3 } });
  const r = await deployExact(f.gql, T(), SHA, { sleep: noSleep, attempts: 10, fetchImpl: served(SHA, 'dep-new-1') }); assert.equal(r.deploymentId, 'dep-new-1');
  await assert.rejects(deployExact(fake({ deploy: { visibleAfter: 99 } }).gql, T(), SHA, { sleep: noSleep, attempts: 3, fetchImpl: served(SHA, 'dep-new-1') }), /DEPLOYMENT_NOT_CONFIRMED/);
});

test('when the API returns no deployment id, only exactly one NEW deployment created after the request is accepted', async () => {
  const f = fake({ returnId: false });
  assert.equal((await deployExact(f.gql, T(), SHA, { sleep: noSleep, attempts: 4, fetchImpl: served(SHA, 'dep-new-1') })).deploymentId, 'dep-new-1');
  const two = fake({ returnId: false }); const g = async (q, v) => { const r = await two.gql(q, v); if (q.includes('serviceInstanceDeployV2')) two.ledger.unshift({ ...two.ledger[0], id: 'dep-rival' }); return r; };
  await assert.rejects(deployExact(g, T(), SHA, { sleep: noSleep, attempts: 3, fetchImpl: served(SHA, 'x') }), /CORRELATION_AMBIGUOUS/);
});

test('the served build identity must match the commit and the correlated deployment id', async () => {
  const t = T(), o = { sleep: noSleep, attempts: 2 };
  assert.equal((await verifyServed(t, SHA, 'd1', { ...o, fetchImpl: served(SHA, 'd1') })).commitSha, SHA);
  assert.equal((await verifyServed(t, SHA, 'd1', { ...o, fetchImpl: served(SHA, undefined) })).deploymentId, null, 'an app that does not report a deployment id is judged on the commit alone');
  await assert.rejects(verifyServed(t, SHA, 'd1', { ...o, fetchImpl: served(OLD, 'd1') }), /SERVED_IDENTITY_NOT_CONFIRMED.*serving cccc/);
  await assert.rejects(verifyServed(t, SHA, 'd1', { ...o, fetchImpl: served(SHA, 'other') }), /SERVED_IDENTITY_NOT_CONFIRMED/);
  await assert.rejects(verifyServed(t, SHA, 'd1', { ...o, fetchImpl: async () => { throw new Error('down'); } }), /SERVED_IDENTITY_NOT_CONFIRMED.*down/);
});

test('containment: durable OFF alone is not containment; the running commit is redeployed, identity-checked, and the closed boundary observed', async () => {
  const f = fake(); const logs = [];
  const r = await contain({ gql: f.gql, target: T(), fetchImpl: closedBoundary(OLD), sleep: noSleep, log: (m) => logs.push(m), now: () => 'T' });
  assert.equal(r.effective, true);
  const order = f.calls.map((c) => c.replace(/.*(variableUpsert|serviceInstanceDeployV2).*/, '$1')).filter((c) => /variableUpsert|serviceInstanceDeployV2/.test(c));
  assert.deepEqual(order, ['variableUpsert', 'serviceInstanceDeployV2'], 'OFF is written first and a redeploy follows it');
  assert.equal(f.ledger[0].meta.commitHash, OLD, 'with no SHA given, the commit that was running is redeployed');
  assert.equal(f.vars.PRODUCTION_APPLICATION_ACCESS_ENABLED, 'false');
  assert.ok(r.evidence.every((e) => e.at === 'T') && r.evidence.length === 5);
  assert.ok(!JSON.stringify(r.evidence).includes('"false"') && !logs.join(' ').includes('false'), 'no variable value is reported');
  const named = fake(); await contain({ gql: named.gql, target: T(), sha: SHA, fetchImpl: closedBoundary(SHA), sleep: noSleep }); assert.equal(named.ledger[0].meta.commitHash, SHA);
});

test('unsuccessful containment is reported explicitly with evidence, never as success; retry is safe', async () => {
  const f = fake();
  let err = await contain({ gql: f.gql, target: T(), sha: SHA, fetchImpl: openBoundary, sleep: noSleep, probeAttempts: 2 }).catch((e) => e);
  assert.equal(err.code, 'CONTAINMENT_NOT_EFFECTIVE'); assert.match(err.message, /BOUNDARY_NOT_PROVEN/); assert.equal(err.persistedOff, true, 'the report says OFF was persisted');
  assert.ok(err.evidence.some((e) => /redeployed/.test(e.step)) && !err.evidence.some((e) => /fail-closed observed/.test(e.step)));
  // timeout while the redeploy never finishes: partial, explicit
  err = await contain({ gql: fake({ deploy: { status: 'BUILDING' } }).gql, target: T(), sha: SHA, fetchImpl: closedBoundary(), sleep: noSleep, attempts: 2 }).catch((e) => e);
  assert.match(err.message, /DEPLOYMENT_NOT_CONFIRMED/); assert.equal(err.persistedOff, true);
  // the API failing in the middle
  err = await contain({ gql: fake({ failOn: 'serviceInstanceDeployV2' }).gql, target: T(), sha: SHA, fetchImpl: closedBoundary(), sleep: noSleep }).catch((e) => e);
  assert.match(err.message, /RAILWAY_API_ERROR/); assert.equal(err.persistedOff, true);
  err = await contain({ gql: fake({ failOn: 'variableUpsert' }).gql, target: T(), sha: SHA, fetchImpl: closedBoundary(), sleep: noSleep }).catch((e) => e);
  assert.equal(err.persistedOff, false, 'a failed OFF write is reported as not persisted');
  // a stale latest deployment never counts: the only SUCCESS is the old one, the new one is a branch tip
  err = await contain({ gql: fake({ deploy: { commit: BRANCH_TIP } }).gql, target: T(), sha: SHA, fetchImpl: closedBoundary(), sleep: noSleep }).catch((e) => e);
  assert.match(err.message, /RUNNING_COMMIT_MISMATCH/);
  // the app does not fail closed even though the commit is right: reported, not contained
  const r1 = await contain({ gql: fake().gql, target: T(), sha: SHA, fetchImpl: openBoundary, sleep: noSleep, probeAttempts: 1 }).catch((e) => e); assert.equal(r1.code, 'CONTAINMENT_NOT_EFFECTIVE');
  // safe retry: the same call succeeds once the boundary is closed
  assert.equal((await contain({ gql: f.gql, target: T(), sha: SHA, fetchImpl: closedBoundary(SHA), sleep: noSleep })).effective, true);
});

test('the running commit is used only to choose what to redeploy', async () => {
  assert.equal(await runningCommit(fake().gql, T()), OLD);
  const none = fake(); none.ledger.length = 0; await assert.rejects(runningCommit(none.gql, T()), /NO_RUNNING_COMMIT_FOUND/);
});

test('probe retries through errors and gives up', async () => {
  let n = 0; const r = await probe('https://x.test', '/p', (s) => s === 503, { fetchImpl: async () => { if (++n < 3) throw new Error('down'); return { status: 503, text: async () => '' }; }, sleep: noSleep }); assert.equal(r.attempt, 3);
  await assert.rejects(probe('https://x.test', '/p', () => false, { fetchImpl: openBoundary, sleep: noSleep, attempts: 2 }), /BOUNDARY_NOT_PROVEN/);
});

test('name preflight and dry run verify the binding first; dry run performs no write and prints only names', async () => {
  const g = fake(); for (const n of BASELINE_IDENTITY_NAMES) g.vars[n] = 'set';
  assert.deepEqual(await requireNames(g.gql, T(), ['EXISTING']), { present: 4, names: ['EXISTING', ...BASELINE_IDENTITY_NAMES].sort() });
  await assert.rejects(requireNames(g.gql, T(), ['EXISTING', 'ABSENT']), /ABSENT/);
  await assert.rejects(requireNames(fake({ domains: [] }).gql, T(), ['EXISTING']), /BINDING/);
  const f = fake();
  const d = await dryRun({ gql: f.gql, target: T(), sha: SHA }); assert.equal(d.writes, 0); assert.deepEqual(d.variableNames, ['EXISTING']); assert.equal(d.binding.verified, true); assert.ok(!JSON.stringify(d).includes('"x"'));
  assert.ok(!f.calls.some((c) => /variableUpsert|serviceInstanceDeployV2/.test(c)));
});

test('safeguards: only the literal false is ever written, nothing writes the authorized SHA, and the workflows are manual-only, take no input on a command line, and pass the repository policy', () => {
  const src = readFileSync(new URL('../../scripts/railway-release-control.mjs', import.meta.url), 'utf8');
  const writes = [...src.matchAll(/setDurable\(gql, target, '[A-Z_]+', '[a-z]+'\)/g)].map((m) => m[0]);
  assert.deepEqual(writes, ["setDurable(gql, target, 'PRODUCTION_APPLICATION_ACCESS_ENABLED', 'false')"]);
  assert.doesNotMatch(src, /AUTHORIZED_SHA/); assert.doesNotMatch(src, /ACCESS_ENABLED',\s*'true'/);
  for (const f of ['railway-production-access-containment.yml', 'railway-identity-config-preflight.yml']) {
    const y = readFileSync(new URL(`../../.github/workflows/${f}`, import.meta.url), 'utf8');
    assert.doesNotThrow(() => assertSafeWorkflow({ filename: f, source: y, governedSha: '' }));
    assert.match(y, /^on:\n  workflow_dispatch:/m); assert.doesNotMatch(y, /^\s+push:/m); assert.match(y, /environment: production/);
    const runs = y.split('\n').filter((l) => /^\s+run:/.test(l)); assert.ok(runs.length > 0);
    for (const r of runs) assert.doesNotMatch(r, /\$\{\{/, 'no expression is interpolated into a shell command: ' + r.trim());
    assert.doesNotMatch(y, /RAILWAY_(PROJECT|SERVICE|ENVIRONMENT)_ID|PRODUCTION_BASE_URL/, 'the target is not taken from workflow variables');
  }
});

test('the preflight fails closed: an absent, empty or whitespace-only list cannot report success, and nothing is called or written', async () => {
  for (const raw of [undefined, null, '', '   ', ' \n ', ',', ' , ,', []]) {
    const f = fake(); for (const n of BASELINE_IDENTITY_NAMES) f.vars[n] = 'set';
    await assert.rejects(requireNames(f.gql, T(), raw), /REQUIRED_NAMES_(NOT_CONFIGURED|EMPTY)/, JSON.stringify(raw));
    assert.deepEqual(f.calls, [], 'a refused configuration never reaches the Railway API');
  }
});

test('the preflight refuses malformed names without echoing them, and never writes', async () => {
  for (const raw of ['lower_case', 'A B', 'OIDC_ISSUER,', 'OIDC_ISSUER,,X', '1ABC', 'KEY=value-that-must-not-be-logged', 'A-B', ['OK', 42]]) {
    const f = fake();
    const err = await requireNames(f.gql, T(), raw).then(() => null, (e) => e);
    assert.equal(err?.code, 'REQUIRED_NAMES_MALFORMED', JSON.stringify(raw)); assert.doesNotMatch(err.message, /value-that-must-not-be-logged|lower_case/);
    assert.deepEqual(f.calls, []);
  }
});

test('the identity baseline is part of the code: a configured list cannot omit it', async () => {
  const f = fake(); f.vars.EXTRA = 'x';   // the baseline names are not set on the service
  await assert.rejects(requireNames(f.gql, T(), ['EXTRA']), /REQUIRED_NAMES_MISSING: OIDC_AUDIENCE,OIDC_ISSUER,OIDC_JWKS_URI/);
  assert.deepEqual(parseRequiredNames('extra_is_lowercase_not_a_name'.toUpperCase()), [...BASELINE_IDENTITY_NAMES, 'EXTRA_IS_LOWERCASE_NOT_A_NAME'].sort());
  assert.deepEqual(parseRequiredNames(' DATABASE_URL ,APP_ENV\nDATABASE_URL'), ['APP_ENV', 'DATABASE_URL', ...BASELINE_IDENTITY_NAMES].sort(), 'trimmed, de-duplicated, sorted');
});

test('a complete configuration passes, reports names only and performs no mutation', async () => {
  const f = fake(); for (const n of [...BASELINE_IDENTITY_NAMES, 'DATABASE_URL', 'APP_ENV']) f.vars[n] = 'secret-value-never-reported';
  const r = await requireNames(f.gql, T(), 'DATABASE_URL, APP_ENV'); assert.equal(r.present, 5); assert.doesNotMatch(JSON.stringify(r), /secret-value-never-reported/);
  assert.ok(!f.calls.some((c) => /variableUpsert|serviceInstanceDeployV2/.test(c)), 'read-only: ' + f.calls.join(','));
  const empty = fake(); for (const n of BASELINE_IDENTITY_NAMES) empty.vars[n] = ''; await assert.rejects(requireNames(empty.gql, T(), 'APP_ENV'), /REQUIRED_NAMES_MISSING/, 'a name set to an empty value is missing');
});

test('the command line refuses a missing or empty configuration (exit non-zero, a named code, no value in the output)', async () => {
  const { spawnSync } = await import('node:child_process');
  for (const env of [{}, { REQUIRED_NAMES: '' }, { REQUIRED_NAMES: '  ' }]) {
    const r = spawnSync(process.execPath, ['scripts/railway-release-control.mjs', 'require-names'], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8' });
    assert.notEqual(r.status, 0); assert.match(r.stderr, /FAILED (REQUIRED_NAMES_(NOT_CONFIGURED|EMPTY)|TARGET_)/);
  }
});

test('the containment workflow and the operator documentation disclose that a run always redeploys, including with no candidate SHA', async () => {
  const y = readFileSync(new URL('../../.github/workflows/railway-production-access-containment.yml', import.meta.url), 'utf8');
  const doc = readFileSync(new URL('../../docs/consolidation/RELEASE_CONTROL_RAILWAY.md', import.meta.url), 'utf8');
  const input = /candidate_sha:\n\s+description: (.+)\n/.exec(y)?.[1] || '';
  assert.match(input, /left empty/i); assert.match(input, /REDEPLOYS/); assert.match(input, /running now/); assert.doesNotMatch(input, /only write/i, 'the old wording said an empty input only writes the variable');
  assert.match(y, /still causes a production deployment/); assert.doesNotMatch(y + doc, /leave empty to only write OFF/i);
  assert.match(doc, /always redeploys/); assert.match(doc, /candidate_sha[^.]*left empty[^.]*commit that is running/);
  // the documentation is true of the code: with no SHA, contain() selects the running commit and redeploys exactly it, then reads back and probes
  const f = fake(); const r = await contain({ gql: f.gql, target: T(), sha: undefined, log: () => {}, sleep: noSleep, fetchImpl: closedBoundary(OLD), attempts: 3, probeAttempts: 2 }).catch((e) => e);
  assert.ok(f.calls.some((c) => /serviceInstanceDeployV2/.test(c)), 'no SHA still redeploys'); assert.ok(f.calls.some((c) => /variableUpsert/.test(c)));
  assert.equal(f.ledger[0].meta.commitHash, OLD, 'the redeployed commit is the one that was running');
  assert.ok(r.effective === true || r.code, 'and the outcome is reported either way');
});
