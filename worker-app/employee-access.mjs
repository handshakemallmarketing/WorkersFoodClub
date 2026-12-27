// Club administration = EMPLOYEE authority, on its own path, independent of membership.
//
//   POST /api/club-employee-session   presents the canonical employee credentials of the person:
//        production-class environments: OIDC bearer token + X-Employee-Session (the signed employee session minted by /api/employee-session,
//                                       which already enforced the fresh step-up) -> identity binding -> authority grant -> employee_session
//        preview/test environments:     the existing preview API token (lib/preview-api-auth.js), exactly as the main API accepts it
//   -> Set-Cookie emp_session (HttpOnly, Secure, SameSite=Lax) bound to the employee session actually presented.
//
// On EVERY club request that carries emp_session, the same canonical checks are re-run per exact scope (revocation, expiry, binding, grant
// window, scope, no target-scoped grant). The result is handed to the worker in an HMAC-signed internal header that the host strips from
// incoming requests first. The member `session` cookie is never consulted here, and this cookie is never consulted for member features:
// privileges do not transfer between the two paths. Nothing here creates a membership, a grant or a permission model of its own.
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { appEnvironment } from '../lib/app-environment.js';
import { resolveApplicationPrincipal } from '../lib/application-principal-binding.js';
import { signEmployeeSessionToken, verifyEmployeeSessionTokenShape, extractEmployeeSessionToken } from '../lib/employee-session.js';
import { requireProductionApplicationAccess } from '../lib/production-access-policy.js';
import { verifyPreviewApiToken } from '../lib/preview-api-auth.js';
import { verifyProductionOidcRequest } from '../lib/production-oidc-auth.js';

/** Route -> canonical operator scope (the existing scope names in lib/operator-tiers.js). Documented in docs/consolidation/FEATURE_REGISTER.md. */
export const CLUB_SCOPES = Object.freeze({
  catalog: 'operator:catalog.manage',     // price list, items, votes view, images, CSV import/export
  broadcast: 'operator:broadcast.manage', // announcements (and their email), events
  support: 'operator:support.manage',     // members list, account disable/enable, login history, session revocation, audit log
});
const ALL = Object.values(CLUB_SCOPES);
const COOKIE = 'emp_session';
const MAX_MS = 20 * 60 * 1000; // never outlives the 20-minute employee session lifetime
const sha = (v) => createHash('sha256').update(String(v)).digest('hex');
const rnd = () => randomBytes(32).toString('base64url');
const mac = (key, v) => createHmac('sha256', key).update(v).digest('base64url');
const eq = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

