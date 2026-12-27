// Runs the hosted certification exactly once per deployment, and only when RUNNER_MODE=certify. Any other value does nothing, so a
// restart, redeploy or accidental start of this service cannot run a certification. The report is sanitized (no secret is ever in it).
import { certify } from '../../scripts/certify-hosted.mjs';

if (process.env.RUNNER_MODE !== 'certify') {
  console.log('cert-runner is idle: RUNNER_MODE is not "certify"; nothing was run and nothing was written.');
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
