import test from 'node:test';
import assert from 'node:assert/strict';
import { pinTarget, client, setDurable, deployExact, probe, contain, requireNames, dryRun } from '../../scripts/railway-release-control.mjs';

const SHA = 'a'.repeat(40), ENV = { RAILWAY_PROJECT_ID: 'p', RAILWAY_ENVIRONMENT_ID: 'e-live', RAILWAY_SERVICE_ID: 's', PRODUCTION_BASE_URL: 'https://app.example.test' };
const noSleep = async () => {};
function fake({ commit = SHA, status = 'SUCCESS', persist = true } = {}) {
  const calls = [], vars = {};
  const gql = async (q, v) => {
    calls.push(q.split('(')[0].replace(/\s+/g, ' ').trim());
    if (q.includes('variableUpsert')) { if (persist) vars[v.i.name] = v.i.value; return { variableUpsert: true }; }
    if (q.includes('variables(')) return { variables: { ...vars, EXISTING: 'x' } };
    if (q.includes('serviceInstanceDeployV2')) return { serviceInstanceDeployV2: true };
    if (q.includes('deployments(')) return { deployments: { edges: [{ node: { id: 'd1', status, meta: { commitHash: commit } } }] } };
    throw new Error('unexpected');
  };
  return { gql, calls, vars };
}
const closed = async () => ({ status: 503, text: async () => '{"error":"PRODUCTION_APPLICATION_ACCESS_DISABLED"}' });

test('the target is an exact allowlist: incomplete, retired-host and forbidden-environment targets are refused', () => {
  assert.ok(pinTarget(ENV));
  for (const k of Object.keys(ENV)) assert.throws(() => pinTarget({ ...ENV, [k]: '' }), /TARGET_INCOMPLETE/);
  assert.throws(() => pinTarget({ ...ENV, PRODUCTION_BASE_URL: 'https://workers-food-club.vercel.app' }), /RETIRED_HOST/);
  assert.throws(() => pinTarget({ ...ENV, PRODUCTION_BASE_URL: 'http://x.test' }), /NOT_HTTPS/);
  assert.throws(() => pinTarget({ ...ENV, RAILWAY_FORBIDDEN_ENVIRONMENT_ID: 'e-live' }), /ENVIRONMENT_FORBIDDEN/);
});
test('a missing token or an API error fails closed', async () => {
  assert.throws(() => client({}), /RAILWAY_TOKEN_MISSING/);
  const g = client({ token: 't', fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ errors: [{ message: 'nope' }] }) }) });
  await assert.rejects(g('query{x}'), /RAILWAY_API_ERROR/);
});
test('durable write is proven by readback and fails when it did not persist', async () => {
  const f = fake(); assert.deepEqual(await setDurable(f.gql, pinTarget(ENV), 'PRODUCTION_APPLICATION_ACCESS_ENABLED', 'false'), { name: 'PRODUCTION_APPLICATION_ACCESS_ENABLED', persisted: true });
  await assert.rejects(setDurable(fake({ persist: false }).gql, pinTarget(ENV), 'X', 'false'), /DURABLE_READBACK_MISMATCH/);
});
test('deploy needs an exact 40-hex SHA and a matching running commit (the branch-tip failure is caught)', async () => {
  const t = pinTarget(ENV);
  for (const bad of ['main', 'abc123', 'A'.repeat(40), '']) await assert.rejects(deployExact(fake().gql, t, bad), /CANDIDATE_SHA_NOT_EXACT/);
  assert.equal((await deployExact(fake().gql, t, SHA, { sleep: noSleep })).commit, SHA);
  await assert.rejects(deployExact(fake({ commit: 'b'.repeat(40) }).gql, t, SHA, { sleep: noSleep }), /RUNNING_COMMIT_MISMATCH/);
  await assert.rejects(deployExact(fake({ status: 'FAILED' }).gql, t, SHA, { sleep: noSleep }), /DEPLOYMENT_FAILED/);
  await assert.rejects(deployExact(fake({ status: 'BUILDING' }).gql, t, SHA, { sleep: noSleep, attempts: 2 }), /NOT_CONFIRMED/);
});
test('containment writes OFF first, deploys the exact SHA, then proves the closed boundary; unproven means failure', async () => {
  const f = fake(); const logs = [];
  await contain({ gql: f.gql, target: pinTarget(ENV), sha: SHA, fetchImpl: closed, sleep: noSleep, log: (m) => logs.push(m) });
  assert.equal(f.calls[0], 'mutation', 'the first call is the durable OFF write'); assert.equal(f.vars.PRODUCTION_APPLICATION_ACCESS_ENABLED, 'false');
  assert.ok(f.calls.indexOf('mutation') < f.calls.lastIndexOf('query'), 'OFF precedes everything else');
  await assert.rejects(contain({ gql: fake().gql, target: pinTarget(ENV), fetchImpl: async () => ({ status: 200, text: async () => 'open' }), sleep: noSleep }), /BOUNDARY_NOT_PROVEN/);
  assert.ok(!logs.join(' ').includes('false'), 'no variable value in logs');
});
test('probe retries through errors and gives up', async () => {
  let n = 0; const r = await probe('https://x.test', '/p', (s) => s === 503, { fetchImpl: async () => { if (++n < 3) throw new Error('down'); return { status: 503, text: async () => '' }; }, sleep: noSleep }); assert.equal(r.attempt, 3);
  await assert.rejects(probe('https://x.test', '/p', () => false, { fetchImpl: closed, sleep: noSleep, attempts: 2 }), /BOUNDARY_NOT_PROVEN/);
});
test('name preflight reports only names; dry run performs no write', async () => {
  const f = fake(); assert.deepEqual(await requireNames(f.gql, pinTarget(ENV), ['EXISTING']), { present: 1 });
  await assert.rejects(requireNames(f.gql, pinTarget(ENV), ['EXISTING', 'ABSENT']), /ABSENT/);
  const d = await dryRun({ gql: f.gql, target: pinTarget(ENV), sha: SHA }); assert.equal(d.writes, 0); assert.deepEqual(d.variableNames, ['EXISTING']); assert.ok(!JSON.stringify(d).includes('"x"'));
  assert.ok(!f.calls.includes('mutation'));
});

import { readFileSync } from 'node:fs';
import { assertSafeWorkflow } from '../../scripts/check-production-authorization-workflows.mjs';
test('safeguards: the Railway tool can only turn access OFF, never ON, and never writes the authorized SHA; the workflows are manual-only and pass the repository policy', () => {
  const src = readFileSync(new URL('../../scripts/railway-release-control.mjs', import.meta.url), 'utf8');
  const writes = [...src.matchAll(/setDurable\([^)]*\)/g)].map((m) => m[0]);
  assert.deepEqual(writes.filter((w) => !/^setDurable\(gql, target, name, value\)$/.test(w) && !/'PRODUCTION_APPLICATION_ACCESS_ENABLED', 'false'\)$/.test(w)), [], 'every caller writes literal false');
  assert.doesNotMatch(src, /AUTHORIZED_SHA/); assert.doesNotMatch(src, /ACCESS_ENABLED',\s*'true'/);
  for (const f of ['railway-production-access-containment.yml', 'railway-identity-config-preflight.yml']) {
    const y = readFileSync(new URL(`../../.github/workflows/${f}`, import.meta.url), 'utf8');
    assert.doesNotThrow(() => assertSafeWorkflow({ filename: f, source: y, governedSha: '' }));
    assert.match(y, /^on:\n  workflow_dispatch:/m); assert.doesNotMatch(y, /^\s+push:/m); assert.match(y, /environment: production/);
  }
});
