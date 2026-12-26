import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read=p=>fs.readFileSync(new URL('../public/'+p,import.meta.url),'utf8');
const ui=read('offer-intent.js'),shell=read('member-shell.js'),index=read('index.html'),auth=read('member-auth.js');

test('the offer-intent script is loaded on the home page after the shell',()=>{
  assert.match(index,/<script src="\/offer-intent\.js"><\/script>/);
  assert.ok(index.indexOf('/member-shell.js')<index.indexOf('/offer-intent.js'));
});
test('the UI talks to the three endpoints',()=>{
  for(const p of ['/api/offer-intent','/api/offer-intent-verify','/api/offer-view'])assert.ok(ui.includes("'"+p+"'"),p);
});
test('Save stays disabled until both name and phone have text',()=>{
  assert.match(ui,/save\.disabled\s*=\s*!\(name\.input\.value\.trim\(\)\s*&&\s*phone\.input\.value\.trim\(\)\)/);
  assert.match(ui,/save\.disabled\s*=\s*true/);
});
test('typed values are never put into markup or the console',()=>{
  assert.doesNotMatch(ui,/innerHTML|insertAdjacentHTML|document\.write/);
  assert.doesNotMatch(ui,/console\./);
});
test('members send no name or phone; the member session is attached by the existing auth wrapper',()=>{
  assert.match(ui,/FoodClubAuth\??\.memberAccessAvailable/);
  assert.match(auth,/protectedPaths = new Set\(\[[^\]]*'\/api\/offer-intent'/);
});
test('offer cards carry the button and the count, and a re-render never wipes an open form',()=>{
  assert.match(shell,/data-intent-offer/);assert.match(shell,/interestCount/);
  assert.match(shell,/foodclub:offers-rendered/);
  assert.match(shell,/if\(document\.querySelector\('\[data-intent-form\]'\)\)return;/);
});
