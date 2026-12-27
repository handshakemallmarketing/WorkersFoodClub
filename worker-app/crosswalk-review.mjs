// Migrated-account review: an employee holding operator:support.manage (or authority:owner) turns a PROPOSED crosswalk row into CONFIRMED.
// Host-side module on the employee path (employee-access.mjs); no separate authentication. Canonical tables are only read.
//   GET  /admin/crosswalk[?state=PROPOSED|CONFIRMED|QUARANTINED|NO_MATCH]   review page
//   POST /api/crosswalk/confirm  {account_id, membership_id, version}       one transaction; idempotent replay of an identical confirmation
// Confirmation never creates a membership, never changes a member number, never grants authority.
import { randomBytes } from 'node:crypto';
const SCOPE = 'operator:support.manage';
const STATES = ['PROPOSED', 'CONFIRMED', 'QUARANTINED', 'NO_MATCH'];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mask = (e) => { const [l, d = ''] = String(e || '').split('@'); return `${l.slice(0, 1)}***@${d.slice(0, 1)}***`; };
const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
const readBody = (req) => new Promise((ok, bad) => { let n = 0; const b = []; req.on('data', (c) => { n += c.length; if (n > 4096) { bad(new Error('too large')); req.resume(); } else b.push(c); }); req.on('end', () => ok(Buffer.concat(b).toString('utf8'))); req.on('error', bad); });

export const CROSSWALK_SCOPE = SCOPE;

