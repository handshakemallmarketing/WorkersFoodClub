import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../../api/offer-intent.js';
import {GENERIC_REPLY} from '../../lib/offer-intent-policy.js';

function response(){const out={statusCode:null,body:null};return{out,setHeader(){},status(c){out.statusCode=c;return this},json(b){out.body=b;return this}}}
function fakeSql({limited=false,offerStatus='OPEN',verified=false}={}){
  const calls=[];
  const sql=async(strings,...values)=>{
    const text=strings.join('?');calls.push({text,values});
    if(text.includes('record_offer_intent_rate_limit'))return[{allowed:!limited}];
    if(text.includes('FROM preview_member_offer'))return offerStatus?[{status:offerStatus}]:[];
    if(text.includes('INSERT INTO guest_intent_lead'))return[{lead_id:'lead:1',verified_at:verified?'2026-12-26T00:00:00Z':null}];
    if(text.includes('INSERT INTO offer_intent_response'))return[{response_id:'r:1'}];
    if(text.includes("SET state='REVOKED'"))return[];
    if(text.includes('INSERT INTO guest_intent_challenge'))return[{challenge_id:'c:1'}];
    throw new Error('UNEXPECTED_QUERY: '+text);
  };
  sql.calls=calls;
  sql.writes=()=>calls.filter(c=>/INSERT INTO (guest_intent_lead|offer_intent_response)/.test(c.text));
  return sql;
}
const guest={offerId:'offer-1',name:'Ama Mensah',phone:'024 123 4567'};
const opts=(sql,extra={})=>({env:{VERCEL_ENV:'preview'},sql,code:123456,deliverChallenge:async()=>{},now:Date.parse('2026-12-26T00:00:00Z'),...extra});
const post=(body,headers={})=>({method:'POST',headers,body});

