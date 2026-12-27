#!/usr/bin/env node
// Owner-approved grant of CLUB content administration (announcements, events, price list, club roles pages) to a former Cloudflare admin.
// This is not canonical authority: it changes nothing in the governed authorization model, employee grants or operator scopes.
//   DATABASE_URL=... node tools/club-admin-grant.mjs --account 1 --approved-by "<owner name>" --approval-ref "<where the approval is recorded>" [--apply]
// Refuses unless the account is in legacy_admin_review (PENDING_REVIEW) and is not quarantined or rejected in the crosswalk. Dry run by default.
import { fileURLToPath } from 'node:url';
import pg from 'pg';

export async function grant(pool, { account, approvedBy, approvalRef, apply = false }) {
  if (!Number.isInteger(account) || !approvedBy?.trim() || !approvalRef?.trim()) throw new Error('account, approved-by and approval-ref are all required');
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = (await c.query(`SELECT r.state, x.state AS xstate FROM club.legacy_admin_review r LEFT JOIN club.identity_crosswalk x ON x.account_id=r.account_id WHERE r.account_id=$1 FOR UPDATE OF r`, [account])).rows[0];
    if (!r) throw new Error('that account was not a Cloudflare admin (not in legacy_admin_review)');
    if (r.state !== 'PENDING_REVIEW') throw new Error(`already ${r.state}`);
    if (['QUARANTINED', 'REJECTED'].includes(r.xstate)) throw new Error(`crosswalk state ${r.xstate}: resolve the identity review first`);
    await c.query(`UPDATE club.users SET is_admin=1 WHERE id=$1`, [account]);
    await c.query(`UPDATE club.legacy_admin_review SET state='GRANTED', decided_by=$2, decided_at=now() WHERE account_id=$1`, [account, approvedBy.trim()]);
    await c.query(`INSERT INTO club.audit_log(actor_id,actor_email,action,target,detail) VALUES(NULL,$1,'role.grant.owner_approved',$2,$3)`, ['owner:' + approvedBy.trim(), 'account ' + account, 'ref: ' + approvalRef.trim()]);
    await c.query(apply ? 'COMMIT' : 'ROLLBACK');
    return { account, applied: apply };
  } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : undefined; };
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  try { console.log(JSON.stringify(await grant(pool, { account: parseInt(arg('account'), 10), approvedBy: arg('approved-by'), approvalRef: arg('approval-ref'), apply: process.argv.includes('--apply') }))); }
  catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
}