export function createCrosswalkReview({ pool, employees, origin }) {
  const actorOf = async (req) => (await employees.authorize(req, SCOPE)) || (await employees.authorize(req, 'authority:owner'));

  async function rows(state) {
    const q = await pool.query(
      `SELECT x.account_id, x.state, x.canonical_membership_id, x.reason, x.proposed_at::text AS version, x.reviewed_by, x.reviewed_at,
              u.email AS club_email, u.email_verified,
              m.public_member_id, m.state AS m_state, m.standing AS m_standing, m.participant_id,
              EXISTS (SELECT 1 FROM public.membership_application a WHERE a.resulting_membership_id = x.canonical_membership_id AND a.verified_at IS NOT NULL AND a.state = 'APPROVED' AND lower(a.email) = lower(u.email)) AS contact_match,
              (SELECT count(DISTINCT a.resulting_membership_id)::int FROM public.membership_application a WHERE a.verified_at IS NOT NULL AND a.resulting_membership_id IS NOT NULL AND lower(a.email) = lower(u.email)) AS matching_memberships,
              EXISTS (SELECT 1 FROM club.identity_crosswalk y WHERE y.canonical_membership_id = x.canonical_membership_id AND y.state = 'CONFIRMED' AND y.account_id <> x.account_id) AS membership_linked_elsewhere
         FROM club.identity_crosswalk x JOIN club.users u ON u.id = x.account_id
         LEFT JOIN public.application_membership m ON m.membership_id = x.canonical_membership_id
        WHERE ($1::text IS NULL OR x.state = $1) ORDER BY CASE x.state WHEN 'PROPOSED' THEN 0 WHEN 'QUARANTINED' THEN 1 WHEN 'NO_MATCH' THEN 2 ELSE 3 END, x.account_id LIMIT 301`, [state]);
    const truncated = q.rows.length > 300; if (truncated) q.rows.length = 300;
    const out = q.rows.map((r) => {
      const eligible = r.m_state === 'ACTIVE' && ['ACTIVE', 'GRACE'].includes(String(r.m_standing));
      const conflicts = [];
      if (r.state === 'PROPOSED') {
        if (!r.contact_match) conflicts.push('verified contact does not match');
        if (r.matching_memberships > 1) conflicts.push('contact matches more than one membership');
        if (!eligible) conflicts.push('membership not eligible');
        if (r.membership_linked_elsewhere) conflicts.push('membership already linked to another account');
      }
      return { ...r, eligible, conflicts, canConfirm: r.state === 'PROPOSED' && conflicts.length === 0 && Boolean(r.email_verified) };
    });
    out.truncated = truncated; return out;
  }

  function page(list, state, nonce) {
    const tabs = ['ALL', ...STATES].map((s) => `<a href="/admin/crosswalk${s === 'ALL' ? '' : '?state=' + s}"${(state || 'ALL') === s ? ' aria-current="page"' : ''}>${s}</a>`).join(' · ');
    const body = list.map((r) => `<tr data-account="${esc(r.account_id)}"><td>${esc(r.account_id)}</td><td>${esc(r.state)}</td><td>${esc(mask(r.club_email))}${r.email_verified ? '' : ' (club email unverified)'}</td>
      <td>${esc(r.canonical_membership_id || '—')}<br><small>${r.public_member_id ? 'Member No. ' + esc(r.public_member_id) : ''} ${r.m_state ? esc(r.m_state) + '/' + esc(r.m_standing) : ''}</small></td>
      <td>${r.contact_match ? 'verified application email matches' : 'no verified match'}${r.conflicts.length ? '<br><strong>' + r.conflicts.map(esc).join('; ') + '</strong>' : ''}<br><small>${esc(r.reason)}</small></td>
      <td>${r.reviewed_by ? esc(r.reviewed_by) + '<br><small>' + esc(new Date(r.reviewed_at).toISOString()) + '</small>' : '—'}</td>
      <td>${r.canConfirm ? `<button data-confirm data-account="${esc(r.account_id)}" data-membership="${esc(r.canonical_membership_id)}" data-version="${esc(r.version)}">Confirm link</button>` : ''}</td></tr>`).join('');
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex"><title>Migrated account review</title></head><body>
<h1>Migrated account review</h1><p>Confirming links an existing club account to an existing membership. It creates no membership, changes no member number and grants no authority. The account's history stays on the account; any old password-era sign-in is ended.</p>
<p>${tabs}</p>${list.truncated ? '<p>Showing the first 300 rows, proposals first; filter by state to see the rest.</p>' : ''}<p id="msg" role="status"></p>
<table border="1" cellpadding="6"><thead><tr><th>Account</th><th>State</th><th>Club email</th><th>Proposed membership</th><th>Evidence</th><th>Review</th><th></th></tr></thead><tbody>${body || '<tr><td colspan="7">Nothing in this state.</td></tr>'}</tbody></table>
<script nonce="${nonce}">document.addEventListener('click',async e=>{const b=e.target.closest('[data-confirm]');if(!b)return;b.disabled=true;const r=await fetch('/api/crosswalk/confirm',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({account_id:Number(b.dataset.account),membership_id:b.dataset.membership,version:b.dataset.version})});const j=await r.json().catch(()=>({}));document.getElementById('msg').textContent=r.ok?(j.replayed?'Already confirmed.':'Confirmed.'):'Refused: '+(j.error||r.status)+(j.detail?' ('+j.detail+')':'');if(r.ok)setTimeout(()=>location.reload(),600);else b.disabled=false;});</script></body></html>`;
  }

  async function confirm(req, actor, input) {
    const idIn = input.account_id, membershipId = input.membership_id, version = input.version;
    const accountId = typeof idIn === 'number' ? idIn : (typeof idIn === 'string' && /^[0-9]{1,10}$/.test(idIn)) ? Number(idIn) : NaN;
    const text = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f]/.test(v);
    if (!Number.isInteger(accountId) || accountId <= 0 || accountId > 2147483647 || !text(membershipId, 128) || !text(version, 64)) return [400, { error: 'BAD_REQUEST' }];
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const refuse = async (status, error, detail) => { await c.query('ROLLBACK'); return [status, { error, ...(detail ? { detail } : {}) }]; };
      await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 7))', [membershipId]);   // the same key the club-session bridge takes, so the two paths exclude each other
      const u = (await c.query('SELECT email, email_verified, disabled FROM club.users WHERE id=$1 FOR UPDATE', [accountId])).rows[0];   // users row before the crosswalk row: the same order as an account deletion
      if (!u) return await refuse(404, 'NOT_FOUND');
      const x = (await c.query('SELECT account_id, state, canonical_membership_id, proposed_at::text AS version FROM club.identity_crosswalk WHERE account_id=$1 FOR UPDATE', [accountId])).rows[0];
      if (!x) return await refuse(404, 'NOT_FOUND');
      if (x.state === 'CONFIRMED') { await c.query('ROLLBACK'); return x.canonical_membership_id === membershipId ? [200, { ok: true, replayed: true }] : [409, { error: 'ALREADY_CONFIRMED_ELSEWHERE' }]; }
      if (x.state !== 'PROPOSED') return await refuse(409, 'NOT_REVIEWABLE', x.state);
      if (x.canonical_membership_id !== membershipId || x.version !== version) return await refuse(409, 'PROPOSAL_CHANGED');
      if ((await c.query(`SELECT 1 FROM club.identity_crosswalk WHERE canonical_membership_id=$1 AND state='CONFIRMED' AND account_id<>$2`, [membershipId, accountId])).rowCount) return await refuse(409, 'MEMBERSHIP_ALREADY_LINKED');
      const mem = (await c.query('SELECT participant_id, state, standing FROM public.application_membership WHERE membership_id=$1 FOR SHARE', [membershipId])).rows[0];
      if (!mem) return await refuse(409, 'MEMBERSHIP_NOT_FOUND');
      if (mem.state !== 'ACTIVE' || !['ACTIVE', 'GRACE'].includes(String(mem.standing))) return await refuse(409, 'MEMBERSHIP_NOT_ELIGIBLE');
      if (!u.email_verified) return await refuse(409, 'ACCOUNT_EMAIL_UNVERIFIED');
      if (u.disabled) return await refuse(409, 'ACCOUNT_DISABLED');
      const ev = (await c.query(`SELECT count(*) FILTER (WHERE resulting_membership_id=$2)::int AS this_one, count(DISTINCT resulting_membership_id)::int AS distinct_memberships
                                   FROM public.membership_application WHERE verified_at IS NOT NULL AND state='APPROVED' AND resulting_membership_id IS NOT NULL AND lower(email)=lower($1)`, [u.email, membershipId])).rows[0];
      if (!ev.this_one) return await refuse(409, 'CONTACT_NOT_VERIFIED');
      if (ev.distinct_memberships > 1) return await refuse(409, 'AMBIGUOUS_CONTACT');
      if (mem.participant_id === actor) return await refuse(403, 'SELF_REVIEW_REFUSED');
      const again = await employees.fresh(req, SCOPE) || await employees.fresh(req, 'authority:owner');
      if (!again || again.actor !== actor) return await refuse(403, 'EMPLOYEE_NO_LONGER_AUTHORIZED');
      await c.query(`UPDATE club.identity_crosswalk SET state='CONFIRMED', reviewed_by=$2, reviewed_at=now(), reason = reason || ' | confirmed by employee review' WHERE account_id=$1`, [accountId, 'employee:' + actor]);
      const ended = (await c.query('DELETE FROM club.sessions WHERE user_id=$1 AND member_session_id IS NULL', [accountId])).rowCount;
      await c.query(`INSERT INTO club.audit_log (actor_id, actor_email, action, target, detail) VALUES (NULL,$1,'crosswalk.confirm',$2,$3)`, ['employee:' + actor, 'account ' + accountId, `membership ${membershipId}; legacy sessions ended: ${ended}`]);
      await c.query('COMMIT');
      return [200, { ok: true, replayed: false }];
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      console.error('crosswalk confirm failed', { code: e?.code });
      return [e?.code === '23505' ? 409 : 500, { error: e?.code === '23505' ? 'MEMBERSHIP_ALREADY_LINKED' : 'CONFIRM_FAILED' }];
    } finally { c.release(); }
  }

  async function handle(req, res, pathname) {
    if (pathname === '/admin/crosswalk') {
      if (req.method !== 'GET') { res.writeHead(405, { allow: 'GET' }); return res.end(); }
      if (!(await actorOf(req))) { res.writeHead(404, { 'content-type': 'text/plain' }); return res.end('Not found'); }
      const state = new URL(req.url, 'http://x').searchParams.get('state');
      const s = STATES.includes(state) ? state : null;
      const nonce = randomBytes(16).toString('base64');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` });
      return res.end(page(await rows(s), s, nonce));
    }
    // POST /api/crosswalk/confirm
    if (req.method !== 'POST') { res.setHeader('allow', 'POST'); return json(res, 405, { error: 'METHOD_NOT_ALLOWED' }); }
    if (req.headers.origin !== origin) return json(res, 403, { error: 'Forbidden' });
    const who = await actorOf(req);
    if (!who) return json(res, 403, { error: 'Forbidden' });
    let input; try { input = JSON.parse(await readBody(req)); } catch (e) { return json(res, e?.message === 'too large' ? 413 : 400, { error: e?.message === 'too large' ? 'PAYLOAD_TOO_LARGE' : 'BAD_REQUEST' }); }
    const [status, body] = await confirm(req, who.actor, input || {});
    return json(res, status, body);
  }
  return { handle, rows, confirm };
}
