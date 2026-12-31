// WFC-CAI-001B: characterization tests for the recovered survey Worker.
//
// These run the Worker source in workers/survey/src against a local SQLite
// database built from workers/survey/schema/0001_baseline.sql. A small shim
// gives node:sqlite the D1 calls the Worker uses (prepare, bind, first, all,
// run, batch). Every phone number, invite code and token below is synthetic.
// Nothing here talks to Cloudflare or any network.

import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = join(here, '..', '..', 'workers', 'survey', 'src');
const SCHEMA = join(here, '..', '..', 'workers', 'survey', 'schema', '0001_baseline.sql');

const TOKEN = 'synthetic-admin-token-for-tests';
const CODE = 'SYN-0001';
const CODE2 = 'SYN-0002';
const PHONE = '0200000001';
const PHONE2 = '0200000002';

// ---- loading the Worker ---------------------------------------------------

let workerPromise;
function loadWorker() {
  workerPromise ??= (async () => {
    const dir = mkdtempSync(join(tmpdir(), 'cai-survey-'));
    let js = readFileSync(join(SRC, 'worker.js'), 'utf8');
    const html = readFileSync(join(SRC, 'index.html'), 'utf8');
    const admin = readFileSync(join(SRC, 'admin.html'), 'utf8');
    const before = js;
    js = js.replace('import html from "./index.html";', `const html = ${JSON.stringify(html)};`);
    js = js.replace('import adminHtml from "./admin.html";', `const adminHtml = ${JSON.stringify(admin)};`);
    assert.notEqual(js, before, 'asset imports were not found in worker.js');
    const file = join(dir, 'worker.mjs');
    writeFileSync(file, js);
    return (await import(pathToFileURL(file).href)).default;
  })();
  return workerPromise;
}

// ---- D1 shim over node:sqlite --------------------------------------------

function bindable(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  return v;
}

function makeD1(db) {
  const stmt = (sql, params = []) => ({
    sql,
    params,
    bind: (...p) => stmt(sql, p.map(bindable)),
    first: async () => db.prepare(sql).get(...params) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...params), success: true, meta: {} }),
    run: async () => {
      const r = db.prepare(sql).run(...params);
      return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    }
  });
  return {
    prepare: (sql) => stmt(sql),
    batch: async (stmts) => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(await (/^\s*select/i.test(s.sql) ? s.all() : s.run()));
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    }
  };
}

function freshEnv(overrides = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(SCHEMA, 'utf8'));
  const now = Math.floor(Date.now() / 1000);
  const cfg = JSON.stringify({ allowed_types: ['institution_employee', 'wfc_staff'], locations: [], pickup_points: [] });
  db.prepare("INSERT INTO campaigns (id,name,audience,requires_code,reward_enabled,survey_version,status,config,created_at) VALUES ('employee-pilot','Synthetic pilot','employee',1,1,'g1','live',?,?)").run(cfg, now);
  db.prepare("INSERT INTO campaigns (id,name,audience,requires_code,reward_enabled,survey_version,status,config,created_at) VALUES ('prospect-research','Synthetic research','prospect',0,0,'g1','draft',?,?)").run(cfg, now);
  for (const c of [CODE, CODE2]) db.prepare("INSERT INTO codes (code, roster_id) VALUES (?, ?)").run(c, 'roster-' + c);
  const env = {
    DB: makeD1(db),
    ADMIN_TOKEN: TOKEN,
    PARTICIPATION_GHS: '10',
    REFERRAL_GHS: '4',
    MAX_REFERRALS: '2',
    HOLD_HOURS: '24',
    BUDGET_GHS: '15',
    ...overrides
  };
  return { env, db };
}

async function call(env, path, { method = 'GET', body, token, raw } = {}) {
  const worker = await loadWorker();
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  const init = { method, headers };
  if (raw !== undefined) init.body = raw;
  else if (body !== undefined) {
    init.body = JSON.stringify(body);
    headers['Content-Type'] = 'application/json';
  }
  const res = await worker.fetch(new Request('https://survey.test' + path, init), env);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: res.status, headers: res.headers, text, json };
}

