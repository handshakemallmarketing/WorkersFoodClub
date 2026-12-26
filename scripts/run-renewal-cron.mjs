/** Started by a scheduled Railway service: asks the app to run the daily membership renewal. */
import { pathToFileURL } from 'node:url';

export async function runRenewal({ env, fetchImpl }) {
  if (env.RENEWAL_CRON_ENABLED !== 'true') { console.log('renewal job is switched off'); return 0; }
  // https only: the request carries CRON_SECRET.
  if (!env.APP_URL?.startsWith('https://') || !env.CRON_SECRET) { console.error('APP_URL (https) and CRON_SECRET are required'); return 1; }
  try {
    const response = await fetchImpl(new URL('/api/membership-renewal-cron', env.APP_URL), {
      method: 'GET',
      headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
      redirect: 'error',
      signal: AbortSignal.timeout(60_000),
    });
    // Log counts only: the response lists membership and invoice IDs, which do not belong in job logs.
    let body = null;
    try { body = JSON.parse(await response.text()); } catch { /* not JSON: log the status only */ }
    const count = (v) => (Array.isArray(v) ? v.length : undefined);
    console.log('renewal job', response.status, JSON.stringify({
      ok: body?.ok === true,
      error: typeof body?.error === 'string' ? body.error : undefined,
      invoicesIssued: Number.isInteger(body?.invoicesIssued) ? body.invoicesIssued : undefined,
      graced: count(body?.gracedMembershipIds),
      restricted: count(body?.restrictedMembershipIds),
    }));
    return response.ok ? 0 : 1;
  } catch (error) {
    console.error('renewal job failed', error?.message);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runRenewal({ env: process.env, fetchImpl: fetch });
}
