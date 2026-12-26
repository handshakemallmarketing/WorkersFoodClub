import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { requireApplicationAuth } from '../lib/application-auth.js';
import { createMemberChallengeDelivery } from '../lib/member-auth-challenge-delivery.js';
import { requestRateLimitKey } from '../lib/enrollment-verification.js';
import { GENERIC_REPLY, writesEnabled, validateGuestAnswer, validateOfferId, validateQuantity } from '../lib/offer-intent-policy.js';
import { openSql, sha, limitKey } from '../lib/offer-intent-db.js';

const PREVIEW_PARTICIPANT_ID = 'preview:member:001';
const OPEN_STATUSES = new Set(['OPEN', 'COMING_SOON']);

/** POST /api/offer-intent: "I'd want this". Non-commitment evidence only; never creates demand. */
export default async function handler(req, res, options = {}) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' }); }
  const env = options.env || process.env;
  if (!writesEnabled(env)) return res.status(403).json({ ok: false, error: 'OFFER_INTENT_DISABLED_IN_PRODUCTION' });
  res.setHeader('Cache-Control', 'no-store');
  const isMember = Boolean(req.headers?.authorization);

  let answer, principal = null;
  try {
    if (isMember) {
      principal = await (options.requireAuth || requireApplicationAuth)(req, res, 'member:engagement.survey', PREVIEW_PARTICIPANT_ID, options);
      if (!principal) return;
      answer = { offerId: validateOfferId(req.body?.offerId), quantity: validateQuantity(req.body?.quantity) };
    } else {
      answer = validateGuestAnswer(req.body, env);
    }
  } catch (e) {
    return res.status(400).json({ ok: false, error: String(e?.code || 'REQUEST_INVALID') });
  }

  try {
    const sql = await openSql(options, env);
    const now = options.now ?? Date.now(), nowIso = new Date(now).toISOString();

    if (!isMember) {
      const ip = requestRateLimitKey(req);
      const ipLimit = await sql`SELECT allowed FROM record_offer_intent_rate_limit(${`rl:${randomUUID()}`},'OFFER_INTENT_IP',${limitKey('OFFER_INTENT_IP',ip)},3600,30,${nowIso})`;
      const phoneLimit = await sql`SELECT allowed FROM record_offer_intent_rate_limit(${`rl:${randomUUID()}`},'OFFER_INTENT_PHONE',${limitKey('OFFER_INTENT_PHONE',answer.phoneNormalized)},900,5,${nowIso})`;
      if (ipLimit[0]?.allowed !== true || phoneLimit[0]?.allowed !== true) return res.status(200).json(GENERIC_REPLY);
    }

    const offer = await sql`SELECT status FROM preview_member_offer WHERE offer_id=${answer.offerId} LIMIT 1`;
    if (!offer[0] || !OPEN_STATUSES.has(String(offer[0].status))) return res.status(409).json({ ok: false, error: 'OFFER_NOT_OPEN' });

    const responseId = `intent:${randomBytes(12).toString('hex')}`;
    if (isMember) {
      await sql`INSERT INTO offer_intent_response(response_id,offer_id,participant_id,quantity,updated_at) VALUES(${responseId},${answer.offerId},${principal.actorId},${answer.quantity},${nowIso}) ON CONFLICT (offer_id,participant_id) DO UPDATE SET quantity=EXCLUDED.quantity,updated_at=EXCLUDED.updated_at`;
      return res.status(200).json({ ok: true, saved: true });
    }

    const lead = await sql`INSERT INTO guest_intent_lead(lead_id,phone_normalized,name,created_at,last_seen_at) VALUES(${`lead:${randomBytes(12).toString('hex')}`},${answer.phoneNormalized},${answer.name},${nowIso},${nowIso}) ON CONFLICT (phone_normalized) DO UPDATE SET name=CASE WHEN guest_intent_lead.verified_at IS NULL THEN EXCLUDED.name ELSE guest_intent_lead.name END,last_seen_at=EXCLUDED.last_seen_at RETURNING lead_id,verified_at`;
    const leadId = String(lead[0].lead_id);
    await sql`INSERT INTO offer_intent_response(response_id,offer_id,lead_id,quantity,updated_at) VALUES(${responseId},${answer.offerId},${leadId},${answer.quantity},${nowIso}) ON CONFLICT (offer_id,lead_id) DO UPDATE SET quantity=EXCLUDED.quantity,updated_at=EXCLUDED.updated_at,verified_at=NULL`;

    // Every guest save sends a fresh code: knowing a phone number is not proof of owning it, and an answer
    // only counts as verified once the code for it is entered (see offer-intent-verify.js).
    const code = options.code !== undefined ? String(options.code) : String(randomInt(100000, 1000000));
    const expiresAt = new Date(now + 10 * 60 * 1000).toISOString();
    await sql`UPDATE guest_intent_challenge SET state='REVOKED' WHERE lead_id=${leadId} AND state='OPEN'`;
    await sql`INSERT INTO guest_intent_challenge(challenge_id,lead_id,code_hash,expires_at,created_at) VALUES(${`guest-challenge:${randomBytes(16).toString('hex')}`},${leadId},${sha(code)},${expiresAt},${nowIso})`;
    try {
      const deliver = options.deliverChallenge || createMemberChallengeDelivery({ sql, env, fetchImpl: options.fetchImpl || fetch });
      await deliver({ channel: 'PHONE', destination: answer.phoneNormalized, code });
    } catch (deliveryError) {
      console.error('Offer intent code delivery failed', { code: deliveryError?.code });
    }
    return res.status(200).json(GENERIC_REPLY);
  } catch (error) {
    console.error('Offer intent save failed', { name: error?.name, code: error?.code });
    return res.status(503).json({ ok: false, error: 'OFFER_INTENT_SAVE_FAILED' });
  }
}
