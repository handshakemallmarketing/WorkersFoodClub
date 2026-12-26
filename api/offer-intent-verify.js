import { randomUUID } from 'node:crypto';
import { normalizeEnrollmentContact, requestRateLimitKey } from '../lib/enrollment-verification.js';
import { writesEnabled } from '../lib/offer-intent-policy.js';
import { openSql, sha, limitKey } from '../lib/offer-intent-db.js';

const MAX_ATTEMPTS = 5;
const invalid = res => res.status(401).json({ ok: false, error: 'CHALLENGE_INVALID' });
const locked = res => res.status(429).json({ ok: false, error: 'CHALLENGE_LOCKED' });

/** POST /api/offer-intent-verify: a correct code marks the guest's phone verified. It creates no membership. */
export default async function handler(req, res, options = {}) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' }); }
  const env = options.env || process.env;
  if (!writesEnabled(env)) return res.status(403).json({ ok: false, error: 'OFFER_INTENT_DISABLED_IN_PRODUCTION' });
  res.setHeader('Cache-Control', 'no-store');
  let phone;
  const code = String(req.body?.code ?? '');
  try { phone = normalizeEnrollmentContact('PHONE', req.body?.phone, env).normalized; }
  catch { return res.status(400).json({ ok: false, error: 'PHONE_INVALID' }); }
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ ok: false, error: 'CODE_INVALID' });

  try {
    const sql = await openSql(options, env);
    const now = options.now ?? Date.now(), nowIso = new Date(now).toISOString();
    const allowed = await sql`SELECT allowed FROM record_offer_intent_rate_limit(${`rl:${randomUUID()}`},'OFFER_INTENT_VERIFY_IP',${limitKey('OFFER_INTENT_VERIFY_IP',requestRateLimitKey(req))},3600,30,${nowIso})`;
    if (allowed[0]?.allowed !== true) return locked(res);

    const rows = await sql`SELECT c.challenge_id,c.lead_id,c.code_hash,c.attempts,c.state,c.expires_at,c.created_at FROM guest_intent_challenge c JOIN guest_intent_lead l ON l.lead_id=c.lead_id WHERE l.phone_normalized=${phone} ORDER BY c.created_at DESC LIMIT 1`;
    const c = rows[0];
    if (!c) return invalid(res);
    if (String(c.state) === 'REVOKED' || Number(c.attempts) >= MAX_ATTEMPTS) return locked(res);
    if (String(c.state) !== 'OPEN' || new Date(c.expires_at).getTime() <= now) return invalid(res);

    if (sha(code) !== String(c.code_hash)) {
      const u = await sql`UPDATE guest_intent_challenge SET attempts=attempts+1,state=CASE WHEN attempts+1>=${MAX_ATTEMPTS} THEN 'REVOKED' ELSE state END WHERE challenge_id=${String(c.challenge_id)} RETURNING attempts,state`;
      return Number(u[0]?.attempts) >= MAX_ATTEMPTS || String(u[0]?.state) === 'REVOKED' ? locked(res) : invalid(res);
    }
    const used = await sql`UPDATE guest_intent_challenge SET state='USED' WHERE challenge_id=${String(c.challenge_id)} AND state='OPEN' RETURNING challenge_id`;
    if (!used[0]) return invalid(res);
    await sql`UPDATE guest_intent_lead SET verified_at=${nowIso} WHERE lead_id=${String(c.lead_id)}`;
    // Only answers saved up to the moment this code was sent are confirmed by it; a later answer needs its own code.
    await sql`UPDATE offer_intent_response SET verified_at=${nowIso} WHERE lead_id=${String(c.lead_id)} AND updated_at<=${new Date(c.created_at).toISOString()}::timestamptz`;
    return res.status(200).json({ ok: true, verified: true });
  } catch (error) {
    console.error('Offer intent verify failed', { name: error?.name, code: error?.code });
    return res.status(503).json({ ok: false, error: 'OFFER_INTENT_VERIFY_FAILED' });
  }
}
