// One identity: the main application's member session is the only way a member gets into the club pages.
//   POST /api/club-session   Authorization: Bearer wfc_<member session token>   ->  Set-Cookie: session=...
// The canonical `member_session` row decides who the person is (membership_id) and whether they may enter (membership ACTIVE, standing ACTIVE or GRACE).
// The club account is created or found through `identity_crosswalk` by membership id, never by name or by an unverified email.
import { createHash, randomBytes } from 'node:crypto';

const SHA_HEX = (v) => createHash('sha256').update(String(v)).digest('hex');
const SHA_B64 = (v) => createHash('sha256').update(String(v)).digest('base64'); // the Worker's own sha(): standard base64 of SHA-256
const SYSTEM_REVIEWER = 'system:member-session';
const rnd = (n = 32) => randomBytes(n).toString('base64url');

export async function canonicalMember(pool, token) {
  if (typeof token !== 'string' || !token.startsWith('wfc_')) return { ok: false, status: 401, error: 'MEMBER_SESSION_INVALID' };
  const rows = (await pool.query(
    `SELECT s.membership_id, s.expires_at, s.state, s.revoked_at, m.state AS membership_state, m.standing
       FROM public.member_session s JOIN public.application_membership m ON m.membership_id = s.membership_id
      WHERE s.session_id = $1`, [`member-session:${SHA_HEX(token)}`])).rows;
  if (rows.length !== 1) return { ok: false, status: 401, error: 'MEMBER_SESSION_INVALID' };
  const r = rows[0];
  if (r.state !== 'ACTIVE' || r.revoked_at || new Date(r.expires_at).getTime() <= Date.now()) return { ok: false, status: 401, error: 'MEMBER_SESSION_EXPIRED' };
  if (r.membership_state !== 'ACTIVE' || !['ACTIVE', 'GRACE'].includes(String(r.standing))) return { ok: false, status: 403, error: 'MEMBERSHIP_NOT_ACTIVE' };
  return { ok: true, sessionId: `member-session:${SHA_HEX(token)}`, membershipId: r.membership_id, expiresAt: new Date(r.expires_at).getTime() };
}

async function accountFor(c, membershipId) {
  const linked = (await c.query(
    `SELECT u.id, u.disabled FROM club.identity_crosswalk x JOIN club.users u ON u.id = x.account_id
      WHERE x.canonical_membership_id = $1 AND x.state = 'CONFIRMED'`, [membershipId])).rows;
  if (linked.length > 1) return { error: 'CLUB_ACCOUNT_AMBIGUOUS', status: 409 };
  if (linked.length === 1) return { id: linked[0].id, disabled: linked[0].disabled };
  const app = (await c.query(
    `SELECT full_name, lower(email) AS email, verified_at FROM public.membership_application
      WHERE resulting_membership_id = $1 ORDER BY submitted_at DESC LIMIT 1`, [membershipId])).rows[0] || {};
  const email = app.email && app.verified_at ? app.email : null;
  // an existing club account with the same email is a PROPOSED match at best: a person must confirm it, so do not take it over and do not shadow it
  if (email && (await c.query('SELECT 1 FROM club.users WHERE lower(email) = $1', [email])).rowCount) return { error: 'CLUB_ACCOUNT_REVIEW_REQUIRED', status: 409 };
  const login = email || `member-${SHA_HEX(membershipId).slice(0, 20)}@members.invalid`;
  // no usable password: this account can only be entered through the member session
  const id = (await c.query(
    `INSERT INTO club.users (name,email,party_size,pw_hash,pw_salt,email_verified,unsub_key)
     VALUES ($1,$2,1,$3,$4,$5,$6) RETURNING id`,
    [(app.full_name || 'Member').slice(0, 100), login, '!' + rnd(), randomBytes(16).toString('base64'), email ? 1 : 0, rnd(16)])).rows[0].id;
  await c.query(
    `INSERT INTO club.identity_crosswalk (account_id,state,canonical_membership_id,reason,reviewed_by,reviewed_at)
     VALUES ($1,'CONFIRMED',$2,'created from an authenticated canonical member session',$3,now())`, [id, membershipId, SYSTEM_REVIEWER]);
  return { id, disabled: 0 };
}

