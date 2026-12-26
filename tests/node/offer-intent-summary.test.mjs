import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import summary from '../../api/offer-intent-summary.js';
import view from '../../api/offer-view.js';
import offers from '../../api/member-offers.js';

function response(){const out={statusCode:null,body:null};return{out,setHeader(){},status(c){out.statusCode=c;return this},json(b){out.body=b;return this}}}
const src=f=>fs.readFileSync(new URL('../../api/'+f,import.meta.url),'utf8');

const row={offer_id:'offer-1',name:'Rice 25kg',status:'COMING_SOON',verified_quantity:'12',views:'40',guest_unverified:'3',guest_verified:'2',member:'5',commitments:'4',qualified_commitments:'1'};

test('summary returns the funnel per offer with no identities',async()=>{
  const r=response();
  await summary({method:'GET',headers:{}},r,{env:{VERCEL_ENV:'preview'},requireAuth:async()=>({actorId:'op'}),sql:async()=>[row]});
  assert.equal(r.out.statusCode,200);
  assert.deepEqual(r.out.body.offers[0],{offerId:'offer-1',name:'Rice 25kg',status:'COMING_SOON',views:40,verifiedQuantity:12,taps:{guestUnverified:3,guestVerified:2,member:5},commitments:4,qualifiedCommitments:1});
  assert.ok(!/phone|"name":"Ama/i.test(JSON.stringify(r.out.body)));
});
test('summary needs an operator',async()=>{
  const r=response();
  await summary({method:'GET',headers:{}},r,{env:{VERCEL_ENV:'preview'},requireAuth:async(q,s)=>{s.status(401).json({ok:false});return null},sql:async()=>{throw new Error('must not query')}});
  assert.equal(r.out.statusCode,401);
});
test('summary reads with the fulfillment scope and counts a verified guest who later joined as a member',()=>{
  const s=src('offer-intent-summary.js');
  assert.match(s,/operator:fulfillment\.manage/);assert.match(s,/FULFILLMENT_CAPABLE_OPERATORS/);
  assert.match(s,/membership_application/);assert.match(s,/resulting_membership_id/);
  assert.doesNotMatch(s,/SELECT[^`]*\bl\.name\b/);
});
test('a view is counted without storing any person',async()=>{
  const calls=[];const sql=async(st,...v)=>{const t=st.join('?');calls.push({t,v});return t.includes('record_offer_intent_rate_limit')?[{allowed:true}]:[]};
  const r=response();await view({method:'POST',headers:{},body:{offerId:'offer-1'}},r,{env:{VERCEL_ENV:'preview'},sql,now:Date.parse('2026-12-26T00:00:00Z')});
  assert.equal(r.out.statusCode,200);
  const w=calls.find(c=>c.t.includes('INSERT INTO offer_view_daily'));assert.ok(w);assert.match(w.t,/ON CONFLICT \(offer_id,day\) DO UPDATE SET views=offer_view_daily\.views\+1/);
});
test('a rate-limited view writes nothing but answers the same',async()=>{
  const calls=[];const sql=async(st)=>{const t=st.join('?');calls.push(t);return[{allowed:false}]};
  const r=response();await view({method:'POST',headers:{},body:{offerId:'offer-1'}},r,{env:{VERCEL_ENV:'preview'},sql});
  assert.equal(r.out.statusCode,200);assert.ok(!calls.some(t=>t.includes('INSERT INTO offer_view_daily')));
});
test('public offers carry interestCount and nothing identifying, and survive a missing intent table',async()=>{
  const offerRow={offer_id:'offer-1',name:'Rice',description:'d',unit_quantity:'25',unit:'kg',price_minor:'1000',currency:'GHS',fulfillment_method:'PICKUP',status:'OPEN',sort_order:1,min_order_quantity:null,max_order_quantity:null,campaign_capacity:null,updated_at:'2026-12-26'};
  const mk=fail=>async(st)=>{const t=st.join('?');if(t.includes('offer_intent_response')){if(fail)throw new Error('relation does not exist');return[{offer_id:'offer-1',n:'7'}];}return[offerRow]};
  const run=async fail=>{const r=response();await offers({method:'GET',headers:{}},r,{sql:mk(fail),env:{DATABASE_URL:'x'}});return r.out};
  const ok=await run(false);assert.equal(ok.body.offers[0].interestCount,7);
  const down=await run(true);assert.equal(down.statusCode,200);assert.equal(down.body.offers[0].interestCount,0);
  assert.ok(!/phone|lead/i.test(JSON.stringify(ok.body)));
});
