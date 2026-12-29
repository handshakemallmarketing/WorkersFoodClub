// WFC-CONS-004 G04: behaviour of credit repayment allocation on a real, fully migrated PostgreSQL database (synthetic rows only).
// The repayment SQL is read from api/item-credit-repayment.js itself, so the test follows the shipped statement.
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
assert.ok(!REPAY.includes('${'), 'every placeholder mapped');

const h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
test.after(async () => { await h.close(); });
await h.membership(1); await h.membership(2);
await h.db.query(`INSERT INTO cag_deduction_enrollment(enrollment_id,membership_id,state,mandate_reference) VALUES('en1','m1','ACTIVE','mand-1')`);

let n = 0;
const receivable = async (principal) => {
  const id = 'rc' + (++n);
  await h.db.query(`INSERT INTO item_credit_receivable(receivable_id,membership_id,offer_id,principal_minor,outstanding_minor,deposit_minor,state,enrollment_id)
    VALUES($1,'m1','offer-1',$2,$2,0,'ACTIVE','en1')`, [id, principal]);
  return id;
};
const evidence = async (amount, { obligation = 'x', membership = 'm1' } = {}) => {
  const id = 'ev' + (++n);
  await h.db.query(`INSERT INTO electronic_payment_evidence(evidence_id,membership_id,obligation_id,rail,state,amount_minor,provider_reference,reconciled_at)
    VALUES($1,$2,$3,'MOBILE_MONEY','RECONCILED',$4,$5,now())`, [id, membership, obligation, amount, 'ref-' + id]);
  return id;
};
const repay = async (db, rid, eid, member = 'm1') => (await db.query(REPAY, [rid, eid, member])).rows[0] ?? null;
const state = async (rid) => (await h.db.query(`SELECT outstanding_minor::int AS o, state, (SELECT COALESCE(sum(amount_minor),0)::int FROM item_credit_repayment_allocation WHERE receivable_id=$1) AS allocated FROM item_credit_receivable WHERE receivable_id=$1`, [rid])).rows[0];

test('a repayment larger than the balance is refused and nothing moves', async () => {
  const r = await receivable(300), e = await evidence(500);
  assert.equal(await repay(h.db, r, e), null);
  assert.deepEqual(await state(r), { o: 300, state: 'ACTIVE', allocated: 0 });
});

test('partial then exact repayments reduce the balance and close the receivable', async () => {
  const r = await receivable(300), e1 = await evidence(100), e2 = await evidence(200);
  assert.equal(Number((await repay(h.db, r, e1)).outstanding_minor), 200);
  const last = await repay(h.db, r, e2);
  assert.equal(Number(last.outstanding_minor), 0); assert.equal(last.state, 'PAID');
  assert.deepEqual(await state(r), { o: 0, state: 'PAID', allocated: 300 });
});

test('the same evidence cannot repay twice; the repeat fails inside the database and rolls back', async () => {
  const r = await receivable(300), e = await evidence(100);
  assert.ok(await repay(h.db, r, e));
  // Observed: the claim trigger hits the consumption primary key (23505) before ON CONFLICT DO NOTHING can answer,
  // so the handler would take its catch branch (503 ITEM_CREDIT_REPAYMENT_FAILED), not its 409. Money is safe either way.
  await assert.rejects(repay(h.db, r, e), (err) => err.code === '23505');
  assert.deepEqual(await state(r), { o: 200, state: 'ACTIVE', allocated: 100 });
});

test('another member cannot apply a repayment to this receivable', async () => {
  const r = await receivable(300), e = await evidence(100, { membership: 'm2' });
  assert.equal(await repay(h.db, r, e, 'm2'), null);
  assert.equal((await state(r)).allocated, 0);
});

test('two concurrent repayments that together exceed the balance: exactly one applies', async () => {
  const r = await receivable(300), a = await evidence(200), b = await evidence(200);
  const p1 = new pg.Pool({ connectionString: h.db.options.connectionString, max: 1 }), p2 = new pg.Pool({ connectionString: h.db.options.connectionString, max: 1 });
  try {
    const out = await Promise.all([repay(p1, r, a), repay(p2, r, b)]);
    assert.equal(out.filter(Boolean).length, 1);
    const s = await state(r);
    assert.deepEqual(s, { o: 100, state: 'ACTIVE', allocated: 200 });
  } finally { await p1.end(); await p2.end(); }
});

// Characterization of what the database itself does NOT enforce. These pass today and document the gap;
// they must change when the owner ratifies a balance rule and a constraint is added.
test('GAP: the database accepts an allocation above the balance when the API guard is bypassed', async () => {
  const r = await receivable(300), e = await evidence(500);
  await h.db.query(`INSERT INTO item_credit_repayment_allocation(allocation_id,receivable_id,evidence_id,amount_minor) VALUES('al-over',$1,$2,500)`, [r, e]);
  const s = await state(r);
  assert.equal(s.allocated, 500); assert.equal(s.o, 300); // allocations exceed principal; the balance does not reflect them
});

test('GAP: the handler does not compare the evidence obligation with the receivable', async () => {
  const r = await receivable(300), e = await evidence(100, { obligation: 'some-other-invoice' });
  assert.ok(await repay(h.db, r, e));
  const c = (await h.db.query(`SELECT obligation_id FROM electronic_payment_evidence_consumption WHERE evidence_id=$1`, [e])).rows[0];
  assert.equal(c.obligation_id, r); // the consumption row records the receivable, hiding the original obligation
});
