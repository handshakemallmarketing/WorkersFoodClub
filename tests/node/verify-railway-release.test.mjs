import assert from 'node:assert/strict';
import test from 'node:test';
import { verifyRelease } from '../../scripts/verify-railway-release.mjs';

const SHA = 'a'.repeat(40);
const fake = (info, status = 200) => async () => new Response(JSON.stringify(info), { status });
test('matching commit and environment passes', async () => {
  const r = await verifyRelease({ appUrl: 'https://x.test', expectedSha: SHA, expectedEnv: 'preview', fetchImpl: fake({ commitSha: SHA, environment: 'preview' }) });
  assert.equal(r.ok, true);
});
test('wrong commit, missing commit, wrong environment, bad input and HTTP errors fail', async () => {
  assert.equal((await verifyRelease({ appUrl: 'https://x.test', expectedSha: SHA, fetchImpl: fake({ commitSha: 'b'.repeat(40) }) })).ok, false);
  assert.equal((await verifyRelease({ appUrl: 'https://x.test', expectedSha: SHA, fetchImpl: fake({ commitSha: null }) })).ok, false);
  assert.equal((await verifyRelease({ appUrl: 'https://x.test', expectedSha: SHA, expectedEnv: 'production', fetchImpl: fake({ commitSha: SHA, environment: 'preview' }) })).ok, false);
  await assert.rejects(verifyRelease({ appUrl: 'https://x.test', expectedSha: 'abc', fetchImpl: fake({}) }), /40-character/);
  await assert.rejects(verifyRelease({ appUrl: 'http://x.test', expectedSha: SHA, fetchImpl: fake({}) }), /https/);
  await assert.rejects(verifyRelease({ appUrl: 'https://x.test', expectedSha: SHA, fetchImpl: fake({}, 401) }), /HTTP 401/);
});
