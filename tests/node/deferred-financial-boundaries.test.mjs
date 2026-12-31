import assert from 'node:assert/strict';
import test from 'node:test';
import { apiCapabilityRegistry } from '../../lib/api-capability-registry.js';
import receipt from '../../api/item-credit-repayment-sandbox.js';
import subscription from '../../api/membership-subscription-pay-sandbox.js';

function response() {
  const out = {};
  const res = { setHeader() { return this; }, status(v) { out.status = v; return this; }, json(v) { out.body = v; return this; } };
  return { out, res };
}

test('I1 synthetic receipt and subscription settlement reject production and unknown environment before touching SQL', async () => {
  let sqlCalls = 0;
  const sql = async () => { sqlCalls++; throw new Error('unexpected write'); };
  for (const APP_ENV of ['production', '', 'staging']) {
    for (const [handler, error] of [[receipt, 'SANDBOX_REPAYMENT_REQUIRES_PREVIEW'], [subscription, APP_ENV === 'production' ? 'SANDBOX_PAYMENT_DISABLED_IN_PRODUCTION' : 'SANDBOX_PAYMENT_REQUIRES_PREVIEW']]) {
      const {out, res} = response();
      await handler({method:'POST', headers:{authorization:'Bearer wfc_synthetic'}, body:{}}, res, {env:{APP_ENV}, sql});
      assert.equal(out.status, 403);
      assert.equal(out.body.error, error);
    }
  }
  assert.equal(sqlCalls, 0);
});

test('I1 synthetic receipts and subscription settlement reject absent credentials without any SQL', async () => {
  let sqlCalls = 0;
  const sql = async () => { sqlCalls++; throw new Error('unexpected write'); };
  for (const handler of [receipt, subscription]) {
    const {out, res} = response();
    await handler({method:'POST', headers:{}, body:{}}, res, {env:{APP_ENV:'preview'}, sql});
    assert.equal(out.status, 401);
    assert.equal(out.body.error, 'MEMBER_SESSION_REQUIRED');
  }
  assert.equal(sqlCalls, 0);
});

function resolve(path, method, environment = 'production') {
  return apiCapabilityRegistry.resolve({path, method, environment, dispatcher:{kind:'handler',source:`api/${path.split('/').pop()}.js`}});
}

test('I1 current dispatch refuses unregistered finance mutations and preview-only receipt in production', () => {
  // Characterization of known current containment/parity gaps, not endorsement of a
  // permanent method policy or authority to enable them. I2 must reconcile the
  // governing decisions and the entire actor/effects matrix before changing these.
  for (const [path, method] of [
    ['/api/item-credit-receivables','POST'],
    ['/api/cagd-enrollment','POST'],
    ['/api/promotions','PATCH'],
    ['/api/promotion-compliance','POST'],
  ]) {
    assert.equal(resolve(path, method).status, 405, path);
    assert.equal(resolve(path, method, 'preview').status, 405, path);
  }
  assert.equal(resolve('/api/item-credit-repayment-sandbox','POST').status, 503);
  assert.equal(resolve('/api/item-credit-repayment-sandbox','POST','preview').ok, true);
});
