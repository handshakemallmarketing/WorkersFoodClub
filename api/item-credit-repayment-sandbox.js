import { appEnvironment } from '../lib/app-environment.js';
import { createHash } from 'node:crypto';

const RAILS = ['MOBILE_MONEY', 'BANK_TRANSFER', 'CAGD_PAYROLL'];
const sha = (v) => createHash('sha256').update(String(v)).digest('hex');

/**
 * Preview-only stand-in for the missing provider step: records reconciled repayment evidence for the caller's own
 * receivable (obligation derived in the database, never taken from the request). It allocates nothing; the repayment
 * endpoint does that as a separate step. No real funds move and it cannot run outside preview.
 */
export default async function handler(req, res, options = {}) {
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' }); }
  const env = options.env || process.env;
  if (appEnvironment(env) !== 'preview') return res.status(403).json({ ok: false, error: 'SANDBOX_REPAYMENT_REQUIRES_PREVIEW' });
  const token = /^Bearer (wfc_\S+)$/i.exec(String(req.headers?.authorization || ''))?.[1];
  if (!token) return res.status(401).json({ ok: false, error: 'MEMBER_SESSION_REQUIRED' });
  const receivableId = typeof req.body?.receivableId === 'string' ? req.body.receivableId.trim() : '';
  const amountMinor = Number(req.body?.amountMinor);
  const rail = req.body?.rail == null || req.body.rail === '' ? 'MOBILE_MONEY' : req.body.rail;
  const requestId = typeof req.headers?.['x-request-id'] === 'string' ? req.headers['x-request-id'].trim() : '';
  if (!receivableId || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) return res.status(400).json({ ok: false, error: 'REPAYMENT_EVIDENCE_FIELDS_INVALID' });
  if (!RAILS.includes(rail)) return res.status(400).json({ ok: false, error: 'PAYMENT_RAIL_INVALID' });
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) return res.status(400).json({ ok: false, error: 'REQUEST_ID_REQUIRED' });
  const cs = options.databaseUrl || env.DATABASE_URL;
  if (!cs && !options.sql) return res.status(503).json({ ok: false, error: 'DATABASE_URL_MISSING' });
  try {
    let sql = options.sql;
    if (!sql) { const { neon } = await import('@wfc/db'); sql = neon(cs, { fetchOptions: { signal: AbortSignal.timeout(5000) } }); }
    const nowIso = new Date(options.now ?? Date.now()).toISOString();
    // Authorize and record in one statement; a concurrent revocation serializes on the session row.
    const rows = await sql`WITH active_session AS MATERIALIZED (SELECT membership_id FROM member_session
      WHERE session_id=${`member-session:${sha(token)}`} AND state='ACTIVE' AND revoked_at IS NULL AND expires_at > ${nowIso}::timestamptz FOR UPDATE)
      SELECT e.evidence_id, e.created FROM active_session s
      LEFT JOIN LATERAL record_credit_repayment_evidence(s.membership_id, ${receivableId}, ${rail}, ${amountMinor}, ${requestId}) e ON true`;
    if (!rows[0]) return res.status(401).json({ ok: false, error: 'MEMBER_SESSION_INVALID' });
    if (!rows[0].evidence_id) return res.status(404).json({ ok: false, error: 'RECEIVABLE_NOT_FOUND' });
    return res.status(rows[0].created ? 201 : 200).json({ ok: true, evidenceId: rows[0].evidence_id, created: rows[0].created });
  } catch (e) {
    console.error('Sandbox repayment evidence failed', { message: e?.message });
    return res.status(/different content/.test(String(e?.message)) ? 409 : 503).json({ ok: false, error: /different content/.test(String(e?.message)) ? 'REQUEST_ID_REUSED' : 'REPAYMENT_EVIDENCE_FAILED' });
  }
}
