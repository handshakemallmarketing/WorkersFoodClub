// WFC-CONS-004A: database-enforced credit repayment integrity (migration 042), on real PostgreSQL with synthetic rows.
// Written first: against the repository before migration 042 and the handler fix, the DB-level cases below fail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { startHarness } from './club-harness.mjs';

const src = readFileSync(fileURLToPath(new URL('../../api/item-credit-repayment.js', import.meta.url)), 'utf8');
const body = /sql`([\s\S]*?)`;if\(!rows\[0\]\)/.exec(src)?.[1];
assert.ok(body, 'repayment statement found in the handler');
const REPAY = body.replaceAll('${id}', '$1').replaceAll('${evidenceId}', '$2').replaceAll('${p.membershipId}', '$3');

const h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
test.after(async () => { await h.close(); });
await h.membership(1); await h.membership(2);
await h.db.query(`INSERT INTO cag_deduction_enrollment(enrollment_id,membership_id,state,mandate_reference) VALUES('en1','m1','ACTIVE','mand-1')`);
const url = h.db.options.connectionString;

let n = 0;
const receivable = async (principal) => {
  const id = 'rc' + (++n);
  await h.db.query(`INSERT INTO item_credit_receivable(receivable_id,membership_id,offer_id,principal_minor,outstanding_minor,deposit_minor,state,enrollment_id) VALUES($1,'m1','offer-1',$2,$2,0,'ACTIVE','en1')`, [id, principal]);
  return id;
};
// Evidence is bound to the receivable it pays (obligation_id = receivable id) unless a test says otherwise.
const evidence = async (amount, rid, { obligation = rid, membership = 'm1', ref } = {}) => {
  const id = 'ev' + (++n);
  await h.db.query(`INSERT INTO electronic_payment_evidence(evidence_id,membership_id,obligation_id,rail,state,amount_minor,provider_reference,reconciled_at) VALUES($1,$2,$3,'MOBILE_MONEY','RECONCILED',$4,$5,now())`, [id, membership, obligation, amount, ref ?? 'ref-' + id]);
  return id;
};
const allocate = (db, rid, eid, amount) => db.query(`INSERT INTO item_credit_repayment_allocation(allocation_id,receivable_id,evidence_id,amount_minor) VALUES($1,$2,$3,$4)`, ['al-' + eid, rid, eid, amount]);
const repay = async (db, rid, eid, member = 'm1') => (await db.query(REPAY, [rid, eid, member])).rows[0] ?? null;
const sums = async (rid) => (await h.db.query(`SELECT r.outstanding_minor::int AS o, r.state, (SELECT COALESCE(sum(amount_minor),0)::int FROM item_credit_repayment_allocation WHERE receivable_id=r.receivable_id) AS allocated, (SELECT count(*)::int FROM electronic_payment_evidence_consumption WHERE obligation_id=r.receivable_id) AS consumed FROM item_credit_receivable r WHERE r.receivable_id=$1`, [rid])).rows[0];
const refuses = (p, re) => assert.rejects(p, (e) => re.test(e.message));

test('direct allocation above the outstanding amount is refused by the database', async () => {
  const r = await receivable(300), e = await evidence(500, r);
  await refuses(allocate(h.db, r, e, 500), /exceeds/i);
  assert.deepEqual(await sums(r), { o: 300, state: 'ACTIVE', allocated: 0, consumed: 0 }); // rollback: no allocation, no consumption
});

test('concurrent direct allocations that together exceed the amount: exactly one is accepted', async () => {
  const r = await receivable(300), a = await evidence(200, r), b = await evidence(200, r);
  const p1 = new pg.Pool({ connectionString: url, max: 1 }), p2 = new pg.Pool({ connectionString: url, max: 1 });
  try {
    const out = await Promise.allSettled([allocate(p1, r, a, 200), allocate(p2, r, b, 200)]);
    assert.equal(out.filter((x) => x.status === 'fulfilled').length, 1);
    assert.equal((await sums(r)).allocated, 200);
  } finally { await p1.end(); await p2.end(); }
});

test('evidence that belongs to another obligation cannot repay this receivable (database and handler)', async () => {
  const r = await receivable(300), e = await evidence(100, r, { obligation: 'some-other-invoice' });
  await refuses(allocate(h.db, r, e, 100), /obligation/i);
  assert.equal(await repay(h.db, r, e), null);
  assert.equal((await sums(r)).allocated, 0);
});

test('evidence that belongs to another participant cannot repay this receivable (database)', async () => {
  const r = await receivable(300), e = await evidence(100, r, { membership: 'm2' });
  await refuses(allocate(h.db, r, e, 100), /member/i);
});

test('an allocation must equal the evidence amount, so no received money is silently dropped', async () => {
  const r = await receivable(300), e = await evidence(200, r);
  await refuses(allocate(h.db, r, e, 100), /amount/i);
});

