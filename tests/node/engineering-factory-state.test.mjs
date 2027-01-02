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

// The protocol is tested against an atomic local Git ref, not a hosted control plane.
import { applyShared } from '../../scripts/engineering-factory-cas.mjs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const exec=promisify(execFile);
test('shared protocol: two independent writers racing on a Git ref cannot both reserve',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'wfc-cas-'));
  const ref='refs/heads/coordination-fixture';
  const git=async(...args)=>(await exec('git',['-C',dir,...args])).stdout.trim();
  try{
    await git('init','--quiet'); await git('config','user.name','Fixture'); await git('config','user.email','fixture@example.invalid');
    const make=async(state,parent)=>{
      await writeFile(join(dir,'state.json'),JSON.stringify(state));
      const blob=await git('hash-object','-w','state.json');
      // Build the tree in the Git index serially; candidates are distinct children.
      await git('update-index','--add','--cacheinfo','100644',blob,'state.json');
      const tree=await git('write-tree');
      return {sha:await git('commit-tree',tree,...(parent?['-p',parent]:[]),'-m','fixture '+state.events.at(-1)?.id),parent};
    };
    const s=ready(ready(initialState([a,b]),'b'));
    const root=await make(s); await git('update-ref',ref,root.sha);
    const readSnapshot=async()=>{const sha=await git('rev-parse',ref);return {sha,state:JSON.parse(await git('show',sha+':state.json'))};};
    let queue=Promise.resolve(); let count=0; let release;
    const barrier=new Promise(r=>{release=r;});
    const createCandidate=({parent,state})=>{const task=queue.then(()=>make(state,parent));queue=task.then(()=>{});return task;};
    const compareAndSwap=async({expected,sha})=>{if(++count===2)release(); await barrier;
      try{await git('update-ref',ref,sha,expected);return true;}catch{return false;}};
    const adapter={readSnapshot,createCandidate,compareAndSwap};
    const e1=event(s,'claim',{id:'claim-one',actor:'Claude',base,leaseMs:100});
    const e2=event(s,'claim',{id:'claim-two',packageId:'b',actor:'Sunny',base,leaseMs:100});
    const results=await Promise.all([applyShared(adapter,e1),applyShared(adapter,e2)]);
    assert.equal(results.filter(x=>x.status==='APPLIED').length,1);
    assert.equal(results.filter(x=>x.status==='CONFLICT').length,1);
    const current=await readSnapshot();
    assert.equal(current.state.packages.filter(x=>x.status==='claimed').length,1);
    const winner=current.state.events.at(-1).id==='claim-one'?e1:e2;
    assert.equal((await applyShared(adapter,winner)).status,'ALREADY_APPLIED');
    await assert.rejects(applyShared(adapter,{...winner,actor:'ChatGPT'}),/DUPLICATE_EVENT_CONFLICT/);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('shared protocol reconciles lost acknowledgement without another mutation',async()=>{
  const s=ready(initialState([a]));let snapshot={sha:base,state:s},writes=0,candidate;
  const e=event(s,'claim',{actor:'Claude',base,leaseMs:100});
  const adapter={readSnapshot:async()=>snapshot,createCandidate:async({parent,state})=>{candidate=state;return {sha:head,parent};},
    compareAndSwap:async()=>{writes++;snapshot={sha:head,state:candidate};throw Error('lost ack');}};
  assert.equal((await applyShared(adapter,e)).status,'RECONCILED_APPLIED');assert.equal(writes,1);
  assert.equal((await applyShared(adapter,e)).status,'ALREADY_APPLIED');assert.equal(writes,1);
});
test('shared protocol fails closed on ambiguous result or malformed candidate',async()=>{
  const s=ready(initialState([a]));let writes=0;
  const e=event(s,'claim',{actor:'Claude',base,leaseMs:100});
  const adapter={readSnapshot:async()=>({sha:base,state:s}),createCandidate:async({parent})=>({sha:head,parent}),
    compareAndSwap:async()=>{writes++;throw Error('network');}};
  assert.equal((await applyShared(adapter,e)).status,'OUTCOME_UNKNOWN');assert.equal(writes,1);
  await assert.rejects(applyShared({...adapter,createCandidate:async()=>({sha:head,parent:main})},e),/INVALID_COORDINATION_CANDIDATE/);
  assert.equal(writes,1);
});