function g1Payload(overrides = {}, answerOverrides = {}) {
  return {
    campaign_id: 'employee-pilot',
    survey_version: 'g1',
    consent_version: 'c3',
    seconds_total: 120,
    ms_per_screen: {},
    demand: [],
    consents: { followup: false, marketing: false, channels: [] },
    answers: {
      adult: 'yes',
      area_ok: 'yes',
      respondent_type: 'institution_employee',
      code: CODE,
      phone_norm: PHONE,
      network: 'mtn',
      buy_items: 'rice,oil',
      bw_rice: 'market',
      bf_rice: 'weekly',
      bw_oil: 'supermarket',
      bf_oil: 'monthly',
      location: 'other',
      location_other: 'Synthetic Area',
      window: 'thisweek',
      motive: 'savings',
      ...answerOverrides
    },
    ...overrides
  };
}

const count = (db, table) => Number(db.prepare(`SELECT COUNT(*) n FROM ${table}`).get().n);

// ---- public surface -------------------------------------------------------

test('public pages: survey, admin shell and opt-out are served; unknown paths 404', async () => {
  const { env } = freshEnv();
  const home = await call(env, '/');
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  assert.match(home.text, /strengthens household food purchasing power/);
  assert.doesNotMatch(home.text, /online service for groceries and household items/);
  const admin = await call(env, '/admin');
  assert.equal(admin.status, 200);
  assert.equal(admin.headers.get('x-robots-tag'), 'noindex');
  assert.equal(admin.headers.get('cache-control'), 'no-store');
  const optout = await call(env, '/optout');
  assert.equal(optout.status, 200);
  assert.equal((await call(env, '/nope')).status, 404);
});

test('/api/config: unknown campaign is 404; known campaign exposes consent texts, no personal data', async () => {
  const { env } = freshEnv();
  assert.equal((await call(env, '/api/config?c=missing')).status, 404);
  const ok = await call(env, '/api/config?c=employee-pilot');
  assert.equal(ok.status, 200);
  assert.equal(ok.json.campaign.requires_code, true);
  assert.equal(ok.json.campaign.reward, true);
  assert.equal(ok.json.campaign.version, 'g1');
  assert.equal(ok.json.consent.version, 'c3');
  assert.match(ok.json.consent.texts.survey_admin, /research household purchasing needs/);
  assert.match(ok.json.consent.texts.notice, /do not place an order/);
  assert.deepEqual(Object.keys(ok.json.consent.texts).sort(), ['airtime', 'followup', 'marketing', 'notice', 'survey_admin', 'withdraw']);
  assert.doesNotMatch(ok.text, /SYN-000|0200000/);
});

test('/api/submit: method, size and JSON guards', async () => {
  const { env } = freshEnv();
  assert.equal((await call(env, '/api/submit')).status, 405);
  assert.equal((await call(env, '/api/submit', { method: 'POST', raw: 'x'.repeat(20001) })).status, 413);
  assert.equal((await call(env, '/api/submit', { method: 'POST', raw: '{not json' })).status, 400);
});

// ---- admin authentication -------------------------------------------------

test('admin API: 503 when no token is configured, 401 without or with a wrong token, 200 with the token', async () => {
  const { env } = freshEnv();
  const noSecret = { ...env, ADMIN_TOKEN: undefined };
  assert.equal((await call(noSecret, '/api/admin/summary', { token: TOKEN })).status, 503);
  assert.equal((await call(env, '/api/admin/summary')).status, 401);
  assert.equal((await call(env, '/api/admin/summary', { token: 'wrong' })).status, 401);
  assert.equal((await call(env, '/api/admin/results.csv', { token: 'wrong' })).status, 401);
  assert.equal((await call(env, '/api/admin/summary', { token: TOKEN })).status, 200);
});

// ---- submission rules -----------------------------------------------------

test('submission: eligibility and honeypot rejections', async () => {
  const { env, db } = freshEnv();
  const send = (answers) => call(env, '/api/submit', { method: 'POST', body: g1Payload({}, answers) });
  assert.equal((await send({ _hp: 'bot' })).json.status, 'rejected');
  assert.match((await send({ adult: 'no' })).json.reason, /18 and over/);
  assert.match((await send({ area_ok: 'no' })).json.reason, /Greater Accra/);
  assert.match((await send({ respondent_type: 'other' })).json.reason, /not meant for your group/);
  assert.equal((await call(env, '/api/submit', { method: 'POST', body: g1Payload({ survey_version: 'g0' }) })).json.status, 'rejected');
  assert.equal((await call(env, '/api/submit', { method: 'POST', body: g1Payload({ consent_version: 'c1' }) })).json.status, 'rejected');
  assert.equal((await call(env, '/api/submit', { method: 'POST', body: g1Payload({ consent_version: 'c2' }) })).json.status, 'rejected');
  assert.equal(count(db, 'payouts'), 0);
  assert.equal(count(db, 'consents'), 0);
});

