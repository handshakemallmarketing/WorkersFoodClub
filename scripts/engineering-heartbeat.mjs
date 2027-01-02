// Read-only GitHub-native engineering evidence; never a release or merge authority.
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const REPO = 'handshakemallmarketing/WorkersFoodClub';
const REPO_ID = 1359601712;
const SHA = /^[0-9a-f]{40}$/;
const PATH = /^(?:\/actions\/runs\?per_page=100|\/branches\/main|\/pulls\?state=open&per_page=100&page=\d+|\/issues\?state=open&per_page=100&page=\d+|\/issues\/\d+\/comments\?per_page=100&page=\d+|\/compare\/[0-9a-f]{40}\.\.\.[0-9a-f]{40}|\/actions\/runs\?head_sha=[0-9a-f]{40}&event=(?:push|pull_request)&per_page=100&page=\d+)$/;

export function createGitHubReader({repository,token,fetcher=fetch}) {
  if(repository?.toLowerCase()!==REPO.toLowerCase()) throw Error('unsupported repository');
  if(!token) throw Error('GitHub workflow token unavailable');
  return async path=>{
    if(!PATH.test(path)) throw Error('unsupported read path');
    const url='https://api.github.com/repos/'+REPO+path;
    for(let attempt=0;attempt<2;attempt++){
      let response;
      try {
        response=await fetcher(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'}});
      } catch {
        if(attempt===0) continue;
        throw Error('GitHub transport failure '+path);
      }
      if(response.ok) return response.json();
      if(attempt===0 && (response.status>=500 || response.status===429)) continue;
      throw Error('GitHub HTTP '+response.status+' '+path);
    }
  };
}
async function pages(read, path, key) {
  const all=[];
  for(let page=1;page<=20;page++){
    const response=await read(path+'&page='+page);
    const batch=key?response?.[key]:response;
    if(!Array.isArray(batch)) throw Error('Malformed GitHub collection '+path);
    all.push(...batch);
    if(batch.length<100)return all;
  }
  throw Error('Pagination ceiling reached '+path);
}
function responseSha(branch){
  const sha=branch?.commit?.sha;
  if(!SHA.test(sha??''))throw Error('Missing or invalid main SHA');
  return sha;
}
function attemptTime(run){
  const created=Date.parse(run.created_at||'')||0;
  const started=Date.parse(run.run_started_at||'')||0;
  const updated=Date.parse(run.updated_at||'')||0;
  // A rerun of an old run can be the latest execution. For a queued rerun or
  // a missing/old start timestamp, use its latest update rather than original creation.
  if(run.run_attempt>1 && (run.status==='queued'||started<=created))return updated||started||created;
  return started||created||updated;
}
const order=(a,b)=>attemptTime(b)-attemptTime(a)||(Date.parse(b.updated_at||'')||0)-(Date.parse(a.updated_at||'')||0)||(b.run_attempt??0)-(a.run_attempt??0)||(b.id??0)-(a.id??0);
const forMain=run=>run.repository?.id===REPO_ID && run.head_repository?.id===REPO_ID && run.head_branch==='main' && run.event==='push';
function forPull(run,p,main){
  // The API can associate the same SHA with multiple PRs. Their body evidence
  // and base may differ; ambiguous/missing association is not proof for any PR.
  if(p.base?.repo?.id!==REPO_ID||!Number.isSafeInteger(p.head?.repo?.id)||run.repository?.id!==REPO_ID||run.head_repository?.id!==p.head.repo.id||run.event!=='pull_request'||run.pull_requests?.length!==1)return false;
  const binding=run.pull_requests[0];
  return binding.number===p.number && binding.base?.repo?.id===REPO_ID &&
    binding.base?.ref==='main' && binding.base?.sha===main &&
    binding.head?.sha===p.head.sha && binding.head?.repo?.id===p.head.repo?.id;
}
export function latestGate(runs,name,sha) {
  const matching=runs.filter(r=>r.name===name&&r.head_sha===sha).sort(order);
  const current=matching[0];
  if(!current)return {state:'MISSING',id:null,previousFailures:0};
  const state=current.status!=='completed'?'PENDING':current.conclusion==='success'?'PASS':current.conclusion==='skipped'?'SKIPPED':current.conclusion==='failure'?'FAIL':current.conclusion==='cancelled'?'CANCELLED':'NOT_PASS';
  return {state,id:Number.isSafeInteger(current.id)?current.id:null,previousFailures:matching.slice(1).filter(r=>r.conclusion==='failure').length};
}
export function readReview(comments,sha) {
  const summaries=comments.filter(c=>c?.user?.login==='chatgpt-codex-connector[bot]'&&typeof c.body==='string'&&c.body.includes('<!-- codex-review-state:v1 '));
  if(!summaries.length)return 'MISSING';
  const newest=summaries.map((c,i)=>({c,i})).sort((a,b)=>(Date.parse(b.c.updated_at||b.c.created_at||'')||0)-(Date.parse(a.c.updated_at||a.c.created_at||'')||0)||b.i-a.i)[0].c;
  const match=newest.body.match(/<!-- codex-review-state:v1 (.*?) -->/s);
  let state;
  try {state=JSON.parse(match?.[1]??'').code_review;} catch {return 'UNKNOWN';}
  if(!state||state.commit_sha!==sha)return 'STALE';
  if(state.status!=='completed')return 'PENDING';
  if(state.has_any_findings===true||state.has_unresolved_findings===true)return 'FINDINGS';
  if(state.has_any_findings===false&&state.has_unresolved_findings===false)return 'CLEAN';
  return 'UNKNOWN';
}
const pullsPath='/pulls?state=open&per_page=100', issuesPath='/issues?state=open&per_page=100';
const runsPath=(sha,event)=>'/actions/runs?head_sha='+sha+'&event='+event+'&per_page=100';
// Branch namespaces are coordination hints, not identities or assignments.
// In particular Sunny and the coordinator can share a GitHub account.
export function agentLane(p){
  if(p.head?.repo?.id!==REPO_ID||p.base?.repo?.id!==REPO_ID)return 'UNVERIFIED_NAMESPACE';
  const ref=p.head?.ref;
  if(typeof ref!=='string')return 'UNCLASSIFIED';
  for(const [prefix,lane] of [['muse/','SUNNY_MUSE'],['claude/','CLAUDE'],['copilot/','COPILOT'],['chatgpt/','CHATGPT']]){
    if(ref.startsWith(prefix)&&ref.length>prefix.length)return lane;
  }
  return 'UNCLASSIFIED';
}
// This signal routes attention; it never approves, merges, or releases a slot.
export function candidateSignal(p){
  if(p.baseState!=='CURRENT')return 'RECONCILE_BASE';
  if(p.draft)return 'DRAFT';
  const required=[p.engineering.state,p.business.state];
  if(required.some(s=>['FAIL','CANCELLED','NOT_PASS','SKIPPED'].includes(s))||['FAIL','CANCELLED','NOT_PASS'].includes(p.browser.state))return 'CI_BLOCKED';
  if(p.review==='FINDINGS')return 'REVIEW_FINDINGS';
  if(required.some(s=>s!=='PASS')||p.browser.state==='PENDING')return 'CI_EVIDENCE_PENDING';
  if(p.review!=='CLEAN')return 'REVIEW_PENDING';
  return 'COORDINATOR_CHECK_REQUIRED';
}
function pullSignature(pulls){return pulls.map(p=>JSON.stringify([p.number,p.head?.sha,p.head?.ref,p.head?.repo?.id,p.base?.ref,p.base?.repo?.id,p.draft])).sort().join(',');}
export async function collectHeartbeat(read,now=()=>new Date()){
  const branch=await read('/branches/main');
  const main=responseSha(branch);
  const [mainRuns,pulls,issueRows]=await Promise.all([pages(read,runsPath(main,'push'),'workflow_runs'),pages(read,pullsPath),pages(read,issuesPath)]);
  const prs=[];
  for(const p of pulls){
    const sha=p.head?.sha;
    if(!Number.isSafeInteger(p.number)||!SHA.test(sha??''))throw Error('Invalid PR head metadata');
    const [allRuns,comments,comparison]=await Promise.all([pages(read,runsPath(sha,'pull_request'),'workflow_runs'),pages(read,'/issues/'+p.number+'/comments?per_page=100'),read('/compare/'+main+'...'+sha)]);
    const runs=allRuns.filter(r=>forPull(r,p,main));
    const candidate={number:p.number,sha,lane:agentLane(p),draft:p.draft===true,baseState:p.base?.ref!=='main'?'NON_MAIN':['ahead','identical'].includes(comparison?.status)?'CURRENT':['behind','diverged'].includes(comparison?.status)?'STALE':'UNKNOWN',engineering:latestGate(runs,'constitutional-conformance',sha),business:latestGate(runs,'business-plan-conformity',sha),browser:latestGate(runs,'PR186 isolated browser regression',sha),review:readReview(comments,sha)};
    prs.push({...candidate,signal:candidateSignal(candidate)});
  }
  // Avoid presenting a mixed-time snapshot as current when a ref changed during collection.
  if(responseSha(await read('/branches/main'))!==main)throw Error('main moved during heartbeat; retry next run');
  if(pullSignature(await pages(read,pullsPath))!==pullSignature(pulls))throw Error('PR heads changed during heartbeat; retry next run');
  const open=issueRows.filter(i=>!i.pull_request&&Number.isSafeInteger(i.number));
  return {checkedAt:now().toISOString(),main:{sha:main,protected:branch.protected===true?'REPORTED PROTECTED':branch.protected===false?'REPORTED UNPROTECTED':'UNKNOWN',engineering:latestGate(mainRuns.filter(forMain),'constitutional-conformance',main)},openIssueCount:open.length,openTracked:open.map(i=>i.number).filter(n=>n>=200&&n<=234).sort((a,b)=>a-b),prs:prs.sort((a,b)=>a.number-b.number)};
}
const gateText=g=>g.state+(g.id?' ([run '+g.id+'](https://github.com/'+REPO+'/actions/runs/'+g.id+'))':'')+(g.previousFailures?' — '+g.previousFailures+' earlier failure(s)':'');
export function renderHeartbeat(h){
  const lines=['# WorkersFoodClub engineering heartbeat','', 'CHECKED (GitHub repository evidence only) at '+h.checkedAt,'','Main: `'+h.main.sha+'` — '+gateText(h.main.engineering),'Branch protection: '+h.main.protected+'; required ruleset enforcement and bypass status not certified.','Open issues: '+h.openIssueCount,'Open tracked M05 issues: '+(h.openTracked.map(n=>'#'+n).join(', ')||'none'),'','[WFC-MA-001 coordination register](https://github.com/'+REPO+'/issues/200) remains the assignment and decision authority.','', '| PR | Declared agent namespace | Exact head | Base / Draft | Engineering | Business evidence | PR186 browser | Codex code review | Coordinator signal |','|---|---|---|---|---|---|---|---|---|'];
  for(const p of h.prs)lines.push('| [#'+p.number+'](https://github.com/'+REPO+'/pull/'+p.number+') | '+p.lane+' | `'+p.sha+'` | '+p.baseState+(p.draft?' / DRAFT':'')+' | '+gateText(p.engineering)+' | '+gateText(p.business)+' | '+gateText(p.browser)+' | '+p.review+' | '+p.signal+' |');
  lines.push('','Agent labels are same-repository branch namespace hints only, not attribution, assignment, agent liveness, or proof of a scheduled Muse watch. COORDINATOR_CHECK_REQUIRED is not approval: verify assignment, scope, dependencies, applicable browser checks, independent business review and release authority separately. No agent invocation or task dispatch occurs here.');
  lines.push('','Review summary is recorded evidence, not semantic business authorization or independent security review. Missing/skipped/pending never means pass. Latest attempt per exact head and unambiguous PR/repository/current base is shown, with prior failures retained.','**NOT CERTIFIED — no hosted, operational, commercial or live-cutover proof.** No code writes, merges, issue updates, deployments, provider calls, customer data or financial effects.');
  return lines.join('\n')+'\n';
}
// A bounded read-only usage sample, never a billing receipt or acceptance gate.
export function summarizeCiUsage(response) {
  if (!Array.isArray(response?.workflow_runs) || response.workflow_runs.length > 100 ||
      !Number.isSafeInteger(response.total_count) || response.total_count < response.workflow_runs.length)
    throw Error('Malformed bounded Actions usage sample');
  const rows = response.workflow_runs;
  const ids = new Set();
  for (const row of rows) {
    if (!Number.isSafeInteger(row?.id) || ids.has(row.id) || row.repository?.id !== REPO_ID)
      throw Error('Invalid or duplicate Actions run in usage sample');
    ids.add(row.id);
  }
  const conformance = rows.filter(r => r.name === 'constitutional-conformance');
  const prHeads = new Set(conformance.filter(r => r.event === 'pull_request' &&
    r.head_repository?.id === REPO_ID && SHA.test(r.head_sha ?? '')).map(r => r.head_sha));
  // Same head is a duplication signal, not proof of an identical merge tree.
  const pairedPush = conformance.filter(r => r.event === 'push' &&
    r.head_repository?.id === REPO_ID && typeof r.head_branch === 'string' &&
    !['main','launch-j20-reconcile-current-main'].includes(r.head_branch) && prHeads.has(r.head_sha));
  const elapsed = row => {
    if (row.status !== 'completed' || row.conclusion === 'skipped') return null;
    const start = Date.parse(row.run_started_at ?? '');
    const end = Date.parse(row.updated_at ?? '');
    return Number.isFinite(start) && Number.isFinite(end) && end >= start ? (end-start)/60000 : null;
  };
  const observed = pairedPush.map(elapsed).filter(n => n !== null);
  const times = rows.map(r=>Date.parse(r.created_at ?? '')).filter(Number.isFinite);
  return {sampleCount:rows.length, availableCount:response.total_count,
    first:times.length?new Date(Math.min(...times)).toISOString():null,
    last:times.length?new Date(Math.max(...times)).toISOString():null,
    conformanceCount:conformance.length, businessCount:rows.filter(r=>r.name==='business-plan-conformity').length,
    skippedCount:rows.filter(r=>r.conclusion==='skipped').length,
    cancelledCount:rows.filter(r=>r.conclusion==='cancelled').length,
    pairedFeaturePushCount:pairedPush.length, pairedElapsedMeasured:observed.length,
    pairedElapsedMinutes:Math.round(observed.reduce((a,b)=>a+b,0)*10)/10};
}
export async function readCiUsage(read) {
  try { return summarizeCiUsage(await read('/actions/runs?per_page=100')); }
  catch { return null; } // Report unavailability separately; never replace acceptance evidence.
}
export function renderCiUsage(u) {
  if (!u) return 'WFC-CI-001 usage: UNAVAILABLE — no estimate substituted.\n';
  return [
    '## WFC-CI-001: bounded workflow usage (not billing)',
    'Latest '+u.sampleCount+' returned runs of '+u.availableCount+'; sample '+(u.first??'unknown')+' to '+(u.last??'unknown')+'.',
    'Conformance: '+u.conformanceCount+'; business: '+u.businessCount+'; skipped: '+u.skippedCount+'; cancelled: '+u.cancelledCount+'.',
    'Normal feature push/PR same-head signals: '+u.pairedFeaturePushCount+'; elapsed '+u.pairedElapsedMinutes+' min across '+u.pairedElapsedMeasured+' measured completed non-skipped push runs.',
    'Elapsed workflow timestamps are not runner minutes, invoice charges, proven identical merge trees, or guaranteed savings. The bounded sample may contain pre-policy runs. Review actual owner billing separately; no new workflow or runner.'
  ].join('\n')+'\n';
}

async function mainCli(){
  try{
    const read=createGitHubReader({repository:process.env.GITHUB_REPOSITORY,token:process.env.GITHUB_TOKEN});
    const report=await collectHeartbeat(read);
    const output=renderHeartbeat(report)+'\n'+renderCiUsage(await readCiUsage(read));
    if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,output);
    console.log(output);
    if(['FAIL','CANCELLED','NOT_PASS','SKIPPED','MISSING'].includes(report.main.engineering.state))process.exitCode=1;
  }catch(err){
    // Never print response body, raw token, or arbitrary runner errors.
    const message=String(err?.message??'unknown failure').replace(/[\r\n]/g,' ').slice(0,300);
    const output='## WorkersFoodClub engineering heartbeat\n\nFAILED — fresh repository evidence unavailable: '+message+'\n\nNOT CERTIFIED. No stale checkpoint substituted.\n';
    if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,output);
    console.error(output); process.exitCode=1;
  }
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await mainCli();
