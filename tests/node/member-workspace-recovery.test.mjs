import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const src=name=>readFileSync(new URL('../../public/'+name,import.meta.url),'utf8');
const flush=()=>new Promise(r=>setImmediate(r));
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
const json=body=>({ok:true,json:async()=>body});
class Element {
 constructor(){this.dataset={};this.style={};this.hidden=false;this.innerHTML='';this.textContent='';this.listeners={};this.children=[];this.classes=new Set();this.classList={contains:k=>this.classes.has(k),toggle:(k,v)=>v?this.classes.add(k):this.classes.delete(k)};}
 addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}
 click(){for(const fn of this.listeners.click??[])fn({target:this});}
 removeAttribute(k){if(k==='data-commit-offer')delete this.dataset.commitOffer;}
 toggleAttribute(k,v){if(k==='hidden')this.hidden=v;}
 setAttribute(){}
 querySelector(){return null;}
 querySelectorAll(){return [];}
 prepend(){}
 appendChild(e){this.children.push(e);}
 append(...e){this.children.push(...e);}
}
function harness({request=()=>undefined,withOffer=false}={}){
 const ids=Object.fromEntries(['dashboard','orders','notifications','orders-list','orders-source','notifications-list','notifications-source','offer-grid','offers-source','auth-chip','non-member-landing'].map(k=>[k,new Element()]));
 ids.dashboard.classes.add('active'); for(const k of ['dashboard','orders','notifications'])ids[k].id=k;
 const ordersNav=new Element(),notificationsNav=new Element(),ordersGo=new Element(),nav=new Element(),offer=new Element();ordersNav.dataset.view='orders';notificationsNav.dataset.view='notifications';ordersGo.dataset.go='orders';offer.dataset.commitOffer='offer:rice';offer.textContent='Commit in sandbox';let clicks=0;ids['auth-chip'].addEventListener('click',()=>clicks++);
 const events={},calls=[];const lookup=k=>ids[k]??nav.children.find(e=>e.id===k&&!e.removed)??null;
 const doc={body:new Element(),getElementById:lookup,createElement:()=>{const e=new Element();e.remove=()=>{e.removed=true;};return e;},querySelector(s){if(s==='.sidebar nav')return nav;if(s==='[data-view="notifications"]')return notificationsNav;return null;},querySelectorAll(s){if(s==='[data-view="orders"],[data-go="orders"]')return[ordersNav,ordersGo];if(s==='[data-view="orders"], [data-go="orders"]')return[ordersNav,ordersGo];if(s==='.view')return[ids.dashboard,ids.orders,ids.notifications];if(s==='.nav-item')return[ordersNav,notificationsNav];if(s==='[data-view]')return[ordersNav,notificationsNav];if(s==='[data-go]')return[ordersGo];if(s.includes('data-commit-offer')&&withOffer)return[offer];return[];},addEventListener(k,fn){(events[k]??=[]).push(fn);}};
 const window={scrollTo(){},addEventListener(k,fn){(events[k]??=[]).push(fn);},dispatchEvent(e){for(const fn of events[e.type]??[])fn(e);},fetch:async(p,opts)=>{calls.push({p,opts});return request(p,opts)??json({ok:true,offers:[],orders:[],notifications:[]});}};
 const ctx=vm.createContext({document:doc,window,fetch:(...a)=>window.fetch(...a),location:{origin:'https://example.invalid'},URL,Request,Response,Headers,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail;}},MutationObserver:class{observe(){}},Node:{ELEMENT_NODE:1},crypto:{randomUUID:()=> 'fixture-id'},alert(){},Date});
 const load=name=>vm.runInContext(src(name),ctx);
 const auth=active=>window.dispatchEvent({type:'foodclub:auth-state',detail:{memberAccessAvailable:active,identityVerified:active}});
 return {ids,nav,offer,ordersNav,ordersGo,notificationsNav,window,ctx,calls,load,auth,clicks:()=>clicks};
}
test('guest offer CTA restores the original offer identity and no longer launches sign-in when active',()=>{
 const h=harness({withOffer:true});h.load('entry-journey-guard.js');h.auth(false);
 assert.equal(h.offer.dataset.commitOffer,undefined);h.offer.click();assert.equal(h.clicks(),1);
 h.auth(true);assert.equal(h.offer.dataset.commitOffer,'offer:rice');
 h.offer.click();assert.equal(h.clicks(),1);
 h.auth(false);h.auth(true);assert.equal(h.offer.dataset.commitOffer,'offer:rice');
});
const order=name=>({offerName:name,quantity:1,unit:'kg',obligationId:'fixture',acceptedAt:'2026-12-30T00:00:00Z'});
const notice=name=>({subject:name,body:'fixture',eventType:'FIXTURE',status:'DELIVERED',eventId:'event',deliveredAt:'2026-12-30T00:00:00Z'});
test('old member order and notification responses cannot replace a new member projection',async()=>{
 const aOrders=deferred(),aNotices=deferred();let member='A';
 const h=harness({request:p=>p==='/api/member-orders'?(member==='A'?aOrders.promise:json({ok:true,orders:[order('PRIVATE-B')]})):p==='/api/member-notifications'?(member==='A'?aNotices.promise:json({ok:true,notifications:[notice('PRIVATE-B')]})):undefined});
 h.load('member-shell.js');h.load('notifications.js');h.auth(true);await flush();
 h.auth(false);member='B';h.auth(true);await flush();
 assert.match(h.ids['orders-list'].innerHTML,/PRIVATE-B/);assert.match(h.ids['notifications-list'].innerHTML,/PRIVATE-B/);
 aOrders.resolve(json({ok:true,orders:[order('PRIVATE-A')]}));aNotices.resolve(json({ok:true,notifications:[notice('PRIVATE-A')]}));await flush();
 assert.doesNotMatch(h.ids['orders-list'].innerHTML,/PRIVATE-A/);assert.doesNotMatch(h.ids['notifications-list'].innerHTML,/PRIVATE-A/);
});
test('revocation clears private projections and contextual member destinations immediately',async()=>{
 const h=harness({request:p=>p==='/api/member-orders'?json({ok:true,orders:[order('PRIVATE-A')]}):p==='/api/member-notifications'?json({ok:true,notifications:[notice('PRIVATE-A')]}):undefined});
 h.load('member-shell.js');h.load('notifications.js');h.load('member-links.js');h.auth(true);await flush();
 assert.match(h.ids['orders-list'].innerHTML,/PRIVATE-A/);assert.match(h.ids['notifications-list'].innerHTML,/PRIVATE-A/);
 assert.equal(h.nav.children.filter(e=>!e.removed).length,2);
 h.window.activate('orders');h.auth(false);
 assert.doesNotMatch(h.ids['orders-list'].innerHTML,/PRIVATE-A/);assert.doesNotMatch(h.ids['notifications-list'].innerHTML,/PRIVATE-A/);
 assert.equal(h.nav.children.filter(e=>!e.removed).length,0);assert.equal(h.ids.orders.classes.has('active'),false);
 assert.equal(h.ordersNav.hidden,true);assert.equal(h.ordersGo.hidden,true);
});
