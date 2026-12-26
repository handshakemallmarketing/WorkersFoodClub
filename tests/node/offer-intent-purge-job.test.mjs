import test from 'node:test';
import assert from 'node:assert/strict';
import { runPurge } from '../../scripts/run-offer-intent-purge.mjs';

const env = { OFFER_INTENT_PURGE_ENABLED: 'true', APP_URL: 'https://app.example', CRON_SECRET: 's'.repeat(40) };
test('the purge job calls the endpoint with the bearer and reports success', async () => {
  let seen; const code = await runPurge({ env, fetchImpl: async (url, init) => { seen = [String(url), init.headers.Authorization]; return { ok: true, status: 200 }; } });
  assert.equal(code, 0); assert.deepEqual(seen, ['https://app.example/api/offer-intent-purge', `Bearer ${'s'.repeat(40)}`]);
});
test('the purge job is off unless enabled, and refuses http or a missing secret', async () => {
  const never = async () => { throw new Error('must not call'); };
  assert.equal(await runPurge({ env: { ...env, OFFER_INTENT_PURGE_ENABLED: 'false' }, fetchImpl: never }), 0);
  assert.equal(await runPurge({ env: { ...env, APP_URL: 'http://app.example' }, fetchImpl: never }), 1);
  assert.equal(await runPurge({ env: { ...env, CRON_SECRET: '' }, fetchImpl: never }), 1);
});
test('a failing endpoint fails the job', async () => {
  assert.equal(await runPurge({ env, fetchImpl: async () => ({ ok: false, status: 500 }) }), 1);
  assert.equal(await runPurge({ env, fetchImpl: async () => { throw new Error('down'); } }), 1);
});
