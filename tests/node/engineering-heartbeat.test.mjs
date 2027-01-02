import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { collectHeartbeat, latestGate, readReview, renderHeartbeat, createGitHubReader, agentLane, candidateSignal, summarizeCiUsage, readCiUsage, renderCiUsage } from '../../scripts/engineering-heartbeat.mjs';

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

test('agent namespace hints require the canonical repository and do not claim identity',()=>{
 const repo={id:1359601712};
 const p=ref=>({head:{ref,repo},base:{ref:'main',repo}});
 assert.equal(agentLane(p('muse/wfc-cons-006-203-r1')),'SUNNY_MUSE');
 assert.equal(agentLane(p('claude/foo')),'CLAUDE');
 assert.equal(agentLane(p('copilot/foo')),'COPILOT');
 assert.equal(agentLane(p('chatgpt/foo')),'CHATGPT');
 assert.equal(agentLane(p('muse/')),'UNCLASSIFIED');
 assert.equal(agentLane(p('not-muse/foo')),'UNCLASSIFIED');
 assert.equal(agentLane({...p('muse/foo'),head:{ref:'muse/foo',repo:{id:12}}}),'UNVERIFIED_NAMESPACE');
 assert.equal(agentLane({...p('muse/foo'),base:{ref:'main',repo:{id:12}}}),'UNVERIFIED_NAMESPACE');
});

test('coordinator signals never treat clean review, skipped browser or green business as full acceptance',()=>{
 const gate=state=>({state});
 const p={baseState:'CURRENT',draft:false,engineering:gate('PASS'),business:gate('PASS'),browser:gate('SKIPPED'),review:'CLEAN'};
 assert.equal(candidateSignal({...p,engineering:gate('FAIL')}),'CI_BLOCKED');
 assert.equal(candidateSignal({...p,business:gate('MISSING')}),'CI_EVIDENCE_PENDING');
 assert.equal(candidateSignal({...p,browser:gate('FAIL')}),'CI_BLOCKED');
 assert.equal(candidateSignal({...p,browser:gate('PENDING')}),'CI_EVIDENCE_PENDING');
 assert.equal(candidateSignal({...p,review:'FINDINGS'}),'REVIEW_FINDINGS');
 assert.equal(candidateSignal({...p,review:'STALE'}),'REVIEW_PENDING');
 assert.equal(candidateSignal({...p,baseState:'STALE'}),'RECONCILE_BASE');
 assert.equal(candidateSignal({...p,draft:true}),'DRAFT');
 assert.equal(candidateSignal(p),'COORDINATOR_CHECK_REQUIRED');
});

test('Sunny candidate heartbeat separates failed engineering from passing business and clean review',async()=>{
 const repo={id:1359601712};
 const pr={number:244,draft:false,head:{sha:head,ref:'muse/wfc-cons-006-203-r1',repo},base:{ref:'main',repo}};
 const prRun={repository:repo,head_repository:repo,event:'pull_request',pull_requests:[{number:244,head:{sha:head,repo},base:{ref:'main',sha:main,repo}}]};
 const read=async path=>{
  if(path==='/branches/main')return {commit:{sha:main}};
  if(path.startsWith('/pulls?'))return [pr];
  if(path.startsWith('/issues?'))return [{number:200}];
  if(path.startsWith('/compare/'))return {status:'ahead'};
  if(path.includes('head_sha='+main))return {workflow_runs:[]};
  if(path.includes('head_sha='+head))return {workflow_runs:[workflow('constitutional-conformance',head,'failure',30,prRun),workflow('business-plan-conformity',head,'failure',31,prRun),workflow('business-plan-conformity',head,'success',32,prRun)]};
  if(path.startsWith('/issues/244/comments?'))return [bot(head)];
  throw Error('unexpected '+path);
 };
 const h=await collectHeartbeat(read);
 assert.equal(h.prs[0].lane,'SUNNY_MUSE');
 assert.equal(h.prs[0].signal,'CI_BLOCKED');
 assert.equal(h.prs[0].business.state,'PASS');
 assert.equal(h.prs[0].business.previousFailures,1);
 assert.equal(h.prs[0].review,'CLEAN');
 const rendered=renderHeartbeat(h);
 assert.match(rendered,/SUNNY_MUSE/); assert.match(rendered,/CI_BLOCKED/);
 assert.match(rendered,/not attribution, assignment, agent liveness/);
 assert.match(rendered,/No agent invocation or task dispatch/);
});

