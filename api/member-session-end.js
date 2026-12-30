import { createHash } from 'node:crypto';
const sha = (v) => createHash('sha256').update(String(v)).digest('hex');
/** Ends the presented WFC member session (sign-out). Always allowed, whatever the production access gate says: ending a session is fail-safe.
 *  Idempotent; answers the same for a live, an already-ended and an unknown token, so it is no oracle. Employee sessions are not touched. */
export default async function handler(req, res, options = {}) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ ok: false, error: 'METHOD_NOT_ALLOWED' }); }
  const env = options.env || process.env;
  const m = /^Bearer (wfc_.+)$/.exec(String(req.headers?.authorization || ''));
  if (!m) return res.status(401).json({ ok: false, error: 'MEMBER_SESSION_REQUIRED' });
  try {
    let sql = options.sql;
    if (!sql) { if (!env.DATABASE_URL) return res.status(503).json({ ok: false, error: 'DATABASE_URL_MISSING' }); const { neon } = await import('@wfc/db'); sql = neon(env.DATABASE_URL, { fetchOptions: { signal: AbortSignal.timeout(4000) } }); }
    await sql`UPDATE member_session SET state='REVOKED', revoked_at=now() WHERE session_id=${`member-session:${sha(m[1].trim())}`} AND state='ACTIVE'`;
    return res.status(200).json({ ok: true });
  } catch (error) { console.error('Member sign-out failed', { name: error?.name, code: error?.code }); return res.status(503).json({ ok: false, error: 'MEMBER_SESSION_END_FAILED' }); }
}
