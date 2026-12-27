/**
 * Read-only release check for a Railway deployment: does the running service report the commit we expect?
 *   APP_URL=https://... EXPECTED_COMMIT_SHA=<40 hex> [SITE_PASSWORD=...] [EXPECTED_APP_ENV=preview|production] node scripts/verify-railway-release.mjs
 * It reads /api/build-info (which reports RAILWAY_GIT_COMMIT_SHA). It authorizes nothing and deploys nothing: a human approval
 * and the existing exact-release controls decide whether a production release may happen; this only detects "wrong build running".
 * SITE_PASSWORD is only for non-production sites that sit behind the shared test password.
 */
import { pathToFileURL } from 'node:url';

export async function verifyRelease({ appUrl, expectedSha, sitePassword, expectedEnv, fetchImpl = fetch }) {
  if (!/^[0-9a-f]{40}$/.test(expectedSha || '')) throw new Error('EXPECTED_COMMIT_SHA must be a full 40-character commit id');
  if (!appUrl?.startsWith('https://')) throw new Error('APP_URL must be https');
  let cookie = '';
  if (sitePassword) {
    const gate = await fetchImpl(new URL('/_site-gate', appUrl), { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ password: sitePassword }) });
    cookie = (gate.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');
  }
  const r = await fetchImpl(new URL('/api/build-info', appUrl), { headers: cookie ? { cookie } : {}, redirect: 'error', signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`build-info answered HTTP ${r.status}`);
  const info = await r.json();
  const problems = [];
  if (info.commitSha !== expectedSha) problems.push(`running commit ${info.commitSha || 'unknown'} is not the expected ${expectedSha}`);
  if (expectedEnv && info.environment !== expectedEnv) problems.push(`environment is ${info.environment}, expected ${expectedEnv}`);
  return { ok: problems.length === 0, problems, commitSha: info.commitSha ?? null, environment: info.environment ?? null, deploymentId: info.deploymentId ?? null };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const out = await verifyRelease({ appUrl: process.env.APP_URL, expectedSha: process.env.EXPECTED_COMMIT_SHA, sitePassword: process.env.SITE_PASSWORD, expectedEnv: process.env.EXPECTED_APP_ENV });
    console.log(JSON.stringify(out)); process.exitCode = out.ok ? 0 : 1;
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
