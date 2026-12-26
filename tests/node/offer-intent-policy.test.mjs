import test from 'node:test';
import assert from 'node:assert/strict';
import {GENERIC_REPLY,RETENTION_DAYS,writesEnabled,validateGuestAnswer} from '../../lib/offer-intent-policy.js';

const env={VERCEL_ENV:'preview'};
const ok={offerId:'offer-1',name:'Ama Mensah',phone:'024 123 4567'};
const code=(f)=>{try{f();}catch(e){return e.code;}return null;};

test('writes are enabled in preview, blocked in production unless flagged',()=>{
  assert.equal(writesEnabled({VERCEL_ENV:'preview'}),true);
  assert.equal(writesEnabled({VERCEL_ENV:'production'}),false);
  assert.equal(writesEnabled({VERCEL_ENV:'production',OFFER_INTENT_WRITES_ENABLED:'true'}),true);
});
test('name is required and at most 120 characters',()=>{
  assert.equal(code(()=>validateGuestAnswer({...ok,name:''},env)),'NAME_REQUIRED');
  assert.equal(code(()=>validateGuestAnswer({...ok,name:'x'.repeat(121)},env)),'NAME_REQUIRED');
});
test('phone must be valid',()=>{
  assert.equal(code(()=>validateGuestAnswer({...ok,phone:'12'},env)),'PHONE_INVALID');
});
test('quantity must be positive when given',()=>{
  assert.equal(code(()=>validateGuestAnswer({...ok,quantity:0},env)),'QUANTITY_INVALID');
  assert.equal(code(()=>validateGuestAnswer({...ok,quantity:-1},env)),'QUANTITY_INVALID');
  assert.equal(validateGuestAnswer({...ok,quantity:2},env).quantity,2);
  assert.equal(validateGuestAnswer(ok,env).quantity,null);
});
test('offer id must be well formed',()=>{
  assert.equal(code(()=>validateGuestAnswer({...ok,offerId:'bad id!'},env)),'OFFER_ID_INVALID');
});
test('two phone formats give the same normalized number',()=>{
  const a=validateGuestAnswer(ok,env).phoneNormalized;
  const b=validateGuestAnswer({...ok,phone:'+233241234567'},env).phoneNormalized;
  assert.equal(a,b);
});
test('constants',()=>{
  assert.equal(GENERIC_REPLY.message,'Thanks, we have your answer. If the number is valid, a code has been sent.');
  assert.deepEqual(RETENTION_DAYS,{unverified:30,verified:365});
});
