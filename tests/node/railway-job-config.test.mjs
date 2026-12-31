import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';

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

const source = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('L1 scheduler inventory distinguishes declared application jobs from event-driven workflows and backup entrypoints', () => {
  // Source-only guard. This does not read provider schedules, secrets or execute any job.
  const endpoints = new Set(jobs.map(j => j.path));
  assert.deepEqual([...endpoints].sort(), ['/api/membership-renewal-cron', '/api/offer-intent-purge']);
  for (const { path } of jobs) assert.ok(existsSync(new URL(`../..${path}.js`, import.meta.url)));
  for (const config of ['worker-app/source/cloudflare/wrangler.jsonc', 'workers/survey/wrangler.jsonc']) {
    // JSONC source has no declared triggers/crons. A new declaration requires reconciliation.
    assert.doesNotMatch(source(config), /["'](?:triggers|crons)["']\s*:/, config);
  }
  const workflows = readdirSync(new URL('../../.github/workflows/', import.meta.url)).filter(p => /\.ya?ml$/.test(p));
  assert.ok(workflows.length > 0);
  for (const workflow of workflows) {
    // Owner-authorized read-only engineering heartbeat is the sole schedule exception.
    // It is not an application job; a new schedule still requires reconciliation.
    const content = source(`.github/workflows/${workflow}`);
    if (workflow === 'engineering-heartbeat.yml') {
      assert.match(content, /schedule:\s*\n\s*- cron: '15 \* \* \* \*'/);
      assert.match(content, /permissions:\s*\n\s+contents: read\s*\n\s+actions: read\s*\n\s+pull-requests: read\s*\n\s+issues: read/);
      assert.doesNotMatch(content, /:\s*write\b|secrets\.|pull_request_target|environment:|(?:run|uses):[^\n]*(?:railway|cloudflare|deploy)|workflow_run:/i);
      assert.match(content, /run: node scripts\/engineering-heartbeat\.mjs/);
    } else {
      assert.doesNotMatch(content, /(?:^|[\s{[,])["']?schedule["']?\s*(?::|[,\]])/m, workflow);
    }
  }
  assert.match(source('.github/workflows/production-access-v2-recovery-guard.yml'), /workflow_run:/);
  assert.match(source('.github/workflows/railway-production-access-containment.yml'), /workflow_dispatch:/);
  assert.match(source('backup/Dockerfile'), /CMD \["sh", "\/backup\.sh"\]/);
  assert.match(source('backup/backup.sh'), /BACKUP_SCRIPT:-run\.sh/);
  assert.match(source('backup/check.sh'), /MAX_AGE_HOURS/);
  assert.match(source('backup/d1.sh'), /D1_DATABASE_ID/);
});

test('L1 evidence register expressly preserves unknown provider ownership and recovery gates', () => {
  const doc = source('docs/wfc-cons-003/08-RAILWAY-OPERATIONAL-READINESS-REGISTER.md');
  for (const name of ['membership-renewal-cron', 'offer-intent-purge', 'backup/run.sh', 'backup/check.sh', 'backup/d1.sh', 'packages/communications/src/scheduler.ts', 'production-access-v2-recovery-guard.yml', 'railway-production-access-containment.yml']) assert.ok(doc.includes(name), name);
  for (const label of ['#202', '#204', '#233', 'UNKNOWN — not freshly verified', 'NOT CERTIFIED']) assert.ok(doc.includes(label), label);
});

