// WFC-MA-003 source-only compare-and-swap protocol. No network or credentials.
// The injected adapter must be authenticated, pinned to a protected coordination
// ref (never main), and implement atomic expected-head CAS. No live adapter is enabled.
import { transition } from './engineering-factory-state.mjs';
const SHA=/^[a-f0-9]{40}$/;
function checkSnapshot(s) {
  if (!SHA.test(s?.sha??'') || !Number.isSafeInteger(s?.state?.version) ||
      s.state.version<0 || !Array.isArray(s.state.packages) ||
      !Array.isArray(s.state.events) || !Array.isArray(s.state.acceptedDependencies))
    throw Error('INVALID_COORDINATION_SNAPSHOT');
  return s;
}
function hasEvent(snapshot,event) {
  const prior=snapshot.state.events.find(e=>e.id===event.id);
  if(!prior) return false;
  // The reducer validates the immutable delivery digest before returning unchanged.
  return transition(snapshot.state,event)===snapshot.state;
}
export async function applyShared(adapter,event) {
  const before=checkSnapshot(await adapter.readSnapshot());
  const next=transition(before.state,event);
  if(next===before.state) return {status:'ALREADY_APPLIED',sha:before.sha,version:before.state.version};
  const candidate=await adapter.createCandidate({parent:before.sha,state:next});
  if(!SHA.test(candidate?.sha??'')||candidate.sha===before.sha||candidate.parent!==before.sha)
    throw Error('INVALID_COORDINATION_CANDIDATE');
  // Only one external mutation. Never retry a failed or ambiguous write blindly.
  let write;
  try {
    write=await adapter.compareAndSwap({expected:before.sha,sha:candidate.sha});
  } catch {
    write='unknown';
  }
  let after;
  try {after=checkSnapshot(await adapter.readSnapshot());}
  catch {return {status:'OUTCOME_UNKNOWN',expected:before.sha,candidate:candidate.sha};}
  if (hasEvent(after,event)) return {status:write===true&&after.sha===candidate.sha?'APPLIED':'RECONCILED_APPLIED',sha:after.sha,version:after.state.version};
  if(write===false) return {status:'CONFLICT',sha:after.sha,version:after.state.version};
  return {status:'OUTCOME_UNKNOWN',expected:before.sha,candidate:candidate.sha,observed:after.sha};
}
