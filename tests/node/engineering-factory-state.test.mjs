import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { initialState, transition, applyLocal } from '../../scripts/engineering-factory-state.mjs';
const base='a'.repeat(40), head='b'.repeat(40), main='c'.repeat(40);
const a={id:'a',issue:223,parent:205,agent:'Claude',branch:'a',paths:['lib/a'],resources:['schema'],requires:[],acceptance:'synthetic',status:'prepared'};
const b={...a,id:'b',issue:203,parent:200,agent:'Sunny',branch:'b',paths:['lib/b'],resources:[]};
const c={...a,id:'c',issue:232,parent:209,agent:'ChatGPT',branch:'c',paths:['lib/c'],resources:[]};
const event=(s,type,extra={})=>({id:type+'-'+s.version,version:s.version,now:1,type,actor:'coordinator',packageId:'a',...extra});
const run=(s,type,extra)=>transition(s,event(s,type,extra));
const ready=(s,id='a')=>run(s,'release',{packageId:id,base});
const claim=(s,id='a',agent='Claude')=>run(s,'claim',{packageId:id,actor:agent,base,leaseMs:100});
const submit=s=>run(s,'submit',{actor:'Claude',fence:s.packages[0].fence,base,head,pr:247,paths:['lib/a']});
const evidence={head,base,engineering:'success',business:'success',independentReview:'clean',materialFindings:0,businessSemanticReview:true,deploymentSafe:true,dependenciesCurrent:true,receipt:'verified evidence'};
test('prepared is not ready; dependency must have exact evidence',()=>{
  let s=initialState([{...a,requires:['E1']}]);
  assert.throws(()=>ready(s),/DEPENDENCIES/);
  assert.throws(()=>run(s,'dependency-accepted',{dependency:'E1'}),/EVIDENCE/);
  s=run(s,'dependency-accepted',{dependency:'E1',evidenceSha:base});
  assert.equal(ready(s).packages[0].status,'ready');
});
test('claims are exclusive by path, resource, branch and agent',()=>{
  for(const conflict of [{paths:['lib/a/child']},{resources:['schema']},{branch:'a'},{agent:'Claude'}]){
    let s=claim(ready(ready(initialState([a,{...b,...conflict}]),'b')));
    assert.throws(()=>claim(s,'b',conflict.agent??'Sunny'),/CONFLICT/);
  }
});
test('parent/child conflict is refused',()=>{
  let s=claim(ready(ready(initialState([a,{...b,issue:205}]),'b')));
  assert.throws(()=>claim(s,'b','Sunny'),/CONFLICT/);
});
test('one feature stream per agent; stale and duplicate events',()=>{
  let s=ready(initialState([a,b,c]));
  const e=event(s,'claim',{actor:'Claude',base,leaseMs:100});
  const n=transition(s,e);
  assert.equal(transition(n,e),n);
  assert.throws(()=>transition(n,{...e,actor:'Sunny'}),/DUPLICATE_EVENT_CONFLICT/);
  assert.throws(()=>transition(n,{...e,id:'new'}),/STALE/);
  assert.throws(()=>claim(ready(n,'b'),'b','Copilot'),/NOT_ELIGIBLE/);
});
test('expired claim holds resources until reconciled, stale fence refused',()=>{
  let s=claim(ready(initialState([a,{...b,resources:['schema']}])));
  s=run(s,'expire',{now:101}); assert.equal(s.packages[0].status,'recovery');
  assert.throws(()=>claim(ready(s,'b'),'b','Sunny'),/CONFLICT/);
  assert.throws(()=>run(s,'recover',{noActiveWriter:false,receipt:'x'}),/EVIDENCE/);
  s=run(s,'recover',{noActiveWriter:true,receipt:'verified stop'});
  s=claim(ready(s));
  assert.throws(()=>run(s,'submit',{actor:'Claude',fence:2,base,head,pr:247,paths:['lib/a']}),/FENCE/);
});
test('submission scope and exact base enforced',()=>{
  const s=claim(ready(initialState([a])));
  assert.throws(()=>run(s,'submit',{actor:'Claude',fence:s.packages[0].fence,base,head,pr:247,paths:['lib/a/../b']}),/INVALID/);
  assert.equal(submit(s).packages[0].status,'review');
});
test('every acceptance gate required; release only verified integrated',()=>{
  const s=submit(claim(ready(initialState([a]))));
  for(const [key,value] of Object.entries({engineering:'skipped',business:'failure',independentReview:'pending',materialFindings:1,businessSemanticReview:false,deploymentSafe:false,dependenciesCurrent:false,head:main,base:main,receipt:''})){
    assert.throws(()=>run(s,'accept',{head,base,evidence:{...evidence,[key]:value}}),/GATES/);
  }
  const n=run(s,'accept',{head,base,evidence});
  assert.throws(()=>run(n,'integrated',{head,base,main,postMergeCI:'pending',receipt:'x'}),/EVIDENCE/);
  assert.equal(run(n,'integrated',{head,base,main,postMergeCI:'success',receipt:'verified'}).packages[0].status,'integrated');
});
test('local persistence rejects concurrent writers and stale versions',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'wfc-factory-'));const file=join(dir,'state.json');
  try {
    let s=initialState([a]);await writeFile(file,JSON.stringify(s));
    const e=event(s,'release',{base});
    const outcomes=await Promise.allSettled([applyLocal(file,0,e),applyLocal(file,0,{...e,id:'other'})]);
    assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
    assert.equal(JSON.parse(await readFile(file,'utf8')).version,1);
    await assert.rejects(applyLocal(file,0,e),/STALE/);
    await writeFile(file+'.lock','simulated interrupted writer');
    await assert.rejects(applyLocal(file,1,event({...s,version:1},'claim',{actor:'Claude',base,leaseMs:10})),/LOCKED/);
  } finally {await rm(dir,{recursive:true,force:true});}
});
test('prepared live-board successor proposals remain unclaimed and gated',async()=>{
  const doc=JSON.parse(await readFile(new URL('../../docs/consolidation/WFC-MA-002-prepared-packages.json',import.meta.url),'utf8'));
  const s=initialState(doc.packages);
  assert.equal(s.packages.length,3);
  assert.ok(s.packages.every(x=>x.status==='prepared'));
  for(const p of s.packages) assert.throws(()=>run(s,'release',{base,packageId:p.id}),/DEPENDENCIES/);
});
