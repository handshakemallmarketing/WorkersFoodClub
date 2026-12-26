import { randomUUID } from 'node:crypto';
import { requestRateLimitKey } from '../lib/enrollment-verification.js';
import { writesEnabled, validateOfferId } from '../lib/offer-intent-policy.js';
import { openSql, limitKey } from '../lib/offer-intent-db.js';

/** POST /api/offer-view: one anonymous daily counter per offer. No person, IP or device is stored. */
export default async function handler(req, res, options = {}) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' }); }
  const env = options.env || process.env;
  if (!writesEnabled(env)) return res.status(403).json({ ok: false, error: 'OFFER_INTENT_DISABLED_IN_PRODUCTION' });
  let offerId;
  try { offerId = validateOfferId(req.body?.offerId); } catch { return res.status(400).json({ ok: false, error: 'OFFER_ID_INVALID' }); }
  try {
    const sql = await openSql(options, env);
    const now = options.now ?? Date.now(), nowIso = new Date(now).toISOString(), day = nowIso.slice(0, 10);
    const allowed = await sql`SELECT allowed FROM record_offer_intent_rate_limit(${`rl:${randomUUID()}`},'OFFER_VIEW_IP',${limitKey('OFFER_VIEW_IP',requestRateLimitKey(req))},3600,120,${nowIso})`;
    if (allowed[0]?.allowed === true)
      await sql`INSERT INTO offer_view_daily(offer_id,day,views) SELECT ${offerId},${day}::date,1 WHERE EXISTS (SELECT 1 FROM preview_member_offer WHERE offer_id=${offerId}) ON CONFLICT (offer_id,day) DO UPDATE SET views=offer_view_daily.views+1`;
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true });
  } catch (error) {
    console.error('Offer view failed', { name: error?.name, code: error?.code });
    return res.status(503).json({ ok: false, error: 'OFFER_VIEW_FAILED' });
  }
}