test('rejects non-POST',async()=>{const r=response();await handler({method:'GET',headers:{}},r,opts(fakeSql()));assert.equal(r.out.statusCode,405)});
test('production blocks writes unless enabled',async()=>{
  const sql=fakeSql(),r=response();
  await handler(post(guest),r,opts(sql,{env:{VERCEL_ENV:'production'}}));
  assert.equal(r.out.statusCode,403);assert.equal(r.out.body.error,'OFFER_INTENT_DISABLED_IN_PRODUCTION');assert.equal(sql.calls.length,0);
});
test('guest without a name or a phone stores nothing',async()=>{
  for(const body of [{offerId:'offer-1',phone:'0241234567'},{offerId:'offer-1',name:'Ama'}]){
    const sql=fakeSql(),r=response();await handler(post(body),r,opts(sql));
    assert.equal(r.out.statusCode,400);assert.equal(sql.calls.length,0);
  }
});
test('unknown or closed offer is refused and nothing is stored',async()=>{
  for(const offerStatus of [null,'CLOSED']){
    const sql=fakeSql({offerStatus}),r=response();await handler(post(guest),r,opts(sql));
    assert.equal(r.out.statusCode,409);assert.equal(r.out.body.error,'OFFER_NOT_OPEN');assert.equal(sql.writes().length,0);
  }
});
test('two phone formats make the same lead',async()=>{
  const a=fakeSql(),b=fakeSql();
  await handler(post(guest),response(),opts(a));
  await handler(post({...guest,phone:'+233241234567'}),response(),opts(b));
  const phone=s=>s.calls.find(c=>c.text.includes('INSERT INTO guest_intent_lead')).values.find(v=>typeof v==='string'&&v.startsWith('+')||/^\d{9,15}$/.test(String(v)));
  assert.equal(phone(a),phone(b));
});
test('reply is identical for a new phone, a verified phone and a rate-limited call',async()=>{
  const replies=[];
  for(const o of [{},{verified:true},{limited:true}]){const r=response();await handler(post(guest),r,opts(fakeSql(o)));replies.push([r.out.statusCode,r.out.body]);}
  assert.deepEqual(replies[0],[200,GENERIC_REPLY]);assert.deepEqual(replies[1],replies[0]);assert.deepEqual(replies[2],replies[0]);
});
test('rate-limited call stores nothing',async()=>{const sql=fakeSql({limited:true});await handler(post(guest),response(),opts(sql));assert.equal(sql.writes().length,0)});
test('every guest save sends a fresh code, even for a phone that was verified before',async()=>{
  let sent=0;const deliverChallenge=async()=>{sent++};
  await handler(post(guest),response(),opts(fakeSql(),{deliverChallenge}));
  await handler(post(guest),response(),opts(fakeSql({verified:true}),{deliverChallenge}));
  assert.equal(sent,2);
});
test('knowing a verified phone does not keep an answer verified or let a stranger rename the lead',async()=>{
  const sql=fakeSql({verified:true});await handler(post(guest),response(),opts(sql));
  const lead=sql.calls.find(c=>c.text.includes('INSERT INTO guest_intent_lead')).text;
  assert.match(lead,/name=CASE WHEN guest_intent_lead\.verified_at IS NULL THEN EXCLUDED\.name ELSE guest_intent_lead\.name END/);
  const resp=sql.calls.find(c=>c.text.includes('INSERT INTO offer_intent_response')).text;
  assert.match(resp,/verified_at=NULL/);
});
test('rate-limit rows carry hashed keys, never the raw phone or IP, and use the intent function',async()=>{
  const sql=fakeSql();await handler(post({...guest,phone:'0241234567'}),response(),opts(sql));
  const limits=sql.calls.filter(c=>c.text.includes('record_offer_intent_rate_limit'));
  assert.equal(limits.length,2);
  for(const c of limits)assert.ok(c.values.some(v=>/^[0-9a-f]{64}$/.test(String(v))));
  assert.ok(limits.every(c=>!c.values.some(v=>String(v).includes('241234567'))));
  assert.ok(!sql.calls.some(c=>/\brecord_rate_limit_event\b/.test(c.text)));
});
test('the code is stored hashed, never in clear',async()=>{
  const sql=fakeSql();await handler(post(guest),response(),opts(sql));
  const c=sql.calls.find(x=>x.text.includes('INSERT INTO guest_intent_challenge'));
  assert.ok(c.values.every(v=>v!==123456&&v!=='123456'));
  assert.ok(c.values.some(v=>/^[0-9a-f]{64}$/.test(String(v))));
});
test('a failed text send still returns the generic reply',async()=>{
  const r=response();
  await handler(post(guest),r,opts(fakeSql(),{deliverChallenge:async()=>{throw Object.assign(new Error('boom'),{code:'X'})}}));
  assert.deepEqual([r.out.statusCode,r.out.body],[200,GENERIC_REPLY]);
});
test('member save needs no name or phone and writes participant_id',async()=>{
  const sql=fakeSql(),r=response();
  const requireAuth=async()=>({actorId:'participant:1'});
  await handler(post({offerId:'offer-1'},{authorization:'Bearer wfc_x'}),r,opts(sql,{requireAuth}));
  assert.equal(r.out.statusCode,200);assert.equal(r.out.body.saved,true);
  const w=sql.calls.find(c=>c.text.includes('INSERT INTO offer_intent_response'));
  assert.ok(w.values.includes('participant:1'));assert.ok(!sql.calls.some(c=>c.text.includes('guest_intent_lead')));
});
test('no name or phone reaches console output',async()=>{
  const seen=[];const orig=console.error;console.error=(...a)=>seen.push(JSON.stringify(a));
  try{await handler(post(guest),response(),opts(fakeSql(),{deliverChallenge:async()=>{throw new Error('boom')}}));}finally{console.error=orig;}
  const all=seen.join(' ');assert.ok(!all.includes('Ama Mensah')&&!all.includes('241234567'));
});
