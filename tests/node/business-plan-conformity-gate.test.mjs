import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, evidenceDigest } from '../../scripts/check-business-plan-conformity.mjs';
const body = [
  'Impact: governance-only',
  'Business basis: WFC-BP-002 chapters 1 and 2; preserve purchasing power purpose.',
  'Existing capability and reuse: Preserve canonical membership and existing order infrastructure.',
  'Acceptance evidence: Review route and policy matrix; run named regression tests.',
  'Operational boundaries: No production mutation or payment enablement.',
  'Outstanding decisions: None (no new decision)',
].join('\n');
const pr = { body, user: { login:'author' }, head:{sha:'head-one'} };
const approved = {id:1, state:'APPROVED', user:{login:'reviewer',type:'User'}, author_association:'COLLABORATOR', commit_id:'head-one', body:'WFC-BPC-APPROVED '+evidenceDigest(body), submitted_at:'2026-12-30T15:00:00Z'};
test('passes complete evidence and independent exact-head digest approval',()=>assert.equal(evaluate(pr,[approved]).ok,true));
test('rejects missing or placeholder fields',()=>assert.equal(evaluate({...pr,body:'Impact: governance-only\nBusiness basis: TBD'},[approved]).ok,false));
test('rejects duplicate ambiguous field',()=>assert.equal(evaluate({...pr,body:body+'\nImpact: changes-business'},[approved]).ok,false));
test('rejects stale approval after head moves',()=>assert.equal(evaluate({...pr,head:{sha:'head-two'}},[approved]).ok,false));
test('rejects approval after PR evidence edits',()=>assert.equal(evaluate({...pr,body:body+'\nChanged evidence'},[approved]).ok,false));
test('rejects author, bot and unaffiliated approvals',()=>{for(const r of [{...approved,user:{login:'author',type:'User'}},{...approved,user:{login:'copilot',type:'Bot'}},{...approved,author_association:'NONE'}])assert.equal(evaluate(pr,[r]).ok,false)});
test('rejects later changes-requested or dismissed review; comment does not erase approval',()=>{for(const state of ['CHANGES_REQUESTED','DISMISSED'])assert.equal(evaluate(pr,[approved,{...approved,id:2,state,submitted_at:'2026-12-30T16:00:00Z'}]).ok,false);assert.equal(evaluate(pr,[approved,{...approved,id:2,state:'COMMENTED'}]).ok,true)});
test('rejects unrelated or uncited business basis even if approved',()=>{const b=body.replace(/Business basis:.*\n/,'Business basis: Tests passed without linking a requirement.\n');assert.equal(evaluate({...pr,body:b},[{...approved,body:'WFC-BPC-APPROVED '+evidenceDigest(b)}]).ok,false)});