export function createEmployeeAccess({ pool, env, mode, verifyOidc, now = () => Date.now() }) {
  const m = mode || (appEnvironment(env) === 'production' ? 'canonical' : 'preview');
  if (m === 'preview' && appEnvironment(env) === 'production') throw new Error('preview employee authentication is not available in production');
  const key = randomBytes(32); // per-process: the internal header cannot be forged or replayed across restarts
  const oidc = verifyOidc || ((req) => verifyProductionOidcRequest(req, undefined, undefined, { env }));

  /** Scopes (of the club ones) that this exact presentation of credentials is authorized for, re-evaluated now. */
  async function scopesFor(identity) {
    const granted = [];
    if (m === 'canonical' && !requireProductionApplicationAccess(env).ok) return { actorId: null, scopes: [] };
    if (m === 'preview') {
      for (const s of ALL) if (identity.previewScopes.includes(s) && now() < identity.expiresAt) granted.push(s);
      return { actorId: identity.actorId, scopes: granted };
    }
    const secret = env.EMPLOYEE_SESSION_SECRET;
    const token = signEmployeeSessionToken(secret, identity.employeeSessionId);
    let actorId = null;
    for (const s of ALL) {
      const r = await resolveApplicationPrincipal({ issuer: identity.issuer, subject: identity.subject }, s, { employeeSessionToken: token, databaseUrl: env.DATABASE_URL, employeeSessionSecret: secret });
      if (r.ok && r.principal.actorId === identity.actorId && r.principal.employeeSessionId === identity.employeeSessionId) { granted.push(s); actorId = r.principal.actorId; }
    }
    return { actorId, scopes: granted };
  }

  async function enter(req, res, { origin }) {
    const send = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }); res.end(JSON.stringify(body)); };
    if (req.method !== 'POST') return send(405, { error: 'METHOD_NOT_ALLOWED' }, { allow: 'POST' });
    if (req.headers.origin !== origin) return send(403, { error: 'Forbidden' });
    let identity;
    if (m === 'preview') {
      const claims = [];
      let denied = 401;
      for (const s of ALL) { const r = verifyPreviewApiToken(req, s, now()); if (r.ok) claims.push(r.principal); else if (r.status === 403) denied = 403; }
      const ownerTok = verifyPreviewApiToken(req, 'authority:owner', now()); // an Owner-scoped preview token covers every club area, like the canonical owner action
      if (ownerTok.ok) claims.push({ ...ownerTok.principal, scopes: [...ownerTok.principal.scopes, ...ALL] });
      if (!claims.length) return send(denied, { error: denied === 403 ? 'EMPLOYEE_AUTHORITY_REQUIRED' : 'EMPLOYEE_AUTHENTICATION_REQUIRED' });
      const c = claims[0];
      identity = { actorId: c.actorId, subject: c.subject, previewScopes: claims.length ? ALL.filter((s) => claims.some((p) => p.scopes.includes(s))) : [], expiresAt: c.expiresAt * 1000 };
    } else {
      // the same production-access gate the employee-session endpoint applies: nothing is enabled until the exact-release authorization exists
      const access = requireProductionApplicationAccess(env);
      if (!access.ok) return send(access.status, { error: access.error });
      const sessionToken = extractEmployeeSessionToken(req);
      const sessionId = verifyEmployeeSessionTokenShape(env.EMPLOYEE_SESSION_SECRET, sessionToken);
      if (!sessionId) return send(401, { error: 'EMPLOYEE_SESSION_REQUIRED' });
      const v = await oidc(req);
      if (!v || !v.ok) return send(401, { error: 'EMPLOYEE_AUTHENTICATION_REQUIRED' });
      const probe = { issuer: v.principal.issuer, subject: v.principal.subject, employeeSessionId: sessionId, actorId: null };
      // find the participant this employee session belongs to by resolving once per scope; resolve fails closed when anything is wrong
      let actor = null;
      for (const s of ALL) { const r = await resolveApplicationPrincipal({ issuer: probe.issuer, subject: probe.subject }, s, { employeeSessionToken: sessionToken, databaseUrl: env.DATABASE_URL, employeeSessionSecret: env.EMPLOYEE_SESSION_SECRET }); if (r.ok && r.principal.employeeSessionId === sessionId) { actor = r.principal.actorId; break; } }
      if (!actor) return send(403, { error: 'EMPLOYEE_AUTHORITY_REQUIRED' });
      identity = { ...probe, actorId: actor, expiresAt: now() + MAX_MS };
    }
    const evaluated = await scopesFor(identity);
    if (!evaluated.scopes.length) return send(403, { error: 'EMPLOYEE_AUTHORITY_REQUIRED' });
    const expires = Math.min(identity.expiresAt, now() + MAX_MS);
    const token = rnd();
    await pool.query(`INSERT INTO club.employee_access (token_hash,mode,actor_id,issuer,subject,employee_session_id,preview_scopes,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [sha(token), m, identity.actorId, identity.issuer || null, identity.subject, identity.employeeSessionId || null, identity.previewScopes || null, expires]);
    await pool.query(`DELETE FROM club.employee_access WHERE expires_at < $1`, [now()]);
    return send(200, { ok: true, scopes: evaluated.scopes }, { 'set-cookie': `${COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${Math.max(1, Math.floor((expires - now()) / 1000))}` });
  }

  async function leave(req, res, { origin }) {
    res.setHeader('cache-control', 'no-store');
    if (req.method !== 'POST' || req.headers.origin !== origin) { res.writeHead(403); return res.end('{}'); }
    const c = /(?:^|;\s*)emp_session=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '');
    if (c) await pool.query('DELETE FROM club.employee_access WHERE token_hash=$1', [sha(c[1])]);
    res.writeHead(200, { 'content-type': 'application/json', 'set-cookie': `${COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0` });
    res.end('{"ok":true}');
  }

  /** Per request: strips any client-supplied internal header, then (only if emp_session is presented) re-authorizes and sets a fresh signed one. */
  async function annotate(req) {
    delete req.headers['x-club-employee'];
    const c = /(?:^|;\s*)emp_session=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '');
    if (!c) return;
    const row = (await pool.query('SELECT * FROM club.employee_access WHERE token_hash=$1', [sha(c[1])])).rows[0];
    if (!row) return;
    if (Number(row.expires_at) <= now() || row.mode !== m) { await pool.query('DELETE FROM club.employee_access WHERE token_hash=$1', [row.token_hash]); return; }
    const r = await scopesFor({ actorId: row.actor_id, issuer: row.issuer, subject: row.subject, employeeSessionId: row.employee_session_id, previewScopes: row.preview_scopes || [], expiresAt: Number(row.expires_at) });
    if (!r.scopes.length) { await pool.query('DELETE FROM club.employee_access WHERE token_hash=$1', [row.token_hash]); return; }
    const payload = Buffer.from(JSON.stringify({ a: row.actor_id, s: r.scopes, x: now() + 30_000 })).toString('base64url');
    req.headers['x-club-employee'] = `${payload}.${mac(key, payload)}`;
  }

  /** Verified actor for ONE exact scope on this request (after annotate), or null. Used by host-side pages that are not part of the generated worker. */
  async function authorize(req, scope) {
    const h = req.headers['x-club-employee'];
    return h && globalThis.__clubEmployee ? globalThis.__clubEmployee(h, scope) : null;
  }

  /** Re-runs the canonical check from the stored binding right now (used inside a transaction, immediately before a state change). */
  async function fresh(req, scope) {
    const c = /(?:^|;\s*)emp_session=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '');
    if (!c) return null;
    const row = (await pool.query('SELECT * FROM club.employee_access WHERE token_hash=$1', [sha(c[1])])).rows[0];
    if (!row || Number(row.expires_at) <= now() || row.mode !== m) return null;
    const r = await scopesFor({ actorId: row.actor_id, issuer: row.issuer, subject: row.subject, employeeSessionId: row.employee_session_id, previewScopes: row.preview_scopes || [], expiresAt: Number(row.expires_at) });
    return r.scopes.includes(scope) ? { actor: row.actor_id } : null;
  }

  /** Installed once on globalThis for the generated worker (see adminFor in worker.mjs). */
  function install() {
    globalThis.__clubEmployee = async (header, scope) => {
      const [payload, sig] = String(header).split('.');
      if (!payload || !sig || !eq(sig, mac(key, payload))) return null;
      let c; try { c = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
      if (!c || now() > c.x || !Array.isArray(c.s) || !c.s.includes(scope)) return null;
      return { id: null, email: 'employee:' + c.a, name: 'Employee', is_admin: 1, employee: true, actor: c.a };
    };
    // Owner / self protection for account suspension: a club account linked to a participant holding authority:owner, or the actor's own account
    globalThis.__clubProtected = async (targetUserId, actor) => {
      const r = await pool.query(
        `SELECT x.canonical_membership_id, m.participant_id,
                EXISTS (SELECT 1 FROM public.application_authority_grant g WHERE g.actor_id = m.participant_id AND 'authority:owner' = ANY(g.actions) AND g.revoked_at IS NULL AND g.valid_from <= now() AND (g.valid_until IS NULL OR g.valid_until > now())) AS owner
           FROM club.identity_crosswalk x JOIN public.application_membership m ON m.membership_id = x.canonical_membership_id
          WHERE x.account_id = $1 AND x.state = 'CONFIRMED'`, [targetUserId]);
      return r.rows.some((row) => row.owner || row.participant_id === actor.actor);
    };
  }
  return { mode: m, enter, leave, annotate, authorize, fresh, install, COOKIE };
}
