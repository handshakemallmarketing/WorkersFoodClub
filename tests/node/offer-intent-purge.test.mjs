import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import handler from '../../api/offer-intent-purge.js';

function response(){const out={statusCode:null,body:null};return{out,setHeader(){},status(c){out.statusCode=c;return this},json(b){out.body=b;return this}}}
const NOW=Date.parse('2026-12-26T00:00:00Z'),DAY=864e5;
const env={APP_ENV:'preview',PRODUCTION_APPLICATION_ACCESS_ENABLED:'true',CRON_SECRET:'x'.repeat(40)};
const req=(secret)=>({method:'GET',headers:secret?{authorization:'Bearer '+secret}:{}});

test('cron without the secret is refused and touches nothing',async()=>{
  const calls=[];const r=response();
  await handler(req(),r,{env,now:NOW,sql:async(s)=>{calls.push(s.join('?'));return[]}});
  assert.equal(r.out.statusCode,401);assert.equal(calls.length,0);
});
test('unverified leads go after 30 days, verified after 365, by last_seen_at',async()=>{
  const calls=[];const r=response();
  await handler(req(env.CRON_SECRET),r,{env,now:NOW,sql:async(s,...v)=>{calls.push({t:s.join('?'),v});return[{lead_id:'a'},{lead_id:'b'}]}});
  assert.equal(r.out.statusCode,200);assert.deepEqual(r.out.body,{ok:true,deleted:{leads:2}});
  const d=calls.find(c=>c.t.includes('DELETE FROM guest_intent_lead'));
  assert.match(d.t,/verified_at IS NULL AND last_seen_at</);assert.match(d.t,/verified_at IS NOT NULL AND last_seen_at</);
  assert.ok(d.v.includes(new Date(NOW-30*DAY).toISOString()));
  assert.ok(d.v.includes(new Date(NOW-365*DAY).toISOString()));
});
test('the daily job is defined for a Railway cron owner',()=>{
  const v=JSON.parse(fs.readFileSync(new URL('../../config/jobs.json',import.meta.url),'utf8'));
  assert.ok(v.jobs.some(c=>c.path==='/api/offer-intent-purge'&&c.owner==='railway-cron'),'defined, with a single Railway scheduler owner; nothing is scheduled by the file');
});