/** Handles POST /api/club-session. Never returns the membership id or any canonical detail to the browser. */
export async function clubSession(pool, req, res, { origin }) {
  const send = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }); res.end(JSON.stringify(body)); };
  if (req.method !== 'POST') return send(405, { error: 'METHOD_NOT_ALLOWED' }, { allow: 'POST' });
  if (req.headers.origin !== origin) return send(403, { error: 'Forbidden' });
  const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || ''));
  const member = await canonicalMember(pool, m && m[1].trim());
  if (!member.ok) return send(member.status, { error: member.error });
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 7))', [member.membershipId]);
    // Re-read the member session inside this transaction and hold it: a revocation (UPDATE) of the same row waits for this commit and its follow-up DELETE then removes
    // what we insert; a revocation that already committed is seen here. Either way a revoked member session never ends up with a live club session.
    const live = (await c.query(
      `SELECT 1 FROM public.member_session WHERE session_id = $1 AND state = 'ACTIVE' AND revoked_at IS NULL AND expires_at > now() FOR SHARE`, [member.sessionId])).rowCount;
    if (!live) { await c.query('ROLLBACK'); return send(401, { error: 'MEMBER_SESSION_EXPIRED' }); }
    const acct = await accountFor(c, member.membershipId);
    if (acct.error) { await c.query('ROLLBACK'); return send(acct.status, { error: acct.error }); }
    if (acct.disabled) { await c.query('ROLLBACK'); return send(403, { error: 'CLUB_ACCOUNT_DISABLED' }); }
    const token = rnd();
    // the club session never outlives the member session that opened it
    await c.query('INSERT INTO club.sessions (token_hash,user_id,expires_at,member_session_id) VALUES ($1,$2,$3,$4)', [SHA_B64(token).trim(), acct.id, member.expiresAt, member.sessionId]);
    await c.query('COMMIT');
    const maxAge = Math.max(1, Math.floor((member.expiresAt - Date.now()) / 1000));
    return send(200, { ok: true }, { 'set-cookie': `session=${token.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}` });
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    console.error('club session bridge failed', { code: e?.code, message: e?.message });
    return send(503, { error: 'CLUB_SESSION_FAILED' });
  } finally { c.release(); }
}

/**
 * Run before every club request. A club session is only as alive as the canonical state behind it:
 *  - opened from a member session: that member session must still be ACTIVE, unrevoked and unexpired;
 *  - linked to a membership (CONFIRMED crosswalk): the membership must still be ACTIVE with standing ACTIVE or GRACE.
 * A dead membership removes every club session of the account; a dead member session removes the club session it opened. Both happen before the request is served.
 */
export async function enforceMembership(pool, req) {
  const m = /(?:^|;\s*)session=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || '');
  if (!m) return;
  const row = (await pool.query(
    `SELECT s.user_id, s.member_session_id,
            ms.state AS ms_state, ms.revoked_at AS ms_revoked, ms.expires_at AS ms_expires,
            x.canonical_membership_id, mm.state AS m_state, mm.standing AS m_standing
       FROM club.sessions s
       LEFT JOIN public.member_session ms ON ms.session_id = s.member_session_id
       LEFT JOIN club.identity_crosswalk x ON x.account_id = s.user_id AND x.state = 'CONFIRMED'
       LEFT JOIN public.application_membership mm ON mm.membership_id = x.canonical_membership_id
      WHERE s.token_hash = $1`, [SHA_B64(m[1])])).rows[0];
  if (!row) return;
  const memberSessionDead = row.member_session_id && (!row.ms_state || row.ms_state !== 'ACTIVE' || row.ms_revoked || new Date(row.ms_expires).getTime() <= Date.now());
  const membershipDead = row.canonical_membership_id && (row.m_state !== 'ACTIVE' || !['ACTIVE', 'GRACE'].includes(String(row.m_standing)));
  // a confirmed link means canonical member sign-in is the only way in: a session not opened from a member session (legacy password era) does not survive
  const legacyOnConfirmed = row.canonical_membership_id && !row.member_session_id;
  if (membershipDead) await pool.query('DELETE FROM club.sessions WHERE user_id = $1', [row.user_id]);
  else if (legacyOnConfirmed) await pool.query('DELETE FROM club.sessions WHERE token_hash = $1', [SHA_B64(m[1])]);
  else if (memberSessionDead) await pool.query('DELETE FROM club.sessions WHERE token_hash = $1', [SHA_B64(m[1])]);
}

const CLEAR_COOKIE = 'session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0';
const cookieToken = (req) => { const m = /(?:^|;\s*)session=([A-Za-z0-9_-]+)/.exec(req.headers.cookie || ''); return m ? m[1] : null; };

/**
 * Ends the member session and the club session as one operation, from whichever side the person still holds:
 *  - the club cookie (survives page loads): its club session is removed and the member session that opened it is revoked;
 *  - the member bearer (page memory): that member session is revoked and every club session it opened is removed.
 * Idempotent and answers the same whatever existed, so it reveals nothing. Employee sessions are a different cookie and table and are never touched.
 */