test('exact and partial repayments through the handler keep balance and allocations equal', async () => {
  const r = await receivable(300), e1 = await evidence(100, r), e2 = await evidence(200, r);
  assert.ok(await repay(h.db, r, e1));
  assert.deepEqual(await sums(r), { o: 200, state: 'ACTIVE', allocated: 100, consumed: 1 });
  assert.ok(await repay(h.db, r, e2));
  assert.deepEqual(await sums(r), { o: 0, state: 'PAID', allocated: 300, consumed: 2 });
});

test('a repeated repayment is answered as a conflict (no row), not a database failure', async () => {
  const r = await receivable(300), e = await evidence(100, r);
  assert.ok(await repay(h.db, r, e));
  assert.equal(await repay(h.db, r, e), null);
  assert.deepEqual(await sums(r), { o: 200, state: 'ACTIVE', allocated: 100, consumed: 1 });
});

test('a repayment larger than the balance is still refused by the handler statement', async () => {
  const r = await receivable(300), e = await evidence(500, r);
  assert.equal(await repay(h.db, r, e), null);
  assert.equal((await sums(r)).allocated, 0);
});

test('balance and allocations cannot be made to disagree at commit', async () => {
  const r = await receivable(300);
  const c = await h.db.connect();
  try {
    await c.query('BEGIN');
    await c.query(`UPDATE item_credit_receivable SET outstanding_minor=outstanding_minor-100 WHERE receivable_id=$1`, [r]); // balance moved with no allocation behind it
    await refuses(c.query('COMMIT'), /balance/i);
  } finally { await c.query('ROLLBACK').catch(() => {}); c.release(); }
  assert.equal((await sums(r)).allocated, 0);
});

test('allocations are history: they cannot be edited or deleted; a correction is a new entry', async () => {
  const r = await receivable(300), e = await evidence(100, r);
  assert.ok(await repay(h.db, r, e));
  await refuses(h.db.query(`UPDATE item_credit_repayment_allocation SET amount_minor=1 WHERE receivable_id=$1`, [r]), /immutable/i);
  await refuses(h.db.query(`DELETE FROM item_credit_repayment_allocation WHERE receivable_id=$1`, [r]), /immutable/i);
});

test('consumed evidence cannot be rewritten and provider references stay unique after normalizing (migration 041 carried)', async () => {
  const r = await receivable(300), e = await evidence(100, r, { ref: 'PR-1' });
  assert.ok(await repay(h.db, r, e));
  await refuses(h.db.query(`UPDATE electronic_payment_evidence SET amount_minor=1 WHERE evidence_id=$1`, [e]), /immutable/i);
  await refuses(evidence(100, r, { ref: ' pr-1 ' }), /duplicate|unique/i);
});

test('received but unapplied money stays visible: reconciled evidence for a receivable with no allocation is listed', async () => {
  const r = await receivable(300), applied = await evidence(100, r), orphan = await evidence(250, r);
  assert.ok(await repay(h.db, r, applied));
  const { rows } = await h.db.query(`SELECT evidence_id, amount_minor::int AS amount FROM credit_repayment_unapplied_evidence WHERE obligation_id=$1`, [r]);
  assert.deepEqual(rows, [{ evidence_id: orphan, amount: 250 }]);
});

test('the repayment endpoint refuses callers without member credentials', async () => {
  const res = await fetch(h.base + '/api/item-credit-repayment', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ receivableId: 'x', evidenceId: 'y' }) });
  assert.ok([401, 403].includes(res.status), 'status ' + res.status);
});

test('another member cannot apply their evidence to this receivable through the handler', async () => {
  const r = await receivable(300), e = await evidence(100, r, { membership: 'm2' });
  assert.equal(await repay(h.db, r, e, 'm2'), null);
  assert.equal((await sums(r)).allocated, 0);
});

test('two concurrent handler repayments that together exceed the balance: exactly one applies', async () => {
  const r = await receivable(300), a = await evidence(200, r), b = await evidence(200, r);
  const p1 = new pg.Pool({ connectionString: url, max: 1 }), p2 = new pg.Pool({ connectionString: url, max: 1 });
  try {
    const out = await Promise.all([repay(p1, r, a), repay(p2, r, b)]);
    assert.equal(out.filter(Boolean).length, 1);
    assert.deepEqual(await sums(r), { o: 100, state: 'ACTIVE', allocated: 200, consumed: 1 });
  } finally { await p1.end(); await p2.end(); }
});

test('the 042 preflight is read-only and runs on a migrated database', async () => {
  const text = readFileSync(fileURLToPath(new URL('../../scripts/preflight/042-credit-repayment-integrity.sql', import.meta.url)), 'utf8');
  assert.match(text, /BEGIN READ ONLY;/);
  const code = text.replace(/--.*$/gm, '').replace(/\\echo.*$/gm, '');
  assert.doesNotMatch(code, /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE)\b/i);
  const c = await h.db.connect();
  try {
    await c.query('BEGIN READ ONLY');
    for (const s of code.replace(/^\s*BEGIN READ ONLY;\s*$/m, '').replace(/^\s*ROLLBACK;\s*$/m, '').split(';').map((x) => x.trim()).filter(Boolean)) await c.query(s);
  } finally { await c.query('ROLLBACK'); c.release(); }
});