test('submission: a clean employee response is pending, records four consent rows, and creates no payout', async () => {
  const { env, db } = freshEnv();
  const res = await call(env, '/api/submit', { method: 'POST', body: g1Payload() });
  assert.equal(res.json.status, 'pending');
  assert.match(res.json.ref_code, /^R-[0-9A-F]{6}$/);
  const row = db.prepare('SELECT status, flags, survey_version, incentivized, consent_version, phone FROM responses').get();
  assert.equal(row.status, 'pending');
  assert.equal(row.flags, '[]');
  assert.equal(row.survey_version, 'g1');
  assert.equal(row.incentivized, 1);
  assert.equal(row.consent_version, 'c3');
  assert.equal(row.phone, PHONE);
  const purposes = db.prepare('SELECT purpose, granted, wording_version FROM consents ORDER BY id').all().map((r) => `${r.purpose}:${r.granted}:${r.wording_version}`);
  assert.deepEqual(purposes, ['survey_admin:1:c3', 'airtime:1:c3', 'followup:0:c3', 'marketing:0:c3']);
  assert.equal(count(db, 'payouts'), 0, 'a submission alone must not create a reward liability');
  assert.equal(count(db, 'orders'), 0, 'a submission must not create an order');
});

test('optional marketing consent and survey answers do not determine participation reward eligibility', async () => {
  const outcomes = [];
  for (const marketing of [false, true]) {
    for (const motive of ['savings', 'convenience']) {
      const { env, db } = freshEnv();
      const payload = g1Payload({
        consents: { followup: false, marketing, channels: marketing ? ['sms'] : [] }
      }, { motive });
      const submission = await call(env, '/api/submit', { method: 'POST', body: payload });
      assert.equal(submission.json.status, 'pending');
      assert.equal(db.prepare('SELECT incentivized FROM responses').get().incentivized, 1);
      assert.equal(count(db, 'payouts'), 0, 'submission alone creates no reward liability');
      assert.equal(
        Number(db.prepare("SELECT granted FROM consents WHERE purpose='marketing'").get().granted),
        Number(marketing)
      );

      const approval = await call(env, '/api/admin/decide', {
        method: 'POST', token: TOKEN, body: { ids: [1], decision: 'approve' }
      });
      assert.equal(approval.json.results[0].ok, true);
      const payout = db.prepare('SELECT kind, amount_pesewas FROM payouts').get();
      outcomes.push({ status: submission.json.status, ...payout });
    }
  }
  assert.deepEqual(outcomes, Array(4).fill({ status: 'pending', kind: 'participation', amount_pesewas: 1000 }));
});

test('malformed optional consent cannot be recorded as an affirmative choice', async () => {
  for (const consents of [
    { marketing: 'false', followup: false, channels: ['sms'] },
    { marketing: 1, followup: false, channels: ['sms'] },
    { marketing: false, followup: 'false', channels: ['sms'] },
    { marketing: false, followup: {}, channels: ['sms'] },
    { marketing: true, followup: false, channels: { 0: 'sms' } },
    { marketing: true, followup: false, channels: ['sms', 'invalid'] },
    { marketing: false, followup: false, channels: null },
    'yes',
    []
  ]) {
    const { env, db } = freshEnv();
    const res = await call(env, '/api/submit', { method: 'POST', body: g1Payload({ consents }) });
    assert.equal(res.json.status, 'rejected');
    assert.equal(count(db, 'responses'), 0);
    assert.equal(count(db, 'consents'), 0);
    assert.equal(count(db, 'payouts'), 0);
  }
});

test('omitted optional consent choices remain non-grants and do not prevent participation', async () => {
  const { env, db } = freshEnv();
  const res = await call(env, '/api/submit', { method: 'POST', body: g1Payload({ consents: {} }) });
  assert.equal(res.json.status, 'pending');
  const rows = db.prepare("SELECT purpose, granted FROM consents WHERE purpose IN ('followup','marketing') ORDER BY purpose").all();
  assert.deepEqual(rows.map((r) => `${r.purpose}:${r.granted}`), ['followup:0', 'marketing:0']);
});

