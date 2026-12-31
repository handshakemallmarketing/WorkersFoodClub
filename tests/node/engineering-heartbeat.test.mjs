import test from 'node:test';
import assert from 'node:assert/strict';
import { collectHeartbeat, latestGate, readReview, renderHeartbeat, createGitHubReader } from '../../scripts/engineering-heartbeat.mjs';

const main = 'a'.repeat(40), head = 'b'.repeat(40), other = 'c'.repeat(40);
const workflow = (name, sha, conclusion, id=1, extra={}) => ({name,head_sha:sha,status:conclusion ? 'completed':'in_progress',conclusion,id,created_at:'2026-12-31T12:00:00Z',run_attempt:1,...extra});
const bot = (sha, findings=false) => ({user:{login:'chatgpt-codex-connector[bot]'},body:'<!-- codex-review-state:v1 '+JSON.stringify({code_review:{commit_sha:sha,status:'completed',has_any_findings:findings,has_unresolved_findings:findings}})+' -->'});

test('latest exact-head gate never borrows an older or different head pass',()=>{
 const runs=[workflow('constitutional-conformance',head,'success',1),workflow('constitutional-conformance',head,null,2),workflow('constitutional-conformance',other,'success',3)];
 assert.equal(latestGate(runs,'constitutional-conformance',head).state,'PENDING');
 assert.equal(latestGate(runs,'business-plan-conformity',head).state,'MISSING');
 assert.equal(latestGate([workflow('x',head,'skipped')],'x',head).state,'SKIPPED');
 assert.equal(latestGate([workflow('x',head,'failure')],'x',head).state,'FAIL');
});

test('only current genuine Codex review summary can claim clean',()=>{
 assert.equal(readReview([bot(other)],head),'STALE');
 assert.equal(readReview([{...bot(head),user:{login:'random-user'}}],head),'MISSING');
 assert.equal(readReview([bot(head,true)],head),'FINDINGS');
 assert.equal(readReview([bot(head,false)],head),'CLEAN');
 assert.equal(readReview([bot(head,false),{...bot(other),updated_at:'2026-12-31T14:00:00Z'}],head),'STALE');
});

test('complete live read separates main/PR checks, base, draft and open issues',async()=>{
 const calls=[];
 const repo={id:1359601712};
 const mainRun={repository:repo,head_repository:repo,head_branch:'main',event:'push'};
 const prRun={repository:repo,head_repository:repo,event:'pull_request',pull_requests:[{number:239,head:{sha:head,repo},base:{ref:'main',sha:main,repo}}]};
 const read=async(path)=>{
  calls.push(path);
  if(path==='/branches/main')return {commit:{sha:main},protected:false};
  if(path.startsWith('/pulls?'))return [{number:239,draft:true,head:{sha:head,repo},base:{ref:'main',sha:main,repo}}];
  if(path.startsWith('/issues?'))return [{number:200},{number:222},{number:239,pull_request:{}}];
  if(path.startsWith('/compare/'))return {status:'ahead'};
  if(path.startsWith('/actions/runs?')&&path.includes(main))return {workflow_runs:[workflow('constitutional-conformance',main,'success',11,mainRun)]};
  if(path.startsWith('/actions/runs?')&&path.includes(head))return {workflow_runs:[workflow('constitutional-conformance',head,'success',12,prRun),workflow('business-plan-conformity',head,'success',13,prRun),workflow('PR186 isolated browser regression',head,'skipped',14,prRun)]};
  if(path.startsWith('/issues/239/comments?'))return [bot(head)];
  throw Error('unexpected '+path);
 };
 const h=await collectHeartbeat(read,()=>new Date('2026-12-31T18:30:00Z'));
 assert.equal(h.main.sha,main); assert.equal(h.main.engineering.state,'PASS');
 assert.equal(h.openIssueCount,2); assert.deepEqual(h.openTracked,[200,222]); assert.equal(h.prs[0].baseState,'CURRENT');
 assert.equal(h.prs[0].business.state,'PASS'); assert.equal(h.prs[0].draft,true); assert.equal(h.prs[0].review,'CLEAN');
 assert.equal(h.prs[0].browser.state,'SKIPPED'); assert.match(renderHeartbeat(h),/DRAFT/); assert.match(renderHeartbeat(h),/NOT CERTIFIED/);
 assert.ok(calls.every(p=>p.startsWith('/')));
});