test('material comment refresh has an owner-only master-issue gate and read-only runner',()=>{
 const y=readFileSync(new URL('../../.github/workflows/engineering-heartbeat.yml',import.meta.url),'utf8');
 assert.match(y,/issue_comment:\s*\n\s+types: \[created\]/);
 const guard=y.split('  validate:')[1].split('    runs-on:')[0].replace(/\s+/g,' ');
 assert.ok(guard.includes("github.event_name != 'issue_comment' || (github.ref == 'refs/heads/main' && github.event.issue.number == 200 && !github.event.issue.pull_request && github.event.comment.user.id == 235227285 && github.event.comment.author_association == 'OWNER' && startsWith(github.event.comment.body, 'WFC-MA-001 EVIDENCE CHECK'))"));
 const heartbeat=y.split('  heartbeat:')[1];
 assert.match(heartbeat,/needs: validate/);
 assert.match(heartbeat,/github.event_name == 'issue_comment'\) && github.ref == 'refs\/heads\/main'/);
 assert.match(y,/permissions:\s*\n\s+contents: read\s*\n\s+actions: read\s*\n\s+pull-requests: read\s*\n\s+issues: read/);
 assert.doesNotMatch(y,/:\s*write\b|secrets\.|pull_request_target|workflow_run:|\$\{\{\s*github\.event\.comment\.body/);
 assert.equal((y.match(/persist-credentials: false/g)||[]).length,2);
});

test('CI efficiency keeps full PR and main gates, isolates historical J20 and preserves business edits',()=>{
 const source=(name)=>readFileSync(new URL('../../.github/workflows/'+name,import.meta.url),'utf8');
 const c=source('conformance.yml'), b=source('business-plan-conformity.yml');
 const trigger=c.split('\nconcurrency:')[0];
 assert.match(trigger,/push:\s*\n\s+branches: \[main, launch-j20-reconcile-current-main\]/);
 assert.match(trigger,/pull_request:\s*\n\s+types: \[opened, reopened, synchronize, ready_for_review\]/);
 assert.doesNotMatch(trigger,/paths(?:-ignore)?:|branches-ignore:/);
 assert.match(c,/group: constitutional-conformance-\$\{\{ github\.event_name == 'pull_request' && github\.run_attempt == 1 && format\('pr-\{0\}', github\.event\.pull_request\.number\) \|\| format\('run-\{0\}', github\.run_id\) \}\}/);
 assert.match(c,/cancel-in-progress: \$\{\{ github\.event_name == 'pull_request' && github\.run_attempt == 1 \}\}/);
 assert.match(c,/runs-on: ubuntu-latest\s*\n\s+timeout-minutes: 45/);
 for(const cmd of ['pnpm canon:check','pnpm traceability:check','pnpm journeys:check','pnpm migrations:verify','pnpm production-authorization:check','pnpm typecheck','pnpm test','pnpm test:kernel','bash scripts/test-postgres-durability.sh','bash scripts/test-postgres-backup-restore.sh','node scripts/test-postgres-adapter-race.mjs','bash scripts/test-j20-postgres-durability.sh','node scripts/wait-for-vercel-status.mjs'])
  assert.ok(c.includes('- run: '+cmd)||c.includes('run: '+cmd),cmd);
 assert.match(b,/types: \[opened, reopened, synchronize, edited, ready_for_review\]/);
 assert.match(b,/cancel-in-progress: \$\{\{ github\.run_attempt == 1 \}\}/);
 assert.ok(b.includes("format('run-{0}', github.run_id)"));
 assert.match(b,/runs-on: ubuntu-latest\s*\n\s+timeout-minutes: 10/);
 assert.ok(b.includes('git show "$BASE_SHA:scripts/check-business-plan-conformity.mjs"'));
});
test('bounded CI usage separates normal duplicate signals from post-merge and historical checks',()=>{
 const repo={id:1359601712};
 const run=(id,event,branch,sha=head,extra={})=>({id,event,head_branch:branch,head_sha:sha,name:'constitutional-conformance',status:'completed',conclusion:'success',repository:repo,head_repository:repo,created_at:'2027-01-02T00:00:00Z',run_started_at:'2027-01-02T00:01:00Z',updated_at:'2027-01-02T00:05:00Z',...extra});
 const rows=[run(1,'pull_request','feature'),run(2,'push','feature'),run(3,'push','main'),run(4,'push','launch-j20-reconcile-current-main'),run(5,'push','feature',other),run(6,'push','foreign',head,{head_repository:{id:99}}),run(7,'push','feature',head,{status:'in_progress',conclusion:null}),run(8,'pull_request','feature',head,{name:'business-plan-conformity',conclusion:'cancelled'}),run(9,'pull_request','feature',head,{name:'browser',conclusion:'skipped'})];
 const u=summarizeCiUsage({total_count:200,workflow_runs:rows});
 assert.equal(u.sampleCount,9);assert.equal(u.availableCount,200);
 assert.equal(u.conformanceCount,7);assert.equal(u.pairedFeaturePushCount,2);
 assert.equal(u.pairedElapsedMeasured,1);assert.equal(u.pairedElapsedMinutes,4);
 assert.equal(u.businessCount,1);assert.equal(u.skippedCount,1);assert.equal(u.cancelledCount,1);
 assert.match(renderCiUsage(u),/not runner minutes, invoice charges/);
 assert.throws(()=>summarizeCiUsage({total_count:2,workflow_runs:[rows[0],rows[0]]}),/duplicate/);
 assert.throws(()=>summarizeCiUsage({total_count:1,workflow_runs:[{...rows[0],repository:{id:999}}]}),/Invalid/);
});
test('CI usage reader is bounded read-only and fails without substituting data',async()=>{
 const calls=[]; const reader=createGitHubReader({repository:'handshakemallmarketing/WorkersFoodClub',token:'test',fetcher:async(url,opts)=>{calls.push([url,opts.method]);return {ok:true,json:async()=>({total_count:0,workflow_runs:[]})};}});
 assert.equal((await readCiUsage(reader)).sampleCount,0);
 assert.deepEqual(calls,[['https://api.github.com/repos/handshakemallmarketing/WorkersFoodClub/actions/runs?per_page=100','GET']]);
 assert.equal(await readCiUsage(async()=>{throw Error('no access')}),null);
 assert.match(renderCiUsage(null),/UNAVAILABLE/);
 await assert.rejects(reader('/actions/runs?per_page=101'),/unsupported/);
});
