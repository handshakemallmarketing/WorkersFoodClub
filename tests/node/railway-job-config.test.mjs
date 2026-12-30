import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = (p) => JSON.parse(readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8'));
const jobs = read('config/jobs.json').jobs;
const FILES = { '/api/membership-renewal-cron': ['ops/jobs/renewal.railway.json', 'scripts/run-renewal-cron.mjs'], '/api/offer-intent-purge': ['ops/jobs/purge.railway.json', 'scripts/run-offer-intent-purge.mjs'] };

test('every defined job has exactly one Railway cron config whose schedule and command match', () => {
  assert.equal(jobs.length, 2); assert.equal(new Set(jobs.map((j) => j.path)).size, 2, 'one scheduler owner per job');
  for (const j of jobs) {
    const [cfg, script] = FILES[j.path]; assert.ok(cfg && existsSync(new URL(`../../${script}`, import.meta.url)), `${j.path} has a runner script`);
    const c = read(cfg).deploy; assert.equal(c.cronSchedule, j.schedule); assert.equal(c.startCommand, `node ${script}`); assert.equal(c.restartPolicyType, 'NEVER');
    assert.equal(j.owner, 'railway-cron'); assert.match(j.activation, /not scheduled/);
  }
});
test('runners fail closed and report failure: switched off without the flag, https only, no redirects, non-zero on error, counts-only logs', async () => {
  for (const f of ['scripts/run-renewal-cron.mjs', 'scripts/run-offer-intent-purge.mjs']) {
    const s = readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
    assert.match(s, /_ENABLED !== 'true'/); assert.match(s, /startsWith\('https:\/\/'\)/); assert.match(s, /redirect: 'error'/); assert.match(s, /return 1/);
  }
  const { runRenewal } = await import('../../scripts/run-renewal-cron.mjs');
  const logs = []; const real = console.log; console.log = (...a) => logs.push(a.join(' '));
  try {
    assert.equal(await runRenewal({ env: {}, fetchImpl: async () => { throw new Error('must not call'); } }), 0);
    assert.equal(await runRenewal({ env: { RENEWAL_CRON_ENABLED: 'true', APP_URL: 'http://x', CRON_SECRET: 's' }, fetchImpl: async () => { throw new Error('must not call'); } }), 1);
    assert.equal(await runRenewal({ env: { RENEWAL_CRON_ENABLED: 'true', APP_URL: 'https://x.test', CRON_SECRET: 's' }, fetchImpl: async () => { throw new Error('down'); } }), 1);
    const ok = await runRenewal({ env: { RENEWAL_CRON_ENABLED: 'true', APP_URL: 'https://x.test', CRON_SECRET: 's' }, fetchImpl: async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ ok: true, invoicesIssued: 2, gracedMembershipIds: ['m-secret-1'] }) }) });
    assert.equal(ok, 0); assert.ok(!logs.join('\n').includes('m-secret-1'), 'ids never reach the log');
  } finally { console.log = real; }
});
test('backup schedules: the test environment is daily; the Live leap-day-only schedule is recorded as a gap, not claimed as protection', () => {
  const doc = readFileSync(new URL('../../docs/consolidation/OPERATIONAL_GAPS.md', import.meta.url), 'utf8');
  assert.match(doc, /29 February/); assert.match(doc, /0 3 \* \* \*/);
});
