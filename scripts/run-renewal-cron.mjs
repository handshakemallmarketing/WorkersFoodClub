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
    console.log('renewal job', response.status, await response.text());
    return response.ok ? 0 : 1;
  } catch (error) {
    console.error('renewal job failed', error?.message);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runRenewal({ env: process.env, fetchImpl: fetch });
}
