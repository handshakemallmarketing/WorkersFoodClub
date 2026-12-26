import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../../api/offer-intent-verify.js';
import {sha} from '../../lib/offer-intent-db.js';

function response(){const out={statusCode:null,body:null};return{out,setHeader(){},status(c){out.statusCode=c;return this},json(b){out.body=b;return this}}}
const NOW=Date.parse('2026-12-26T12:00:00Z');
function world({code='123456',expiresInMs=600000,state='OPEN',attempts=0,known=true}={}){
  const ch=known?{challenge_id:'c:1',lead_id:'lead:1',code_hash:sha(code),attempts,state,expires_at:new Date(NOW+expiresInMs).toISOString(),created_at:new Date(NOW-60000).toISOString()}:null;
  const lead={verified_at:null};const resp={verified_at:null,updatedBefore:null};
  const sql=async(strings,...values)=>{
    const text=strings.join('?');
    if(text.includes('record_offer_intent_rate_limit'))return[{allowed:true}];
    if(text.includes('FROM guest_intent_challenge'))return ch?[{...ch}]:[];
    if(text.includes('SET attempts=attempts+1')){ch.attempts+=1;if(ch.attempts>=5)ch.state='REVOKED';return[{attempts:ch.attempts,state:ch.state}];}
    if(text.includes("SET state='USED'")){ch.state='USED';return[{challenge_id:ch.challenge_id}];}
    if(text.includes('UPDATE guest_intent_lead SET verified_at')){lead.verified_at=values[0];return[{lead_id:'lead:1'}];}
    if(text.includes('UPDATE offer_intent_response SET verified_at')){resp.verified_at=values[0];resp.updatedBefore=values[2];return[];}
    throw new Error('UNEXPECTED_QUERY: '+text);
  };
  return{sql,ch,lead,resp};
}
const opts=sql=>({env:{VERCEL_ENV:'preview'},sql,now:NOW});
const post=body=>({method:'POST',headers:{},body});

test('correct code verifies the lead and uses the challenge',async()=>{
  const w=world(),r=response();
  await handler(post({phone:'0241234567',code:'123456'}),r,opts(w.sql));
  assert.deepEqual([r.out.statusCode,r.out.body],[200,{ok:true,verified:true}]);
  assert.ok(w.lead.verified_at);assert.equal(w.ch.state,'USED');
  assert.ok(w.resp.verified_at,'answers sent with this code become verified');
  assert.equal(w.resp.updatedBefore,new Date(NOW-60000).toISOString(),'only answers saved up to the code send time');
});
test('wrong code is refused and counted',async()=>{
  const w=world(),r=response();
  await handler(post({phone:'0241234567',code:'000000'}),r,opts(w.sql));
  assert.equal(r.out.statusCode,401);assert.equal(r.out.body.error,'CHALLENGE_INVALID');assert.equal(w.ch.attempts,1);assert.equal(w.lead.verified_at,null);
});
test('after five wrong tries even the right code is locked out',async()=>{
  const w=world();
  for(let i=0;i<5;i++)await handler(post({phone:'0241234567',code:'000000'}),response(),opts(w.sql));
  const r=response();await handler(post({phone:'0241234567',code:'123456'}),r,opts(w.sql));
  assert.equal(r.out.statusCode,429);assert.equal(r.out.body.error,'CHALLENGE_LOCKED');assert.equal(w.lead.verified_at,null);
});
test('expired code is refused',async()=>{
  const w=world({expiresInMs:-1000}),r=response();
  await handler(post({phone:'0241234567',code:'123456'}),r,opts(w.sql));
  assert.equal(r.out.statusCode,401);assert.equal(w.lead.verified_at,null);
});
test('unknown phone answers exactly like a wrong code',async()=>{
  const a=response(),b=response();
  await handler(post({phone:'0241234567',code:'000000'}),a,opts(world({known:false}).sql));
  await handler(post({phone:'0241234567',code:'000000'}),b,opts(world().sql));
  assert.deepEqual([a.out.statusCode,a.out.body],[b.out.statusCode,b.out.body]);
});
test('a used challenge cannot be used again',async()=>{
  const w=world({state:'USED'}),r=response();
  await handler(post({phone:'0241234567',code:'123456'}),r,opts(w.sql));
  assert.equal(r.out.statusCode,401);assert.equal(w.lead.verified_at,null);
});
test('malformed phone or code is a 400',async()=>{
  for(const body of [{phone:'12',code:'123456'},{phone:'0241234567',code:'abc'}]){
    const r=response();await handler(post(body),r,opts(world().sql));assert.equal(r.out.statusCode,400);
  }
});
