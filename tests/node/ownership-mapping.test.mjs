import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateOwnershipProposal } from '../../scripts/check-ownership-mapping.mjs';
const read = path => JSON.parse(readFileSync(new URL('../../'+path, import.meta.url),'utf8'));
const proposal = read('docs/wfc-cons-003/ownership-mapping-proposal.json');
const register = read(proposal.prior_register);
const fixtureSnapshot = proposal.entries.map(e=>({path:e.path,sha:e.blob}));
const check = (transform, message, snapshot=fixtureSnapshot) => {
  const candidate=structuredClone(proposal);transform(candidate);
  assert.ok(validateOwnershipProposal(candidate,register,snapshot).some(e=>e.includes(message)));
};
test('full proposal preserves every original path and no owner is promoted',()=>{
  assert.equal(proposal.entries.length,811);
  assert.equal(proposal.prior_path_count,805);
  assert.equal(proposal.path_counts.delta,6);
  assert.deepEqual(validateOwnershipProposal(proposal,register),[]);
});
test('rejects missing previously registered path',()=>check(p=>p.entries.splice(p.entries.findIndex(e=>e.origin==='WFC_CONS_003_BASELINE'),1),'missing prior path'));
test('rejects missing delta against independent tree input',()=>check(p=>p.entries.splice(p.entries.findIndex(e=>e.origin==='NEW_SINCE_BASELINE'),1),'pinned tree missing'));
test('rejects duplicate path',()=>check(p=>p.entries.push(p.entries[0]),'duplicate path'));
test('rejects fake system/data approval',()=>check(p=>{p.entries[0].system_owner='A0';p.entries[1].data_owner='A2'},'unverified authority promotion'));
test('rejects unknown role',()=>check(p=>p.entries[0].system_steward_role='A99','unknown proposed role'));
test('rejects data lead outside proposed domains',()=>check(p=>{p.entries[0].data_domain_review_roles=['A2'];p.entries[0].data_steward_review_role='A4'},'candidate data routing'));
test('rejects altered blob against tree',()=>check(p=>p.entries[0].blob='a'.repeat(40),'SHA mismatch'));
test('rejects false historical evidence',()=>check(p=>p.entries.find(e=>e.origin==='NEW_SINCE_BASELINE').source_inspection='HISTORICAL_REGISTER_AND_PINNED_TREE','missing historical evidence'));
test('rejects modified prior effect',()=>check(p=>p.entries.find(e=>e.origin==='WFC_CONS_003_BASELINE').prior_effect='different','prior effect drift'));
test('rejects evidence outside snapshot',()=>check(p=>p.entries[0].evidence_paths.push('missing/file.js'),'evidence outside pinned mapping'));
test('rejects forged approval count',()=>check(p=>p.path_counts.verified_named_owners=811,'count mismatch'));
