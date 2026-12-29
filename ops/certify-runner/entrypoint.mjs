// Runs the hosted certification exactly once per deployment, and only when RUNNER_MODE=certify. Any other value does nothing, so a
// restart, redeploy or accidental start of this service cannot run a certification. The report is sanitized (no secret is ever in it).
import { certify } from '../../scripts/certify-hosted.mjs';

// RUNNER_MODE=cleanup: independent removal of failure-injection triggers left by a run whose runner was terminated. It needs only this service's
// DATABASE_URL and CLEANUP_LABEL (the exact run label), refuses to run outside the test project and environment, touches nothing but `wfc_inject_*` objects,
// is idempotent and bounded by lock timeouts. Source: scripts/failure-injection.mjs.
if (process.env.RUNNER_MODE === 'cleanup') {
  const { TEST_PROJECT_ID, TEST_ENVIRONMENT_ID } = await import('../../scripts/certify-hosted.mjs');
  const { dropInjections } = await import('../../scripts/failure-injection.mjs'); const { default: pg } = await import('pg');
  if (process.env.RAILWAY_PROJECT_ID !== TEST_PROJECT_ID || process.env.RAILWAY_ENVIRONMENT_ID !== TEST_ENVIRONMENT_ID) { console.log('CLEANUP_REFUSED: not the test project and environment; nothing was changed.'); process.exit(1); }
  const db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 2 });
  // exact run label only (never "all"); requireRunDead takes the run lock first, which proves the certification that installed them is no longer running
  try { const r = await dropInjections(db, process.env.CLEANUP_LABEL || '', { requireRunDead: true }); console.log('CLEANUP_OK ' + JSON.stringify(r)); await db.end(); process.exit(0); }
  catch (e) { console.log('CLEANUP_FAILED ' + String(e.message).split('\n')[0]); await db.end().catch(() => {}); process.exit(1); }
}
if (process.env.RUNNER_MODE !== 'certify') {
  console.log(`cert-runner is idle: RUNNER_MODE is not "certify"; nothing was run and nothing was written. source commit ${process.env.RAILWAY_GIT_COMMIT_SHA || 'unknown'}`);
  process.exit(0);
}
let report;
try { report = await certify({ log: (m) => console.log(m) }); }
catch (e) { console.log(`CERT_VERDICT BLOCKED (configuration refused before anything ran): ${String(e.message).split('\n')[0]}`); process.exit(1); }
console.log('CERT_REPORT_BEGIN');
for (const line of JSON.stringify(report, null, 1).split('\n')) console.log(line);
console.log('CERT_REPORT_END');
console.log(`CERT_VERDICT ${report.verdict}`);
process.exit(report.verdict.startsWith('HOSTED VERIFIED') ? 0 : 1);