export async function endMemberSessions(pool, req) {
  const cookie = cookieToken(req); const hash = cookie ? SHA_B64(cookie) : null;
  const row = hash ? (await pool.query('SELECT member_session_id FROM club.sessions WHERE token_hash = $1', [hash])).rows[0] : null;
  const m = /^Bearer (wfc_.+)$/.exec(String(req.headers.authorization || ''));
  const ids = new Set(); let removeCookieRow = false;
  if (m) {
    // A bearer names the member session being ended, and that is all it may end. The browser sends whatever cookie it holds at that moment, which after an
    // account switch can belong to a different member session: that one is left alone (its member session, its club session and its cookie).
    const sid = `member-session:${SHA_HEX(m[1].trim())}`; ids.add(sid);
    removeCookieRow = !!row && (row.member_session_id === sid || row.member_session_id == null);
  } else if (row) { if (row.member_session_id) ids.add(row.member_session_id); removeCookieRow = true; }
  const list = [...ids];
  if (list.length) await pool.query(`UPDATE public.member_session SET state = 'REVOKED', revoked_at = now() WHERE session_id = ANY($1) AND state = 'ACTIVE'`, [list]);
  if (removeCookieRow) await pool.query('DELETE FROM club.sessions WHERE token_hash = $1', [hash]);
  if (list.length) await pool.query('DELETE FROM club.sessions WHERE member_session_id = ANY($1)', [list]);
  // the browser's cookie is cleared when there was none, when it names no live club session, or when that session was just ended; never when it belongs to someone else
  return { clearCookie: !cookie || !row || removeCookieRow };
}

/** Handles POST /api/club-session-end. */
export async function clubSessionEnd(pool, req, res, { origin }) {
  const send = (status, body, headers = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...headers }); res.end(JSON.stringify(body)); };
  if (req.method !== 'POST') return send(405, { error: 'METHOD_NOT_ALLOWED' }, { allow: 'POST' });
  if (req.headers.origin !== origin) return send(403, { error: 'Forbidden' });
  let ended; try { ended = await endMemberSessions(pool, req); } catch (e) { console.error('club session end failed', { code: e?.code, message: e?.message }); return send(503, { error: 'CLUB_SESSION_END_FAILED' }); }
  return send(200, { ok: true }, ended.clearCookie ? { 'set-cookie': CLEAR_COOKIE } : {});
}

/**
 * Handles POST /api/club-session-check: does the club cookie this browser holds belong to the member session in the bearer? Answers only {ok, bound}: it sets no cookie and
 * returns no id. The client asks it after opening a club session and before it reports account pages as available, so the displayed state follows the server's view of the
 * cookie-backed identity, not the order in which responses happened to arrive.
 */
export async function clubSessionCheck(pool, req, res, { origin }) {
  const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...(status === 405 ? { allow: 'POST' } : {}) }); res.end(JSON.stringify(body)); };
  if (req.method !== 'POST') return send(405, { error: 'METHOD_NOT_ALLOWED' });
  if (req.headers.origin !== origin) return send(403, { error: 'Forbidden' });
  const m = /^Bearer (.+)$/.exec(String(req.headers.authorization || ''));
  let member; try { member = await canonicalMember(pool, m && m[1].trim()); } catch (e) { console.error('club session check failed', { code: e?.code }); return send(503, { error: 'CLUB_SESSION_FAILED' }); }
  if (!member.ok) return send(member.status, { error: member.error });
  const cookie = cookieToken(req);
  let row; try { row = cookie ? (await pool.query('SELECT member_session_id FROM club.sessions WHERE token_hash = $1 AND expires_at > $2', [SHA_B64(cookie), Date.now()])).rows[0] : null; } catch (e) { console.error('club session check failed', { code: e?.code }); return send(503, { error: 'CLUB_SESSION_FAILED' }); }
  // state says what the browser's cookie is, without revealing whose: bound (this member session's), other (a different member session that is still live),
  // dead (a club session whose member session has ended) or absent (no cookie, or none the server knows). The page uses it to STOP, never to take the cookie back.
  let state = 'absent';
  if (row) {
    if (row.member_session_id === member.sessionId) state = 'bound';
    else {
      let live = false; try { live = row.member_session_id != null && (await pool.query(`SELECT 1 FROM public.member_session WHERE session_id = $1 AND state = 'ACTIVE' AND revoked_at IS NULL AND expires_at > now()`, [row.member_session_id])).rowCount > 0; } catch (e) { console.error('club session check failed', { code: e?.code }); return send(503, { error: 'CLUB_SESSION_FAILED' }); }
      state = live ? 'other' : 'dead';
    }
  }
  return send(200, { ok: true, bound: state === 'bound', state });
}
