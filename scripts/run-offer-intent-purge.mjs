/** Started by a scheduled Railway service: asks the app to delete expired offer-intent rows (daily, 04:00 UTC). */
import { pathToFileURL } from 'node:url';

export async function runPurge({ env, fetchImpl }) {
  if (env.OFFER_INTENT_PURGE_ENABLED !== 'true') { console.log('offer-intent purge is switched off'); return 0; }
  // https only: the request carries CRON_SECRET.
  if (!env.APP_URL?.startsWith('https://') || !env.CRON_SECRET) { console.error('APP_URL (https) and CRON_SECRET are required'); return 1; }
  try {
    const response = await fetchImpl(new URL('/api/offer-intent-purge', env.APP_URL), {
      method: 'GET',
      headers: { Authorization: `Bearer ${env.CRON_SECRET}` },
      redirect: 'error',
      signal: AbortSignal.timeout(60_000),
    });
    console.log('offer-intent purge', response.status); // counts and identities stay out of job logs
    return response.ok ? 0 : 1;
  } catch (error) {
    console.error('offer-intent purge failed', error?.message);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runPurge({ env: process.env, fetchImpl: fetch });
}
