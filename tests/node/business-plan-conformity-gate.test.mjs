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
const pr = { body, head:{sha:'head-one'}, base:{ref:'main'} };
const expected = {head:'head-one', base:'main', bodyDigest:evidenceDigest(body)};
test('passes complete current evidence without a human review',()=>assert.equal(evaluate(pr,expected).ok,true));
test('rejects missing or placeholder fields',()=>assert.equal(evaluate({...pr,body:'Impact: governance-only\nBusiness basis: TBD'}).ok,false));
test('rejects duplicate ambiguous field',()=>assert.equal(evaluate({...pr,body:body+'\nImpact: changes-business'}).ok,false));
test('rejects stale head',()=>assert.equal(evaluate({...pr,head:{sha:'head-two'}},expected).ok,false));
test('rejects stale evidence digest after edit',()=>assert.equal(evaluate({...pr,body:body+'\nChanged evidence'},expected).ok,false));
test('rejects wrong base',()=>assert.equal(evaluate({...pr,base:{ref:'other'}},expected).ok,false));
test('re-evaluates valid revised evidence on fresh event',()=>{const b=body+'\nChanged evidence';assert.equal(evaluate({...pr,body:b},{...expected,bodyDigest:evidenceDigest(b)}).ok,true);});
test('rejects unrelated or uncited business basis',()=>{const b=body.replace(/Business basis:.*\n/,'Business basis: Tests passed without linking a requirement.\n');assert.equal(evaluate({...pr,body:b}).ok,false);});
