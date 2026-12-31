// Behavioural proof of migration 041 on a real, fully migrated PostgreSQL database (synthetic rows only).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startHarness } from './club-harness.mjs';

const h = await startHarness({ employeeMode: 'preview', appEnv: 'preview' });
test.after(async () => { await h.close(); });
await h.membership(1);

const insertEvidence = (id, ref, rail = 'MOBILE_MONEY') => h.db.query(
  `INSERT INTO electronic_payment_evidence(evidence_id,membership_id,obligation_id,rail,state,amount_minor,provider_reference,reconciled_at)
   VALUES($1,'m1','ob-1',$2,'RECONCILED',1000,$3,now())`, [id, rail, ref]);
// Credit consumers are the ones migration 037 does not cover, so these tests fail without 041.
const consume = (id, type = 'ITEM_CREDIT_DEPOSIT') => h.db.query(
  `INSERT INTO electronic_payment_evidence_consumption(evidence_id,consumer_type,consumer_id,obligation_id,amount_minor,currency)
   VALUES($1,$2,$3,'ob-1',1000,'GHS')`, [id, type, 'c-' + id]);
const rejects = (p, re) => assert.rejects(p, (e) => re.test(e.message));

test('a provider reference that differs only by letter case or padding is a duplicate on the same rail', async () => {
  await insertEvidence('e-dup-1', 'REF-ABC');
  await rejects(insertEvidence('e-dup-2', ' ref-abc '), /electronic_payment_evidence_provider_event_normalized_uq|duplicate key/);
  await insertEvidence('e-other-rail', 'REF-ABC', 'BANK_TRANSFER');   // another rail is a different event
});

test('unconsumed evidence can still be corrected', async () => {
  await insertEvidence('e-free', 'REF-FREE');
  await h.db.query(`UPDATE electronic_payment_evidence SET amount_minor=2000 WHERE evidence_id='e-free'`);
  await h.db.query(`DELETE FROM electronic_payment_evidence WHERE evidence_id='e-free'`);
});

test('consumed evidence cannot change any economic field or be deleted', async () => {
  await insertEvidence('e-used', 'REF-USED'); await consume('e-used');
  for (const set of [`amount_minor=1`, `state='REVERSED'`, `provider_reference='REF-OTHER'`, `membership_id='m1', obligation_id='ob-2'`, `reconciled_at=now()+interval '1 day'`]) {
    await rejects(h.db.query(`UPDATE electronic_payment_evidence SET ${set} WHERE evidence_id='e-used'`), /consumed payment evidence is immutable/);
  }
  await rejects(h.db.query(`DELETE FROM electronic_payment_evidence WHERE evidence_id='e-used'`), /consumed payment evidence is immutable/);
  const { rows } = await h.db.query(`SELECT amount_minor::int AS a, state, provider_reference AS r FROM electronic_payment_evidence WHERE evidence_id='e-used'`);
  assert.deepEqual(rows[0], { a: 1000, state: 'RECONCILED', r: 'REF-USED' });
});

test('a credit-consumer consumption row cannot be edited or removed', async () => {
  await rejects(h.db.query(`UPDATE electronic_payment_evidence_consumption SET amount_minor=5 WHERE evidence_id='e-used'`), /consumption is immutable/);
  await rejects(h.db.query(`DELETE FROM electronic_payment_evidence_consumption WHERE evidence_id='e-used'`), /consumption is immutable/);
  const { rows } = await h.db.query(`SELECT count(*)::int AS n FROM electronic_payment_evidence_consumption WHERE evidence_id='e-used'`);
  assert.equal(rows[0].n, 1);
});

test('the migration refuses to install over normalized duplicates already in the history', async () => {
  // Rebuild the pre-041 state in a scratch table with the same shape, then run the preflight query the migration uses.
  await h.db.query(`CREATE TEMP TABLE ev_pre AS SELECT * FROM electronic_payment_evidence WHERE false`);
  await h.db.query(`INSERT INTO ev_pre(evidence_id,membership_id,obligation_id,rail,state,amount_minor,currency,provider_reference) VALUES('a','m1','o','MOBILE_MONEY','RECEIVED',1,'GHS','X-1'),('b','m1','o','MOBILE_MONEY','RECEIVED',1,'GHS',' x-1')`);
  const { rows } = await h.db.query(`SELECT count(*)::int AS n FROM (SELECT 1 FROM ev_pre WHERE provider_reference IS NOT NULL AND length(btrim(provider_reference))>0 GROUP BY rail, lower(btrim(provider_reference)) HAVING count(*)>1) d`);
  assert.equal(rows[0].n, 1, 'the preflight would raise');
});