test('submission: a fast completion is flagged for review; reuse of a code or a phone is rejected', async () => {
  const { env, db } = freshEnv();
  const fast = await call(env, '/api/submit', { method: 'POST', body: g1Payload({ seconds_total: 10 }) });
  assert.equal(fast.json.status, 'review');
  assert.equal(JSON.parse(db.prepare('SELECT flags FROM responses').get().flags)[0], 'too_fast');
  const sameCode = await call(env, '/api/submit', { method: 'POST', body: g1Payload({}, { phone_norm: PHONE2 }) });
  assert.equal(sameCode.json.status, 'rejected');
  assert.match(sameCode.json.reason, /already been used/);
  const samePhone = await call(env, '/api/submit', { method: 'POST', body: g1Payload({}, { code: CODE2 }) });
  assert.equal(samePhone.json.status, 'rejected');
  assert.equal(count(db, 'responses') - Number(db.prepare("SELECT COUNT(*) n FROM responses WHERE status='rejected'").get().n), 1);
});

test('submission: referral flags are advisory (self, unknown, cap) and never reject', async () => {
  const { env, db } = freshEnv();
  const first = await call(env, '/api/submit', { method: 'POST', body: g1Payload() });
  const second = await call(env, '/api/submit', { method: 'POST', body: g1Payload({}, { code: CODE2, phone_norm: PHONE2, ref_in: first.json.ref_code }) });
  assert.equal(second.json.status, 'pending');
  const unknown = await call(env, '/api/submit', { method: 'POST', body: g1Payload({}, { code: 'SYN-0003', phone_norm: '0200000003', ref_in: 'R-FFFFFF' }) });
  assert.equal(unknown.json.status, 'rejected', 'code SYN-0003 is not in the codes table');
  db.prepare("INSERT INTO codes (code, roster_id) VALUES ('SYN-0003','r3')").run();
  const flagged = await call(env, '/api/submit', { method: 'POST', body: g1Payload({}, { code: 'SYN-0003', phone_norm: '0200000003', ref_in: 'R-FFFFFF' }) });
  assert.equal(flagged.json.status, 'review');
  assert.deepEqual(JSON.parse(db.prepare("SELECT flags FROM responses WHERE code='SYN-0003' AND status!='rejected'").get().flags), ['unknown_referral_code']);
});

test('prospect campaign that is still a draft does not accept submissions', async () => {
  const { env, db } = freshEnv();
  const res = await call(env, '/api/submit', { method: 'POST', body: g1Payload({ campaign_id: 'prospect-research' }, { respondent_type: 'prospective_member' }) });
  assert.equal(res.json.status, 'rejected');
  assert.match(res.json.reason, /not open yet/);
  assert.equal(count(db, 'responses'), 0);
});

// ---- rewards --------------------------------------------------------------

async function submitAndApprove(env, extra = {}) {
  const sub = await call(env, '/api/submit', { method: 'POST', body: g1Payload({}, extra) });
  assert.equal(sub.json.status, 'pending');
  return sub;
}

test('reward: a payout exists only after an authenticated approval, queued, GH₵10, with an idempotency key', async () => {
  const { env, db } = freshEnv();
  await submitAndApprove(env);
  assert.equal((await call(env, '/api/admin/decide', { method: 'POST', body: { ids: [1], decision: 'approve' } })).status, 401);
  assert.equal(count(db, 'payouts'), 0);
  const ok = await call(env, '/api/admin/decide', { method: 'POST', token: TOKEN, body: { ids: [1], decision: 'approve' } });
  assert.deepEqual(ok.json.results, [{ id: 1, ok: true }]);
  const p = db.prepare('SELECT kind, amount_pesewas, status, idempotency_key, phone FROM payouts').get();
  assert.deepEqual({ ...p }, { kind: 'participation', amount_pesewas: 1000, status: 'queued', idempotency_key: 'part:1', phone: PHONE });
  const again = await call(env, '/api/admin/decide', { method: 'POST', token: TOKEN, body: { ids: [1], decision: 'approve' } });
  assert.equal(again.json.results[0].ok, false);
  assert.equal(count(db, 'payouts'), 1, 'approving twice must not duplicate the payout');
});

