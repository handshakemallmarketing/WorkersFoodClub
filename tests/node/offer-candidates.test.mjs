import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');

test('a candidate (COMING_SOON) may have no price; an open or closed offer may not', () => {
  const s = read('api/catalog-offers.js');
  assert.match(s, /priceMinor=b\.priceMinor==null\|\|b\.priceMinor===''\?null:Number\(b\.priceMinor\)/);
  assert.match(s, /priceMinor===null\?status!=='COMING_SOON'/);
  assert.equal((s.match(/\$\{priceMinor===null\?null:'GHS'\}/g) || []).length, 2, 'insert and update both null the currency with the price');
  assert.doesNotMatch(s, /,'GHS',\$\{method\}/);
});

test('the admin form lets the price stay blank and sends null', () => {
  assert.match(read('public/catalog-admin.html'), /name="priceGhs"[^>]*placeholder="Leave blank for a candidate"/);
  assert.doesNotMatch(read('public/catalog-admin.html'), /name="priceGhs"[^>]*required/);
  assert.match(read('public/catalog-admin.js'), /priceMinor:f\.priceGhs===''\?null:/);
});

test('members and guests see a not-stocked-yet item as a candidate they can ask for', () => {
  const s = read('public/member-shell.js');
  assert.match(s, /Not stocked yet/);
  assert.match(s, /I'd buy this if you stock it/);
  assert.match(s, /offer\.status==='CLOSED'\?''/, 'closed offers still take no answer');
});

test('the operator summary ranks candidates first by verified interest and counts only verified quantity', () => {
  const s = read('api/offer-intent-summary.js');
  assert.match(s, /ORDER BY \(o\.status='COMING_SOON'\) DESC, count\(\*\) FILTER \(WHERE r\.participant_id IS NOT NULL OR r\.verified_at IS NOT NULL\) DESC/);
  assert.match(s, /sum\(r\.quantity\) FILTER \(WHERE r\.participant_id IS NOT NULL OR r\.verified_at IS NOT NULL\)/);
});

test('editing an unpriced candidate keeps the price blank and promoting needs a real price', () => {
  const s = read('public/catalog-admin.js');
  assert.match(s, /hasPrice\?\(Number\(edit\.dataset\.price\)\/100\)\.toFixed\(2\):''/);
  assert.match(s, /priceMinor:priceGhs\.trim\(\)===''\?null:Math\.round/);
  assert.match(s, /priceGhs\.trim\(\)===''&&status!=='COMING_SOON'/);
});
