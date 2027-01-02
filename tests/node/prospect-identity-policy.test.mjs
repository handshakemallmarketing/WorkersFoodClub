import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prospectSourceKey, classifyGuestVerification, classifyProspectRelationship, classifyPurposePermission } from '../../lib/prospect-identity-policy.js';

const sourceKey = prospectSourceKey('guest_intent','lead:fixture');
const lead = {lead_id:'lead:fixture',verified_at:'2026-12-31T12:01:00Z'};
const challenge = {lead_id:lead.lead_id,challenge_id:'challenge:1',state:'USED',created_at:'2026-12-31T12:00:00Z',expires_at:'2026-12-31T12:05:00Z'};
const verified = classifyGuestVerification(lead,[challenge]);
const link = {sourceKey,linkId:'link:1',status:'CONFIRMED',participantId:'participant:1',primaryMembershipId:'membership:primary',reviewEvidenceId:'review:1',verificationEvidenceId:verified.evidenceId};
const input = {sourceKey,verification:verified,confirmedLinks:[link],readerAuthorized:true};
const event = {sourceKey,eventId:'consent:1',sequence:1,purpose:'followup',granted:true,wordingVersion:'c3',wordingText:'Contact me about the groceries and household items and quantities I said I need, and about specific offers that match them.',channels:['whatsapp'],source:'survey'};
const permission = {sourceKey,purpose:'followup',channel:'whatsapp',events:[event],suppressed:false,verification:verified,readerAuthorized:true};

test('stable source identity preserves source namespace, never derives from typed names or phones',()=>{
  assert.equal(prospectSourceKey('guest_intent','lead:fixture'),sourceKey);
  assert.notEqual(prospectSourceKey('survey_d1','lead:fixture'),sourceKey);
  assert.throws(()=>prospectSourceKey('guest_intent','person@example.test'),/PROSPECT_SOURCE_INVALID/);
  assert.throws(()=>prospectSourceKey('unknown','lead:fixture'),/PROSPECT_SOURCE_INVALID/);
});
test('verified contact requires matching used challenge; replay of same evidence is stable',()=>{
  assert.deepEqual(verified,{status:'CONTACT_VERIFIED',sourceKey,evidenceId:'challenge:1'});
  assert.deepEqual(classifyGuestVerification(lead,[challenge,challenge]),verified);
  assert.equal(classifyGuestVerification({...lead,verified_at:null},[challenge]).status,'UNVERIFIED');
  for(const altered of [{...challenge,state:'OPEN'},{...challenge,lead_id:'other'},{...challenge,expires_at:lead.verified_at}]) assert.equal(classifyGuestVerification(lead,[altered]).status,'REVIEW_REQUIRED');
  assert.equal(classifyGuestVerification(lead,[challenge,{...challenge,challenge_id:'challenge:2'}]).status,'REVIEW_REQUIRED');
  assert.equal(classifyGuestVerification(lead,[challenge,{...challenge,state:'OPEN'}]).status,'REVIEW_REQUIRED');
});
test('household relation requires explicit existing confirmed evidence and never provisions membership',()=>{
  assert.equal(classifyProspectRelationship({...input,readerAuthorized:false}).status,'ACCESS_DENIED');
  assert.equal(classifyProspectRelationship({...input,verification:{status:'UNVERIFIED'}}).status,'UNVERIFIED');
  assert.equal(classifyProspectRelationship({...input,confirmedLinks:[]}).status,'VERIFIED_CONTACT_UNLINKED');
  assert.equal(classifyProspectRelationship({...input,confirmedLinks:[{...link,status:'PROPOSED'}]}).status,'VERIFIED_CONTACT_UNLINKED');
  assert.deepEqual(classifyProspectRelationship(input),{status:'CONFIRMED_RELATIONSHIP',participantId:'participant:1',householdMembershipId:'membership:primary',economicClassification:'NON_COMMITMENT'});
  assert.deepEqual(classifyProspectRelationship({...input,confirmedLinks:[link,link]}),classifyProspectRelationship(input));
  assert.equal(classifyProspectRelationship({...input,confirmedLinks:[link,{...link,linkId:'link:2',primaryMembershipId:'membership:other'}]}).status,'REVIEW_REQUIRED');
  assert.equal(classifyProspectRelationship({...input,confirmedLinks:[{...link,verificationEvidenceId:'other'}]}).status,'REVIEW_REQUIRED');
});
test('purpose and channel consent are independent; c2 or changed wording never silently grants c3',()=>{
  assert.equal(classifyPurposePermission(permission),true);
  for(const patch of [{purpose:'marketing'},{channel:'sms'},{purpose:'airtime'},{purpose:'survey_admin'},{readerAuthorized:false},{verification:{status:'UNVERIFIED'}},{suppressed:true},{suppressed:undefined},{events:[{...event,wordingVersion:'c2'}]},{events:[{...event,wordingVersion:'c4'}]},{events:[{...event,wordingText:'changed wording'}]},{verification:{...verified,sourceKey:'unrelated'}}]) assert.equal(classifyPurposePermission({...permission,...patch}),false);
});
test('append-only permission replay, newer withdrawal, source mismatch and conflict fail closed',()=>{
  const withdrawn={...event,eventId:'consent:2',sequence:2,granted:false,channels:[],source:'optout_page'};
  assert.equal(classifyPurposePermission({...permission,events:[event,event]}),true);
  assert.equal(classifyPurposePermission({...permission,events:[withdrawn,event]}),false);
  assert.equal(classifyPurposePermission({...permission,events:[event,{...event,channels:['sms']}]}),false);
  assert.equal(classifyPurposePermission({...permission,events:[event,{...withdrawn,sequence:1}]}),false);
  assert.equal(classifyPurposePermission({...permission,events:[{...event,sourceKey:'another'}]}),false);
  assert.equal(classifyPurposePermission({...permission,events:[{...event,source:'optout_page'}]}),false);
});

test('c3 contact wording guard is anchored to current recovered survey source',()=>{
  const source = readFileSync(new URL('../../workers/survey/src/worker.js',import.meta.url),'utf8');
  assert.match(source,/var CONSENT_VERSION = "c3"/);
  assert.ok(source.includes('followup: "'+event.wordingText+'"'));
  assert.ok(source.includes('marketing: "Send me ongoing offers and news from WorkersFoodClub."'));
});

test('a staff withdrawal is a recognised withdrawing source: latest event wins, so a later reviewed re-grant works, and staff can never grant',()=>{
  const withdrawal = {...event,eventId:'consent:2',sequence:2,granted:false,channels:[],source:'backoffice_withdrawal'};
  const regrant = {...event,eventId:'consent:3',sequence:3};
  assert.equal(classifyPurposePermission({...permission,events:[event]}),true);
  assert.equal(classifyPurposePermission({...permission,events:[event,withdrawal]}),false,'the later staff withdrawal blocks');
  assert.equal(classifyPurposePermission({...permission,events:[event,withdrawal,regrant]}),true,'a later survey re-grant is the latest word (suppression is a separate block)');
  assert.equal(classifyPurposePermission({...permission,events:[{...withdrawal,granted:true,channels:['whatsapp']}]}),false,'a staff source cannot grant');
  assert.equal(classifyPurposePermission({...permission,events:[event,{...withdrawal,source:'unknown_source'},regrant]}),false,'an unknown source still fails closed');
});