test('reward: the budget cap blocks an approval that would pass it and creates no payout', async () => {
  const { env, db } = freshEnv({ BUDGET_GHS: '15' });
  await submitAndApprove(env);
  await submitAndApprove(env, { code: CODE2, phone_norm: PHONE2 });
  const a = await call(env, '/api/admin/decide', { method: 'POST', token: TOKEN, body: { ids: [1], decision: 'approve' } });
  assert.equal(a.json.results[0].ok, true);
  const b = await call(env, '/api/admin/decide', { method: 'POST', token: TOKEN, body: { ids: [2], decision: 'approve' } });
  assert.equal(b.json.results[0].ok, false);
  assert.match(b.json.results[0].reason, /over budget/);
  assert.equal(count(db, 'payouts'), 1);
  assert.equal(db.prepare('SELECT status FROM responses WHERE id=2').get().status, 'pending');
});

test('employee-pilot clean count excludes clean pending responses in other campaigns', async () => {
  const { env, db } = freshEnv();
  await submitAndApprove(env);
  db.prepare("INSERT INTO responses (ts,status,flags,code,answers,campaign_id,survey_version) VALUES (1,'pending','[]','SYN-OTHER','{}','prospect-research','g1')").run();
  const summary = await call(env, '/api/admin/summary', { token: TOKEN });
  assert.equal(summary.json.responses.pending, 1);
  assert.equal(summary.json.clean_pending, 1);
});

test('bulk clean approval acts only on employee-pilot responses and checks the expected count', async () => {
  const { env, db } = freshEnv();
  await submitAndApprove(env);
  db.prepare("INSERT INTO responses (ts,status,flags,code,answers,campaign_id,survey_version) VALUES (1,'pending','[]','SYN-OTHER','{}','prospect-research','g1')").run();

  const post = (expect, token = TOKEN) => call(env, '/api/admin/approve-clean', {
    method: 'POST', token, body: { expect }
  });
  assert.equal((await post(1, 'wrong')).status, 401);
  assert.equal((await post(0)).status, 409);
  assert.equal(count(db, 'payouts'), 0);
  const approved = await post(1);
  assert.equal(approved.status, 200);
  assert.deepEqual(approved.json.results, [{ id: 1, ok: true }]);
  assert.equal(db.prepare('SELECT status FROM responses WHERE id=2').get().status, 'pending');
  assert.equal(count(db, 'payouts'), 1);
  assert.equal((await post(1)).status, 409);
  assert.equal(count(db, 'payouts'), 1);
});

test('approval permits the exact synthetic budget cap and rejects a zero cap', async () => {
  for (const [budget, approved] of [['10', true], ['0', false]]) {
    const { env, db } = freshEnv({ BUDGET_GHS: budget });
    await submitAndApprove(env);
    const res = await call(env, '/api/admin/decide', {
      method: 'POST', token: TOKEN, body: { ids: [1], decision: 'approve' }
    });
    assert.equal(res.json.results[0].ok, approved);
    assert.equal(count(db, 'payouts'), Number(approved));
    assert.equal(db.prepare('SELECT status FROM responses').get().status, approved ? 'approved' : 'pending');
  }
});

test('sequential submission and approval replays do not create duplicate reward liabilities', async () => {
  const { env, db } = freshEnv();
  const payload = g1Payload();
  assert.equal((await call(env, '/api/submit', { method: 'POST', body: payload })).json.status, 'pending');
  assert.equal((await call(env, '/api/submit', { method: 'POST', body: payload })).json.status, 'rejected');
  assert.equal(count(db, 'payouts'), 0);

  const decision = { ids: [1], decision: 'approve' };
  assert.equal((await call(env, '/api/admin/decide', { method: 'POST', token: TOKEN, body: decision })).json.results[0].ok, true);
  assert.equal((await call(env, '/api/admin/decide', { method: 'POST', token: TOKEN, body: decision })).json.results[0].ok, false);
  assert.equal(count(db, 'payouts'), 1);
});

test('eligibility rejection cannot be bypassed by granting optional marketing consent', async () => {
  const { env, db } = freshEnv();
  const res = await call(env, '/api/submit', {
    method: 'POST',
    body: g1Payload({ consents: { followup: false, marketing: true, channels: ['sms'] } }, { adult: 'no' })
  });
  assert.equal(res.json.status, 'rejected');
  assert.equal(db.prepare('SELECT status FROM responses').get().status, 'rejected');
  assert.equal(count(db, 'consents'), 0);
  assert.equal(count(db, 'payouts'), 0);
});

