import test from 'node:test';
import assert from 'node:assert/strict';
import { runRenewal } from '../../scripts/run-renewal-cron.mjs';

const env = { RENEWAL_CRON_ENABLED: 'true', APP_URL: 'https://app.example/', CRON_SECRET: 's'.repeat(32) };
function recorder(status = 200) {
  const calls = [];
  return { calls, fetchImpl: async (url, init) => { calls.push({ url: String(url), init }); return { ok: status < 300, status, text: async () => '{}' }; } };
}

test('a job that is not switched on sends nothing', async () => {
  for (const RENEWAL_CRON_ENABLED of [undefined, 'TRUE', '1']) {
    const r = recorder();
    assert.equal(await runRenewal({ env: { ...env, RENEWAL_CRON_ENABLED }, fetchImpl: r.fetchImpl }), 0);
    assert.equal(r.calls.length, 0);
  }
});
test('an enabled job makes one authorised GET', async () => {
  const r = recorder();
  assert.equal(await runRenewal({ env, fetchImpl: r.fetchImpl }), 0);
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].url, 'https://app.example/api/membership-renewal-cron');
  assert.equal(r.calls[0].init.method, 'GET');
  assert.equal(r.calls[0].init.headers.Authorization, `Bearer ${env.CRON_SECRET}`);
});
test('a refused or failed run exits 1', async () => {
  assert.equal(await runRenewal({ env, fetchImpl: recorder(503).fetchImpl }), 1);
  assert.equal(await runRenewal({ env, fetchImpl: async () => { throw new Error('down'); } }), 1);
  assert.equal(await runRenewal({ env: { ...env, CRON_SECRET: '' }, fetchImpl: recorder().fetchImpl }), 1);
  assert.equal(await runRenewal({ env: { ...env, APP_URL: 'http://app.example' }, fetchImpl: recorder().fetchImpl }), 1);
});
test('the job log carries counts, never membership or invoice IDs', async () => {
  const body = JSON.stringify({ ok: true, invoicesIssued: 1, invoiceIds: ['inv-SECRET-1'], gracedMembershipIds: ['mem-SECRET-2'], restrictedMembershipIds: [] });
  const lines = [], original = console.log;
  console.log = (...a) => lines.push(a.join(' '));
  try { await runRenewal({ env, fetchImpl: async () => ({ ok: true, status: 200, text: async () => body }) }); } finally { console.log = original; }
  const out = lines.join('\n');
  assert.doesNotMatch(out, /SECRET/);
  assert.match(out, /"invoicesIssued":1/); assert.match(out, /"graced":1/); assert.match(out, /"restricted":0/);
});
