import { requireProductionApplicationAccess } from '../lib/production-access-policy.js';
import { RETENTION_DAYS } from '../lib/offer-intent-policy.js';
import { openSql } from '../lib/offer-intent-db.js';

const DAY = 864e5;

/** Daily clean-up. Deleting a lead removes its answers and codes too (ON DELETE CASCADE). */
export default async function handler(req, res, options = {}) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' }); }
  const env = options.env || process.env;
  const access = requireProductionApplicationAccess(env);
  if (!access.ok) return res.status(access.status).json({ ok: false, error: access.error });
  const bearer = String(req.headers?.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const secret = env.CRON_SECRET;
  if (!(typeof secret === 'string' && secret.length >= 32 && bearer === secret)) return res.status(401).json({ ok: false, error: 'CRON_AUTHORITY_REQUIRED' });
  try {
    const sql = await openSql(options, env);
    const now = options.now ?? Date.now();
    const unverifiedBefore = new Date(now - RETENTION_DAYS.unverified * DAY).toISOString();
    const verifiedBefore = new Date(now - RETENTION_DAYS.verified * DAY).toISOString();
    const gone = await sql`DELETE FROM guest_intent_lead WHERE (verified_at IS NULL AND last_seen_at<${unverifiedBefore}::timestamptz) OR (verified_at IS NOT NULL AND last_seen_at<${verifiedBefore}::timestamptz) RETURNING lead_id`;
    await sql`DELETE FROM guest_intent_challenge WHERE created_at<${new Date(now - DAY).toISOString()}::timestamptz AND state<>'OPEN'`;
    // Rate-limit rows hold only hashed keys and are useful for an hour at most; keep a day.
    await sql`DELETE FROM offer_intent_rate_limit_event WHERE occurred_at<${new Date(now - DAY).toISOString()}::timestamptz`;
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, deleted: { leads: gone.length } });
  } catch (error) {
    console.error('Offer intent purge failed', { name: error?.name, code: error?.code });
    return res.status(503).json({ ok: false, error: 'OFFER_INTENT_PURGE_FAILED' });
  }
}