test('reward: the Worker only exports a CSV; it holds no payment-provider code and makes no outbound request', async () => {
  const js = readFileSync(join(SRC, 'worker.js'), 'utf8');
  assert.doesNotMatch(js, /hubtel|paystack|flutterwave|mtn momo api/i);
  const realFetch = globalThis.fetch;
  let outbound = 0;
  globalThis.fetch = () => { outbound += 1; throw new Error('outbound request attempted'); };
  try {
    const { env } = freshEnv();
    await submitAndApprove(env);
    await call(env, '/api/admin/decide', { method: 'POST', token: TOKEN, body: { ids: [1], decision: 'approve' } });
    const exp = await call(env, '/api/admin/payouts/export', { method: 'POST', token: TOKEN, body: {} });
    assert.equal(exp.status, 200);
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(outbound, 0);
});

// ---- opt-out --------------------------------------------------------------

test('opt-out: suppresses the number, withdraws follow-up and marketing, and answers the same for unknown numbers', async () => {
  const { env, db } = freshEnv();
  await submitAndApprove(env);
  const known = await call(env, '/api/optout', { method: 'POST', body: { phone: PHONE } });
  const unknown = await call(env, '/api/optout', { method: 'POST', body: { phone: '0200000099' } });
  assert.equal(known.status, 200);
  assert.deepEqual(known.json, unknown.json, 'the reply must not reveal whether a number took part');
  assert.equal(Number(db.prepare('SELECT COUNT(*) n FROM suppression').get().n), 2);
  const withdrawn = db.prepare("SELECT purpose, granted FROM consents WHERE source='optout_page' ORDER BY purpose").all().map((r) => `${r.purpose}:${r.granted}`);
  assert.deepEqual(withdrawn, ['followup:0', 'marketing:0']);
  assert.equal((await call(env, '/api/optout', { method: 'POST', body: { phone: 'abc' } })).status, 400);
  assert.equal((await call(env, '/api/optout')).status, 405);
});

// ---- defects ---------------------------------------------------------------
// DEF-CAI-02 and DEF-CAI-08 are fixed in this source and not yet in the live Worker.
// DEF-CAI-09 is pinned as it behaves today; changing it waits on a decision.

test('DEF-CAI-08 fixed: a request without survey_version is refused for a campaign past v1, so no reward is earned without consent', async () => {
  const { env, db } = freshEnv();
  const legacy = {
    campaign_id: 'employee-pilot',
    seconds_total: 120,
    answers: { adult: 'yes', code: CODE, phone_norm: PHONE, network: 'mtn', plan: 'A', freq: '3-4' }
  };
  const res = await call(env, '/api/submit', { method: 'POST', body: legacy });
  assert.equal(res.json.status, 'rejected');
  assert.match(res.json.reason, /survey was updated/);
  assert.equal(count(db, 'responses'), 0);
  assert.equal(count(db, 'consents'), 0);
  assert.equal(count(db, 'payouts'), 0);
  // the same request with the current version still goes through the full rules
  const current = await call(env, '/api/submit', { method: 'POST', body: g1Payload() });
  assert.equal(current.json.status, 'pending');
});

test('a campaign that is itself still on v1 keeps the legacy path', async () => {
  const { env, db } = freshEnv();
  db.prepare("UPDATE campaigns SET survey_version='v1' WHERE id='employee-pilot'").run();
  const legacy = {
    campaign_id: 'employee-pilot',
    seconds_total: 120,
    answers: { adult: 'yes', code: CODE, phone_norm: PHONE, network: 'mtn', plan: 'A', freq: '3-4' }
  };
  assert.equal((await call(env, '/api/submit', { method: 'POST', body: legacy })).json.status, 'pending');
});

test('DEF-CAI-02 fixed: no conversion factor unless the operator sets one; the segment table then shows "not estimated"', async () => {
  const { env, db } = freshEnv();
  db.prepare("INSERT INTO responses (ts,status,code,phone,answers,intent_score,campaign_id,survey_version) VALUES (?,?,?,?,?,?,?,?)")
    .run(1, 'approved', 'SYN-LEGACY', PHONE, '{"shift":"day"}', 80, 'employee-pilot', 'v1');
  const unset = (await call(env, '/api/admin/summary', { token: TOKEN })).json;
  assert.equal(unset.conversion, null);
  assert.equal(unset.segments[0].expected_weekly_orders, null);
  const set = (await call({ ...env, CONVERSION: '0.5' }, '/api/admin/summary', { token: TOKEN })).json;
  assert.equal(set.conversion, 0.5);
  assert.equal(set.segments[0].expected_weekly_orders, 0.4);
  const adminPage = readFileSync(join(SRC, 'admin.html'), 'utf8');
  assert.match(adminPage, /uncalibrated/);
});

test('summary separates synthetic observed counts from uncalibrated scenario estimates', async () => {
  const { env, db } = freshEnv();
  db.prepare("INSERT INTO responses (ts,status,code,phone,answers,intent_score,campaign_id,survey_version) VALUES (?,?,?,?,?,?,?,?)")
    .run(1, 'approved', 'SYN-OBSERVED', PHONE, '{"shift":"day"}', 80, 'employee-pilot', 'v1');
  db.prepare("INSERT INTO responses (ts,status,code,phone,answers,intent_score,campaign_id,survey_version) VALUES (?,?,?,?,?,?,?,?)")
    .run(2, 'rejected', 'SYN-REJECTED', '', '{}', null, 'employee-pilot', 'v1');

  const uncalibrated = (await call(env, '/api/admin/summary', { token: TOKEN })).json;
  assert.deepEqual(uncalibrated.responses, { approved: 1, rejected: 1 });
  assert.equal(uncalibrated.by_campaign.filter((r) => r.campaign_id === 'employee-pilot').reduce((n, r) => n + r.n, 0), 2);
  assert.equal(uncalibrated.conversion, null);
  assert.equal(uncalibrated.segments[0].n, 1);
  assert.equal(uncalibrated.segments[0].expected_weekly_orders, null);

  const calibrated = (await call({ ...env, CONVERSION: '0.5' }, '/api/admin/summary', { token: TOKEN })).json;
  assert.deepEqual(calibrated.responses, uncalibrated.responses);
  assert.equal(calibrated.by_campaign.filter((r) => r.campaign_id === 'employee-pilot').reduce((n, r) => n + r.n, 0), 2);
  assert.equal(calibrated.segments[0].n, 1);
  assert.equal(calibrated.segments[0].expected_weekly_orders, 0.4);
});

test('KNOWN DEFECT DEF-CAI-09: an unknown invite code and a used invite code get different replies', async () => {
  const { env } = freshEnv();
  await submitAndApprove(env);
  const used = await call(env, '/api/submit', { method: 'POST', body: g1Payload({}, { phone_norm: PHONE2 }) });
  const unknown = await call(env, '/api/submit', { method: 'POST', body: g1Payload({}, { code: 'NOPE-9999', phone_norm: PHONE2 }) });
  assert.notEqual(used.json.reason, unknown.json.reason);
});

test('business positioning: new c3 consent is recorded without altering historical c2 wording or expanding optional grants', async () => {
  const { env, db } = freshEnv();
  const prior = { version: 'c2', wording: 'Original survey notice kept verbatim' };
  db.prepare("INSERT INTO consents (response_id,purpose,granted,wording_version,wording_text,channels,source,ts,campaign_id) VALUES (999,'survey_admin',1,?,?,'[]','survey',0,'employee-pilot')").run(prior.version, prior.wording);
  const config = await call(env, '/api/config?c=employee-pilot');
  const reply = await call(env, '/api/submit', { method: 'POST', body: g1Payload() });
  assert.equal(reply.json.status, 'pending');
  const old = db.prepare('SELECT wording_version,wording_text FROM consents WHERE response_id=999').get();
  assert.equal(old.wording_version, prior.version); assert.equal(old.wording_text, prior.wording);
  const fresh = db.prepare("SELECT wording_version,wording_text FROM consents WHERE response_id<>999 AND purpose='survey_admin'").get();
  assert.equal(fresh.wording_version, 'c3'); assert.equal(fresh.wording_text, config.json.consent.texts.survey_admin);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM consents WHERE response_id<>999 AND purpose IN ('followup','marketing') AND granted=1").get().n, 0);
  assert.equal(count(db, 'orders'), 0);
});
