// WFC-CONS-006 E1: employee-only read of a prospect's identity/permission classification, and withdrawal of consent.
// Authorization is the existing canonical boundary (requireApplicationAuth, scope operator:support.manage), the same one
// api/backoffice.js uses: live grants, live employee session, production-access gate, preview-token verifier outside production.
// A member session, a guest, or a catalog-only operator is refused before any prospect data is read.
// There is deliberately NO endpoint that grants consent, verifies a contact or links a household: those need the E2 crosswalk
// and a named owner for link confirmation. Responses carry no name, phone or other contact data.
import { requireApplicationAuth } from '../lib/application-auth.js';
import { SUPPORT_SCOPE, ID_PATTERN } from '../lib/backoffice.js';
import { OPERATOR_ADMIN_ACTOR_ID } from '../lib/operator-tiers.js';
import { evaluateProspect, withdraw } from '../lib/prospect-identity-db.js';

const PURPOSES = new Set(['followup', 'marketing']);
const CHANNELS = new Set(['whatsapp', 'sms', 'call']);
const REQUEST_ID = /^[A-Za-z0-9:_-]{1,128}$/;
const fail = (res, status, error) => { res.setHeader('Cache-Control', 'no-store'); return res.status(status).json({ ok: false, error }); };
const KNOWN = { PROSPECT_NOT_FOUND: 404, PURPOSE_INVALID: 400, IDEMPOTENCY_CONFLICT: 409, IDEMPOTENCY_KEY_REQUIRED: 400, ACTOR_REQUIRED: 400 };

export default async function handler(req, res, options = {}) {
  if (req.method !== 'GET' && req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return fail(res, 405, 'METHOD_NOT_ALLOWED'); }
  const principal = await requireApplicationAuth(req, res, SUPPORT_SCOPE, [OPERATOR_ADMIN_ACTOR_ID], options);
  if (!principal) return null;   // the boundary already answered 401/403/503

  let sql = options.sql;
  try {
    if (!sql) {
      const cs = options.databaseUrl || process.env.DATABASE_URL;
      if (!cs) return fail(res, 503, 'DATABASE_URL_MISSING');
      const { neon } = await import('@wfc/db');
      sql = neon(cs, { fetchOptions: { signal: AbortSignal.timeout(5000) } });
    }
    res.setHeader('Cache-Control', 'no-store');
    const actor = `employee:${String(principal.actorId || principal.participantId || '').slice(0, 150)}`;

    if (req.method === 'GET') {
      const q = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
      const prospectId = String(q.prospectId || '');
      if (!ID_PATTERN.test(prospectId)) return fail(res, 400, 'PROSPECT_ID_INVALID');
      const purpose = q.purpose == null || q.purpose === '' ? null : String(q.purpose);
      const channel = q.channel == null || q.channel === '' ? null : String(q.channel);
      if ((purpose && !PURPOSES.has(purpose)) || (channel && !CHANNELS.has(channel)) || (!purpose) !== (!channel)) return fail(res, 400, 'PURPOSE_OR_CHANNEL_INVALID');
      const out = await evaluateProspect(sql, { prospectId, purpose: purpose ?? 'followup', channel: channel ?? 'whatsapp', readerAuthorized: true });
      if (!out) return fail(res, 404, 'PROSPECT_NOT_FOUND');
      const body = { ok: true, prospectId: out.prospectId, state: out.state, relationship: out.relationship };
      if (purpose) body.permission = out.permission;
      return res.status(200).json(body);
    }

    const b = req.body && typeof req.body === 'object' ? req.body : {};
    if (b.action !== 'withdraw') return fail(res, 400, 'ACTION_UNKNOWN');
    const prospectId = String(b.prospectId || '');
    if (!ID_PATTERN.test(prospectId)) return fail(res, 400, 'PROSPECT_ID_INVALID');
    if (!['followup', 'marketing', 'all'].includes(b.purpose)) return fail(res, 400, 'PURPOSE_INVALID');
    if (!REQUEST_ID.test(String(b.requestId || ''))) return fail(res, 400, 'REQUEST_ID_REQUIRED');
    const r = await withdraw(sql, { prospectId, purpose: b.purpose, idempotencyKey: `api:${b.requestId}`, actor });
    return res.status(200).json({ ok: true, created: r.created });
  } catch (error) {
    const code = Object.keys(KNOWN).find((k) => String(error?.message || '').startsWith(k));
    if (code) return fail(res, KNOWN[code], code);
    console.error('Prospect identity request failed', { name: error?.name, code: error?.code, message: String(error?.message || '').slice(0, 200) });
    return fail(res, 503, 'PROSPECT_IDENTITY_FAILED');
  }
}
