import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const SHA = /^[a-f0-9]{40}$/;
export const ROLES = new Set(Array.from({length:13}, (_, i) => 'A'+i));
const UNRESOLVED = 'Unresolved';
const PROPOSED = 'PROPOSED_NOT_RATIFIED';
const ORIGINS = new Set(['WFC_CONS_003_BASELINE','NEW_SINCE_BASELINE']);
const INSPECTIONS = new Set(['PINNED_BLOB_READ','HISTORICAL_REGISTER_AND_PINNED_TREE','PINNED_TREE_ONLY']);

// This validates completeness and proposal integrity, NOT owner identity or authority.
export function validateOwnershipProposal(proposal, register, snapshot) {
  const errors = [];
  const fail = message => errors.push(message);
  if (proposal.version !== 1 || proposal.status !== PROPOSED) fail('proposal version/status');
  if (!SHA.test(proposal.baseline_commit) || !SHA.test(proposal.baseline_tree)) fail('invalid baseline identifiers');
  if (proposal.prior_register !== 'docs/wfc-cons-003/feature-disposition-register.json') fail('unexpected prior register');
  if (proposal.role_source !== 'docs/business-logic-v2/authority-matrix.yaml') fail('unexpected role authority');
  if (!SHA.test(proposal.role_source_blob)) fail('invalid role source blob');
  const old = new Map(register.entries.map(row => [row.path, row]));
  if (old.size !== register.entries.length || old.size !== proposal.prior_path_count) fail('prior path count mismatch');
  if (register.capabilities.length !== proposal.prior_capability_count) fail('capability count mismatch');
  if (Object.keys(proposal.role_names).length !== ROLES.size || [...ROLES].some(r => !proposal.role_names[r])) fail('invalid role vocabulary');
  const seen = new Map();
  for (const row of proposal.entries) {
    const prefix = row.path + ': ';
    if (seen.has(row.path)) fail(prefix+'duplicate path');
    seen.set(row.path, row);
    if (!row.path || !SHA.test(row.blob)) fail(prefix+'invalid path/blob');
    if (!ORIGINS.has(row.origin) || (row.origin === 'WFC_CONS_003_BASELINE') !== old.has(row.path)) fail(prefix+'invalid origin');
    if (!INSPECTIONS.has(row.source_inspection)) fail(prefix+'invalid inspection class');
    if (row.source_inspection === 'HISTORICAL_REGISTER_AND_PINNED_TREE' && !old.has(row.path)) fail(prefix+'missing historical evidence');
    if (row.source_inspection === 'PINNED_TREE_ONLY' && old.has(row.path)) fail(prefix+'historical evidence omitted');
    if (row.status !== PROPOSED || row.system_owner !== UNRESOLVED || row.data_owner !== UNRESOLVED) fail(prefix+'unverified authority promotion');
    if (old.has(row.path)) {
      const historical = old.get(row.path);
      if (historical.system_owner !== UNRESOLVED || historical.data_owner !== UNRESOLVED) fail(prefix+'prior owner record changed; verified authority review required');
      if (row.prior_effect !== historical.effects) fail(prefix+'prior effect drift');
    }
    if (!ROLES.has(row.system_steward_role) || !ROLES.has(row.data_steward_review_role)) fail(prefix+'unknown proposed role');
    if (!Array.isArray(row.data_domain_review_roles) || new Set(row.data_domain_review_roles).size !== row.data_domain_review_roles.length || row.data_domain_review_roles.some(r => !['A2','A3','A4','A5','A6','A7','A8','A9','A10','A12'].includes(r))) fail(prefix+'invalid domain review roles');
    else if (row.data_domain_review_roles.length ? !row.data_domain_review_roles.includes(row.data_steward_review_role) : row.data_steward_review_role !== 'A0') fail(prefix+'candidate data routing not supported by domain list');
    if (!row.scope || !row.basis || !row.ambiguity || !row.prior_effect || typeof row.requires_binding_review !== 'boolean') fail(prefix+'missing evidence/boundary');
    if (!Array.isArray(row.evidence_paths) || !row.evidence_paths.includes(row.path)) fail(prefix+'missing path evidence');
    if (!Array.isArray(row.decision_issues) || !row.decision_issues.includes(200)) fail(prefix+'missing decision queue');
  }
  for (const path of old.keys()) if (!seen.has(path)) fail(path+': missing prior path');
  for (const row of proposal.entries) for (const evidence of row.evidence_paths ?? []) if (!seen.has(evidence)) fail(row.path+': evidence outside pinned mapping: '+evidence);
  if (seen.get(proposal.role_source)?.blob !== proposal.role_source_blob) fail('role source blob mismatch');
  const counts = proposal.path_counts;
  if (counts.historical !== old.size || counts.delta !== seen.size-old.size || counts.pinned_blob_reads !== proposal.entries.filter(row => row.source_inspection === 'PINNED_BLOB_READ').length || counts.verified_named_owners !== 0) fail('count mismatch');
  if (snapshot) {
    const actual = new Map(snapshot.map(row=>[row.path,row.sha]));
    for (const [path,sha] of actual) if (seen.get(path)?.blob !== sha) fail(path+': pinned tree missing or SHA mismatch');
    for (const path of seen.keys()) if (!actual.has(path)) fail(path+': not in pinned tree');
  }
  return errors;
}

export function gitSnapshot(commit, expectedTree) {
  if (!SHA.test(commit) || !SHA.test(expectedTree)) throw new Error('invalid pinned identifier');
  const actualTree = execFileSync('git',['rev-parse',commit+'^{tree}'],{encoding:'utf8'}).trim();
  if (actualTree !== expectedTree) throw new Error('pinned commit/tree mismatch');
  return execFileSync('git',['ls-tree','-r','-z',commit],{encoding:'utf8'}).split('\0').filter(Boolean)
    .map(line => { const tab=line.indexOf('\t'); const [,type,sha]=line.slice(0,tab).split(' ');return {type,sha,path:line.slice(tab+1)}; }).filter(row=>row.type==='blob');
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const proposal = JSON.parse(readFileSync('docs/wfc-cons-003/ownership-mapping-proposal.json','utf8'));
    const register = JSON.parse(readFileSync(proposal.prior_register,'utf8'));
    const args=process.argv.slice(2);
    let snapshot;
    if (args[0] === '--snapshot-json' && args.length === 2) snapshot=JSON.parse(readFileSync(args[1],'utf8'));
    else if (args.length === 0) snapshot=gitSnapshot(proposal.baseline_commit,proposal.baseline_tree);
    else throw new Error('usage: node scripts/check-ownership-mapping.mjs [--snapshot-json file]');
    const errors = validateOwnershipProposal(proposal,register,snapshot);
    if (errors.length) throw new Error(errors.join('\n'));
    console.log('Ownership proposal integrity PASS: '+proposal.entries.length+' pinned paths; verified named owners: 0. Not authority certification.');
  } catch (error) { console.error(error.message); process.exitCode=1; }
}
