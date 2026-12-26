import { requireApplicationAuth } from '../lib/application-auth.js';
import { FULFILLMENT_CAPABLE_OPERATORS } from '../lib/operator-tiers.js';
import { openSql } from '../lib/offer-intent-db.js';

/** GET /api/offer-intent-summary (operator). Counts only: no names or phone numbers leave this endpoint. */
export default async function handler(req, res, options = {}) {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' }); }
  const env = options.env || process.env;
  const principal = await (options.requireAuth || requireApplicationAuth)(req, res, 'operator:fulfillment.manage', FULFILLMENT_CAPABLE_OPERATORS, options);
  if (!principal) return;
  try {
    const sql = await openSql(options, env);
    // A verified guest whose phone now belongs to a membership counts as a member (matched here, never shown).
    const rows = await sql`
      SELECT o.offer_id,o.name,o.status,COALESCE(sum(r.quantity) FILTER (WHERE r.participant_id IS NOT NULL OR r.verified_at IS NOT NULL),0)::numeric AS verified_quantity,
        COALESCE((SELECT sum(v.views) FROM offer_view_daily v WHERE v.offer_id=o.offer_id),0)::int AS views,
        count(*) FILTER (WHERE r.lead_id IS NOT NULL AND r.verified_at IS NULL)::int AS guest_unverified,
        count(*) FILTER (WHERE r.lead_id IS NOT NULL AND r.verified_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM membership_application a WHERE a.phone=l.phone_normalized AND a.resulting_membership_id IS NOT NULL))::int AS guest_verified,
        count(*) FILTER (WHERE r.participant_id IS NOT NULL OR (r.verified_at IS NOT NULL AND EXISTS (SELECT 1 FROM membership_application a WHERE a.phone=l.phone_normalized AND a.resulting_membership_id IS NOT NULL)))::int AS member,
        (SELECT count(*) FROM preview_member_commitment c WHERE c.offer_id=o.offer_id AND c.state='OPEN')::int AS commitments,
        (SELECT count(*) FROM preview_member_commitment c WHERE c.offer_id=o.offer_id AND c.state='OPEN' AND c.qualification_state IN ('DEMAND_QUALIFIED','CURRENT_BATCH_RESCHEDULE','PRORATED_FULFILLMENT','FULLY_PAID'))::int AS qualified_commitments
      FROM preview_member_offer o
      LEFT JOIN offer_intent_response r ON r.offer_id=o.offer_id
      LEFT JOIN guest_intent_lead l ON l.lead_id=r.lead_id
      GROUP BY o.offer_id,o.name,o.status,o.sort_order ORDER BY (o.status='COMING_SOON') DESC, count(*) FILTER (WHERE r.participant_id IS NOT NULL OR r.verified_at IS NOT NULL) DESC, o.sort_order ASC`;
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ ok: true, offers: rows.map(r => ({
      offerId: String(r.offer_id), name: String(r.name), status: String(r.status), views: Number(r.views), verifiedQuantity: Number(r.verified_quantity ?? 0),
      taps: { guestUnverified: Number(r.guest_unverified), guestVerified: Number(r.guest_verified), member: Number(r.member) },
      commitments: Number(r.commitments), qualifiedCommitments: Number(r.qualified_commitments)
    })) });
  } catch (error) {
    console.error('Offer intent summary failed', { name: error?.name, code: error?.code });
    return res.status(503).json({ ok: false, error: 'OFFER_INTENT_SUMMARY_FAILED' });
  }
}