test('the preflight script is read-only and runs clean on a migrated database', async () => {
  const { readFileSync } = await import('node:fs');
  const sqlText = readFileSync(new URL('../../scripts/preflight/041-payment-evidence-immutability.sql', import.meta.url), 'utf8');
  assert.match(sqlText, /BEGIN READ ONLY;/);
  assert.doesNotMatch(sqlText, /AS normalized_reference/i, 'provider references must not be printed');
  assert.doesNotMatch(sqlText.replace(/--.*$/gm, '').replace(/\\echo.*$/gm, ''), /\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|TRUNCATE)\b/i);
  const c = await h.db.connect();
  try {
    await c.query('BEGIN READ ONLY');
    const stmts = sqlText.replace(/--.*$/gm, '').replace(/\\echo.*$/gm, '').replace(/^\s*BEGIN READ ONLY;\s*$/m, '').replace(/^\s*ROLLBACK;\s*$/m, '').split(';').map((s) => s.trim()).filter(Boolean);
    for (const s of stmts) await c.query(s);
    const dup = await c.query(`SELECT count(*)::int AS n FROM (SELECT 1 FROM electronic_payment_evidence WHERE provider_reference IS NOT NULL AND length(btrim(provider_reference))>0 GROUP BY rail, lower(btrim(provider_reference)) HAVING count(*)>1) d`);
    assert.equal(dup.rows[0].n, 0);
  } finally { await c.query('ROLLBACK'); c.release(); }
});


test('a direct consumption claim locks the evidence against a concurrent economic edit', async () => {
  await insertEvidence('e-race-lock', 'REF-RACE-LOCK');
  const claimant = await h.db.connect(), editor = await h.db.connect();
  try {
    await claimant.query('BEGIN');
    await claimant.query(`INSERT INTO electronic_payment_evidence_consumption(evidence_id,consumer_type,consumer_id,obligation_id,amount_minor,currency) VALUES('e-race-lock','ITEM_CREDIT_DEPOSIT','c-race-lock','ob-1',1000,'GHS')`);
    await editor.query('BEGIN');
    await editor.query("SET LOCAL lock_timeout = '250ms'");
    await assert.rejects(editor.query("UPDATE electronic_payment_evidence SET amount_minor=1 WHERE evidence_id='e-race-lock'"), e => e.code === '55P03');
    await editor.query('ROLLBACK');
    await claimant.query('COMMIT');
    await rejects(editor.query("UPDATE electronic_payment_evidence SET amount_minor=1 WHERE evidence_id='e-race-lock'"), /consumed payment evidence is immutable/);
  } finally { await editor.query('ROLLBACK').catch(() => {}); await claimant.query('ROLLBACK').catch(() => {}); editor.release(); claimant.release(); }
});

test('migration 041 itself refuses dirty historical duplicate references', async () => {
  const { readFileSync } = await import('node:fs');
  const migration = readFileSync(new URL('../../packages/durability/sql/041_payment_evidence_immutability.sql', import.meta.url), 'utf8').replace(/^BEGIN;$/m, '').replace(/^COMMIT;$/m, '');
  const c = await h.db.connect();
  try {
    await c.query('BEGIN');
    await c.query('DROP INDEX electronic_payment_evidence_provider_event_normalized_uq');
    await c.query(`INSERT INTO electronic_payment_evidence(evidence_id,membership_id,obligation_id,rail,state,amount_minor,provider_reference) VALUES ('dirty-a','m1','ob','MOBILE_MONEY','RECEIVED',1,'DIRTY'),('dirty-b','m1','ob','MOBILE_MONEY','RECEIVED',1,' dirty ')`);
    await rejects(c.query(migration), /normalized duplicate provider references/);
  } finally { await c.query('ROLLBACK'); c.release(); }
});
