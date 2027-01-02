// Source-only WFC-MA-002 prototype. No network, GitHub writes, deployment or agent invocation.
import { mkdir, open, readFile, rename, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const SHA = /^[a-f0-9]{40}$/;
const AGENTS = new Set(['Claude','Sunny','ChatGPT']);
const OCCUPIED = new Set(['claimed','review','accepted','recovery']);
const fail = (message) => { throw new Error(message); };
const samePath = (a,b) => a === b || a.startsWith(b + '/') || b.startsWith(a + '/');
const safePath = (s) => typeof s === 'string' && s.length > 0 && !s.startsWith('/') &&
  s.split('/').every(p => p && p !== '..' && p !== '.') && !s.includes('\\');
const copy = (v) => structuredClone(v);
const nonempty = (v) => typeof v === 'string' && v.trim().length > 0;
const canonical = (v) => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object'
  ? Object.fromEntries(Object.keys(v).sort().map(k => [k,canonical(v[k])])) : v;
const eventDigest = (v) => createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');

export function initialState(packages) {
  if (!Array.isArray(packages)) fail('PACKAGES_REQUIRED');
  const ids = new Set();
  for (const p of packages) {
    if (!nonempty(p.id) || ids.has(p.id) || !Number.isInteger(p.issue) || !Number.isInteger(p.parent) ||
      p.issue === p.parent || !AGENTS.has(p.agent) || !nonempty(p.branch) ||
      !Array.isArray(p.paths) || !p.paths.length || !p.paths.every(safePath) ||
      !Array.isArray(p.resources) || !p.resources.every(nonempty) ||
      !Array.isArray(p.requires) || !p.requires.every(nonempty) || !nonempty(p.acceptance) ||
      p.status !== 'prepared') fail('INVALID_PACKAGE');
    ids.add(p.id);
  }
  return {version:0, packages:copy(packages), acceptedDependencies:[], events:[]};
}

// Actor identity and verified evidence must originate from a trusted adapter, not event text.
// This reducer models decisions; it is not authorization, an agent launcher, or a merge client.
export function transition(state, event) {
  if (!nonempty(event.id) || !Number.isSafeInteger(event.now) || event.now < 0) fail('INVALID_EVENT');
  const digest=eventDigest(event), prior=state.events.find(e=>e.id===event.id);
  if (prior) {
    if (prior.digest!==digest) fail('DUPLICATE_EVENT_CONFLICT');
    return state;
  } // immutable original delivery ID, not arbitrary comment ID
  if (event.version !== state.version) fail('STALE_VERSION');
  const s = copy(state), p = s.packages.find(x => x.id === event.packageId);
  const coordinator = () => { if (event.actor !== 'coordinator') fail('COORDINATOR_REQUIRED'); };
  if (event.type === 'dependency-accepted') {
    coordinator();
    if (!nonempty(event.dependency) || !SHA.test(event.evidenceSha??'')) fail('DEPENDENCY_EVIDENCE_REQUIRED');
    if (!s.acceptedDependencies.includes(event.dependency)) s.acceptedDependencies.push(event.dependency);
  } else {
    if (!p) fail('UNKNOWN_PACKAGE');
    const owner = () => { if (event.actor !== p.agent || event.fence !== p.fence) fail('FENCE_OR_AGENT_MISMATCH'); };
    const unexpired = () => { if (event.now >= p.expiresAt) fail('LEASE_EXPIRED'); };
    switch (event.type) {
      case 'release':
        coordinator();
        if (p.status !== 'prepared' || !p.requires.every(x => s.acceptedDependencies.includes(x))) fail('DEPENDENCIES_NOT_ACCEPTED');
        if (!SHA.test(event.base??'')) fail('BASE_REQUIRED');
        p.status='ready'; p.base=event.base; break;
      case 'claim': {
        if (event.actor !== p.agent || !AGENTS.has(event.actor) || p.status !== 'ready' ||
            !p.requires.every(x => s.acceptedDependencies.includes(x)) || !SHA.test(event.base??'') ||
            event.base !== p.base) fail('NOT_ELIGIBLE');
        const occupied=s.packages.filter(x => OCCUPIED.has(x.status));
        if (occupied.length >= 3) fail('CAPACITY');
        if (occupied.some(x => x.agent===p.agent || x.branch===p.branch || x.issue===p.issue ||
          x.issue===p.parent || x.parent===p.issue ||
          x.paths.some(a => p.paths.some(b => samePath(a,b))) ||
          x.resources.some(r => p.resources.includes(r)))) fail('RESERVATION_CONFLICT');
        if (!Number.isSafeInteger(event.leaseMs) || event.leaseMs <= 0 || event.leaseMs > 86400000) fail('INVALID_LEASE');
        p.status='claimed'; p.fence=s.version+1; p.expiresAt=event.now+event.leaseMs; break;
      }
      case 'renew':
        owner(); unexpired();
        if (!['claimed','review'].includes(p.status) || !Number.isSafeInteger(event.leaseMs) || event.leaseMs<=0 || event.leaseMs>86400000) fail('INVALID_RENEWAL');
        p.expiresAt=event.now+event.leaseMs; break;
      case 'submit':
        owner(); unexpired();
        if (p.status!=='claimed' || !SHA.test(event.head??'') || event.base!==p.base ||
          !Number.isInteger(event.pr) || event.pr<=0 || !Array.isArray(event.paths) || !event.paths.length ||
          !event.paths.every(a=>safePath(a)&&p.paths.some(b=>a===b||a.startsWith(b+'/')))) fail('INVALID_SUBMISSION');
        p.status='review'; p.head=event.head; p.pr=event.pr; break;
      case 'return':
        coordinator();
        if (p.status!=='review' || event.head!==p.head || !nonempty(event.finding)) fail('INVALID_RETURN');
        p.status='claimed'; delete p.head; delete p.pr; break;
      case 'expire':
        coordinator();
        if (!['claimed','review','accepted'].includes(p.status) || event.now<p.expiresAt) fail('NOT_EXPIRED');
        p.status='recovery'; break; // keep reserved until explicit reconciliation; never auto-assign
      case 'recover':
        coordinator();
        if (p.status!=='recovery' || event.noActiveWriter!==true || !nonempty(event.receipt)) fail('RECOVERY_EVIDENCE_REQUIRED');
        p.status='prepared'; delete p.fence; delete p.head; delete p.pr; delete p.base; delete p.expiresAt; break;
      case 'accept':
        coordinator(); unexpired();
        if (p.status!=='review' || event.head!==p.head || event.base!==p.base ||
            !event.evidence || event.evidence.head!==p.head || event.evidence.base!==p.base ||
            event.evidence.engineering!=='success' || event.evidence.business!=='success' ||
            event.evidence.independentReview!=='clean' || event.evidence.materialFindings!==0 ||
            event.evidence.businessSemanticReview!==true || event.evidence.deploymentSafe!==true ||
            event.evidence.dependenciesCurrent!==true || !nonempty(event.evidence.receipt)) fail('ACCEPTANCE_GATES');
        p.status='accepted'; p.evidence=copy(event.evidence); break;
      case 'integrated':
        coordinator(); unexpired();
        if (p.status!=='accepted' || event.head!==p.head || event.base!==p.base ||
            !SHA.test(event.main??'') || event.postMergeCI!=='success' || !nonempty(event.receipt)) fail('INTEGRATION_EVIDENCE_REQUIRED');
        p.status='integrated'; p.integratedSha=event.main; break;
      default: fail('UNKNOWN_EVENT');
    }
  }
  s.version++; s.events.push({id:event.id, digest, type:event.type, packageId:event.packageId??null});
  return s;
}

// Local fixture adapter, durable across process restarts. Exclusive lock and atomic rename
// serialize writers on ONE local filesystem only. Fail closed on crash/leftover lock.
// Future shared deployment must implement the same expected-version contract transactionally;
// never use a GitHub comment or this filesystem adapter as a distributed lock.
export async function applyLocal(file, expectedVersion, event) {
  await mkdir(dirname(file), {recursive:true});
  const lock=file+'.lock'; let fd;
  try { fd=await open(lock,'wx',0o600); } catch(e) { if(e.code==='EEXIST') fail('STORE_LOCKED'); throw e; }
  const tmp=file+'.'+randomUUID()+'.tmp';
  try {
    const state=JSON.parse(await readFile(file,'utf8'));
    if (state.version!==expectedVersion) fail('STALE_VERSION');
    const next=transition(state,event);
    if(next===state) return state;
    const out=await open(tmp,'wx',0o600);
    try { await out.writeFile(JSON.stringify(next)+'\n'); await out.sync(); } finally { await out.close(); }
    await rename(tmp,file);
    const directory=await open(dirname(file),'r'); try { await directory.sync(); } finally { await directory.close(); }
    return next;
  } finally {
    await rm(tmp,{force:true}); await fd.close(); await rm(lock,{force:true});
  }
}