test('missing read or moving main fails the heartbeat rather than claiming stale success',async()=>{
 await assert.rejects(collectHeartbeat(async()=>{throw Error('HTTP 403 /branches/main')}),/HTTP 403/);
 let branchCalls=0;
 const read=async(path)=>{
  if(path==='/branches/main')return {commit:{sha:++branchCalls===1?main:other},protected:false};
  if(path.startsWith('/actions/runs?'))return {workflow_runs:[]};
  if(path.startsWith('/pulls?')||path.startsWith('/issues?'))return [];
  throw Error('unexpected '+path);
 };
 await assert.rejects(collectHeartbeat(read),/main moved/);
});

test('reader restricts repository, paths, host and verb; never reflects response content',async()=>{
 assert.throws(()=>createGitHubReader({repository:'someone/else',token:'x'}),/repository/);
 const calls=[];
 const reader=createGitHubReader({repository:'handshakemallmarketing/WorkersFoodClub',token:'x',fetcher:async(url,options)=>{calls.push([url,options.method,options.redirect]);return {ok:false,status:403};}});
 await assert.rejects(reader('/branches/main'),/HTTP 403/);
 assert.deepEqual(calls,[['https://api.github.com/repos/handshakemallmarketing/WorkersFoodClub/branches/main','GET','error']]);
 await assert.rejects(reader('/../../secrets'),/unsupported/);
 await assert.rejects(reader('https://evil.example/'),/unsupported/);
 assert.equal(calls.length,1);
});


test('runs from another PR sharing a SHA (or ambiguous association) cannot satisfy conformity', async()=>{
 const repo={id:1359601712};
 const association=n=>({number:n,head:{sha:head,repo},base:{ref:'main',sha:main,repo}});
 const wrong=workflow('business-plan-conformity',head,'success',99,{repository:repo,head_repository:repo,event:'pull_request',pull_requests:[association(240)]});
 const ambiguous=workflow('business-plan-conformity',head,'success',100,{repository:repo,head_repository:repo,event:'pull_request',pull_requests:[association(239),association(240)]});
 const correct=workflow('business-plan-conformity',head,'failure',98,{repository:repo,head_repository:repo,event:'pull_request',pull_requests:[association(239)]});
 const read=async path=>{
  if(path==='/branches/main')return {commit:{sha:main},protected:false};
  if(path.startsWith('/pulls?'))return [{number:239,draft:false,head:{sha:head,repo},base:{ref:'main',sha:main,repo}}];
  if(path.startsWith('/issues?'))return [];
  if(path.startsWith('/compare/'))return {status:'ahead'};
  if(path.includes('head_sha='+main))return {workflow_runs:[]};
  if(path.includes('head_sha='+head))return {workflow_runs:[wrong,ambiguous,correct]};
  if(path.startsWith('/issues/239/comments?'))return [bot(head)];
  throw Error('unexpected '+path);
 };
 const h=await collectHeartbeat(read);
 assert.equal(h.prs[0].business.state,'FAIL');
 assert.equal(h.prs[0].business.id,98);
});

test('rerun attempt execution time outranks a newer original run ID',()=>{
 const olderRerun=workflow('x',main,'failure',1,{created_at:'2026-12-31T10:00:00Z',run_started_at:'2026-12-31T12:00:00Z',updated_at:'2026-12-31T12:02:00Z',run_attempt:2});
 const newerOriginal=workflow('x',main,'success',2,{created_at:'2026-12-31T11:00:00Z',run_started_at:'2026-12-31T11:00:00Z'});
 assert.equal(latestGate([newerOriginal,olderRerun],'x',main).state,'FAIL');
});
