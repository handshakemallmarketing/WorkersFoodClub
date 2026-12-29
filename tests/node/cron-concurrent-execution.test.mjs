// Two schedulers firing at once (for example Vercel's cron and a Railway cron during a cutover overlap) must not double-bill,
// double-purge or error. Real migrated database; the handlers are invoked concurrently with their real SQL.
import assert from 'node:assert/strict';
import test, { before, after } from 'node:test';
import renewal from '../../api/membership-renewal-cron.js';
import purge from '../../api/offer-intent-purge.js';
import { startHarness } from './club-harness.mjs';

const SHA = 'a'.repeat(40);
const ENV = { APP_ENV: 'production', PRODUCTION_APPLICATION_ACCESS_ENABLED: 'true', PRODUCTION_APPLICATION_ACCESS_AUTHORIZED_SHA: SHA, RAILWAY_GIT_COMMIT_SHA: SHA, CRON_SECRET: 'c'.repeat(40), ANNUAL_MEMBERSHIP_FEE_MINOR: '12000' };
let h; let sql;
const call = async (handler, extra = {}) => {
  const out = { code: null, body: null };
  const res = { setHeader() { return this; }, status(c) { out.code = c; return this; }, json(b) { out.body = b; return this; } };
  await handler({ method: 'GET', headers: { authorization: `Bearer ${ENV.CRON_SECRET}` } }, res, { env: ENV, sql, now: Date.now(), ...extra });
  return out;
};
before(async () => {
  h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
  sql = (strings, ...v) => h.db.query(strings.reduce((a, s, i) => a + '$' + i + s), v).then((r) => r.rows);
  for (const n of [1, 2, 3, 4]) await h.membership(n);
});
after(async () => { await h?.close(); });

test('two renewal runs at once issue exactly one invoice per eligible membership and neither fails', async () => {
  const [a, b] = await Promise.all([call(renewal), call(renewal)]);
  assert.deepEqual([a.code, b.code], [200, 200], JSON.stringify([a.body, b.body]));
  const eligible = (await h.db.query(`SELECT count(*)::int n FROM application_membership WHERE member_type='PRIMARY' AND state='ACTIVE' AND standing IN ('ACTIVE','GRACE')`)).rows[0].n;
  const rows = (await h.db.query(`SELECT membership_id,subscription_year,count(*)::int n FROM membership_subscription_invoice GROUP BY 1,2`)).rows;
  assert.equal(rows.length, eligible, 'every eligible membership was invoiced');
  assert.ok(rows.every((r) => r.n === 1), 'never two invoices for the same membership and year');
  const before = (await h.db.query('SELECT count(*)::int n FROM membership_subscription_invoice')).rows[0].n;
  const c = await call(renewal); assert.equal(c.code, 200);
  assert.equal((await h.db.query('SELECT count(*)::int n FROM membership_subscription_invoice')).rows[0].n, before, 'a third, later run is a no-op');
});

test('two purge runs at once both succeed and a retry changes nothing more', async () => {
  const old = new Date(Date.now() - 400 * 864e5).toISOString();
  await h.db.query(`INSERT INTO guest_intent_lead(lead_id,phone_normalized,name,last_seen_at) VALUES('l-old','+233000000001','Synthetic Lead',$1)`, [old]).catch(async () => {
    const cols = (await h.db.query(`SELECT column_name FROM information_schema.columns WHERE table_name='guest_intent_lead' AND is_nullable='NO' AND column_default IS NULL`)).rows.map((r) => r.column_name);
    throw new Error('guest_intent_lead needs: ' + cols.join(','));
  });
  const [a, b] = await Promise.all([call(purge), call(purge)]);
  assert.deepEqual([a.code, b.code], [200, 200], JSON.stringify([a.body, b.body]));
  assert.equal((await h.db.query(`SELECT count(*)::int n FROM guest_intent_lead WHERE lead_id='l-old'`)).rows[0].n, 0);
  assert.equal((await call(purge)).body.deleted.leads, 0, 'a retry finds nothing left to delete');
});

test('losing the insert race returns the winner\'s invoice instead of failing (deterministic)', async () => {
  const { ensureAnnualMembershipInvoice } = await import('../../lib/membership-annual-invoice.js');
  const calls = [];
  const existing = { invoice_id: 'subscription-invoice:winner', membership_id: 'm1', subscription_year: 2026, amount_minor: 12000, currency: 'GHS', state: 'OPEN', due_at: '2026-10-05T00:00:00Z', existing: true };
  // First statement: ON CONFLICT DO NOTHING inserted nothing and its same-snapshot lookup saw nothing. The follow-up statement sees the committed row.
  const sql = async (strings) => { calls.push(strings.join('?')); return calls.length === 1 ? [] : [existing]; };
  const r = await ensureAnnualMembershipInvoice({ sql, membershipId: 'm1', publicMemberId: '3000000000001', env: { ANNUAL_MEMBERSHIP_FEE_MINOR: '12000' }, subscriptionYear: 2026, now: Date.parse('2026-09-24T06:00:00Z') });
  assert.equal(calls.length, 2); assert.equal(r.invoiceId, 'subscription-invoice:winner'); assert.equal(r.idempotent, true);
  const none = async () => [];
  await assert.rejects(ensureAnnualMembershipInvoice({ sql: none, membershipId: 'm1', publicMemberId: '3000000000001', env: { ANNUAL_MEMBERSHIP_FEE_MINOR: '12000' }, subscriptionYear: 2026 }), /ANNUAL_SUBSCRIPTION_INVOICE_NOT_CREATED/, 'a membership that does not exist still fails');
});
