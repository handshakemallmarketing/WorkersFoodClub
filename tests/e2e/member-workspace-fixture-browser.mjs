// Browser-only UI characterization: real public scripts, synthetic in-process HTTP fixtures.
// This suite is deliberately not evidence of PostgreSQL, provider, hosted or settlement certification.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from '../../server/app.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { html:'text/html', js:'text/javascript', css:'text/css' };
const server = createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  const file = path === '/app' ? 'app.html' : path.slice(1);
  if (!/^[\w.-]+\.(html|js|css)$/.test(file)) { res.writeHead(404); res.end(); return; }
  try {
    const content = await readFile(new URL('../../public/'+file, import.meta.url));
    res.writeHead(200,{'Content-Type':types[file.split('.').at(-1)],'Cache-Control':'no-store'}); res.end(content);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch(process.env.WFC_CHROMIUM_PATH ? {executablePath:process.env.WFC_CHROMIUM_PATH} : {});
const offer={offerId:'offer:fixture-rice',name:'Fixture rice',description:'Synthetic sample',status:'OPEN',currency:'GHS',priceMinor:1000,fulfillmentMethod:'PICKUP'};
const ready={obligationId:'obligation:fixture',offerName:'Fixture ready',quantity:1,unit:'kg',acceptedAt:'2026-12-30T00:00:00Z',payment:{status:'CONFIRMED'},fulfillment:{state:'READY',fulfillmentId:'preview:fulfillment:00000000-0000-0000-0000-000000000001'}};
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
async function fixture({holdA=false,readyOrder=false}={}){
 const context=await browser.newContext();
 const page=await context.newPage();page.on('dialog',d=>d.dismiss());
 const calls=[],entered=deferred(),pending=deferred();let waitForA=false;
 let memberA='111111111111',memberB='222222222222';
 const member=(id)=> id===memberA?'Member A private':'Member B private';
 await page.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname;
   if(u.origin!==base){await route.abort();return;}
   if(!p.startsWith('/api/')){await route.continue();return;}
   const auth=req.headers()['authorization']||'', id=auth.replace('Bearer wfc_',''), data=req.postData()?req.postDataJSON():{};
   calls.push({p,auth,data});
   let body={ok:true},status=200;
   if(p==='/api/member-offers')body={ok:true,offers:[offer]};
   else if(p==='/api/me'){body={user:null};}
   else if(p==='/api/member-auth-challenge'){body={challengeId:data.memberId};}
   else if(p==='/api/member-auth-verify'){body={sessionToken:'wfc_'+data.challengeId};}
   else if(p==='/api/membership-status'){body={ok:true,memberAccessAvailable:!!id};}
   else if(p==='/api/club-session-check'){body={ok:true,bound:true};}
   else if(p==='/api/member-orders'||p==='/api/member-notifications'){
     if(!id){status=401;body={ok:false,error:'AUTHENTICATION_REQUIRED'};}
     else {
       if(holdA && waitForA && id===memberA){entered.resolve();await pending.promise;}
       if(p==='/api/member-orders')body={ok:true,orders:[readyOrder?ready:{...ready,offerName:member(id),fulfillment:null,payment:null}]};
       else body={ok:true,notifications:[{subject:member(id),body:'Synthetic notice',eventId:'event:fixture',eventType:'FIXTURE',status:'DELIVERED',deliveredAt:'2026-12-30T00:00:00Z'}]};
     }
   }else if(p==='/api/commit-sandbox'){
     if(!id||data.offerId!==offer.offerId){status=400;body={ok:false,error:'FIXTURE_OFFER_OR_IDENTITY_INVALID'};}
   }else if(p==='/api/fulfillment-release-code'){
     if(!id){status=403;body={ok:false,error:'MEMBER_CREDENTIAL_REQUIRED'};}
     else body={ok:true,releaseCode:'SYNTHETIC-CODE',expiresAt:'2027-01-01T00:00:00Z'};
   }
   await route.fulfill({status,json:body}).catch(()=>{});
 });
 await page.goto(base+'/app');
 await page.getByRole('button',{name:'Browse Offers',exact:true}).click();
 await page.getByRole('button',{name:'Sign in to order',exact:true}).waitFor();
 async function signIn(id=memberA,fromOffer=false){
   if(fromOffer) await page.getByRole('button',{name:'Sign in to order',exact:true}).click();
   else await page.locator('#auth-chip').click();
   await page.getByPlaceholder('Member Number').fill(id);
   await page.getByRole('button',{name:'Send phone verification code'}).click();
   await page.getByPlaceholder('6-digit code').fill('123456');
   await page.getByRole('button',{name:'Verify and sign in'}).click();
   await page.waitForFunction(()=>document.body.dataset.memberAccess==='enabled' && document.body.dataset.clubSession==='ok');
 }
 async function logout(){await page.evaluate(()=>window.FoodClubAuth.signOut());}
 return {page,context,calls,signIn,logout,memberA,memberB,hold(){waitForA=true;},entered,pending};
}
const cases=[
 ['enterprise-first browser entry uses the real dispatch and retains secondary information on desktop and mobile',async()=>{
   const at=p=>fileURLToPath(new URL(p,import.meta.url));
   const {rewrites,redirects}=JSON.parse(readFileSync(at('../../config/routes.json'),'utf8'));
   const entryServer=createApp({env:{APP_ENV:'preview',SITE_PASSWORD:'synthetic-entry-password'},apiDir:at('../../api'),publicDir:at('../../public'),rewrites,redirects});
   await new Promise(resolve=>entryServer.listen(0,'127.0.0.1',resolve));
   const origin='http://127.0.0.1:'+entryServer.address().port;
   try{
     for(const viewport of [{width:1280,height:800},{width:375,height:700}]){
       const context=await browser.newContext({viewport});
       try{
         await context.route('**/api/**',route=>route.fulfill({status:401,json:{ok:false,error:'FIXTURE_GUEST'}}));
         const page=await context.newPage();
         await page.goto(origin+'/'); await page.locator('input[name=password]').fill('synthetic-entry-password');
         await page.getByRole('button',{name:'Enter'}).click();
         await page.waitForURL(origin+'/app'); await page.locator('#wfc-site-header').waitFor();
         assert.equal(await page.locator('#dashboard').isVisible(),true);
         assert.equal(await page.locator('[data-view="orders"]').isVisible(),false);
         assert.equal(await page.locator('[data-view="notifications"]').isVisible(),false);
         assert.match(await page.locator('#dashboard h2').innerText(),/Stronger household food purchasing power/);
         await page.getByRole('link',{name:'How it works'}).click(); await page.waitForURL(origin+'/about#how');
         assert.match(await page.locator('h1').innerText(),/Stronger food purchasing power/);
         await page.goto(origin+'/#faq'); await page.waitForURL(origin+'/about#faq');
         await page.locator('#wfc-site-header .logo').click(); await page.waitForURL(origin+'/app');
         await page.locator('#wfc-site-header').waitFor();
         for(const p of ['/','/about','/signin','/join','/employee']){
           await page.goto(origin+p); await page.locator('#wfc-site-header').waitFor();
           assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1),p+' must not overflow at '+viewport.width);
         }
       }finally{await context.close();}
     }
   }finally{entryServer.closeAllConnections();await new Promise(resolve=>entryServer.close(resolve));}
 }],
 ['guest-to-member transition retains exact offer identifier and checkout CTA',async()=>{
   const h=await fixture();try{
     const {page,calls}=h;
     assert.equal(calls.filter(c=>c.p==='/api/commit-sandbox').length,0);
     await h.signIn(h.memberA,true);
     const button=page.locator('[data-commit-offer]');
     assert.equal(await button.getAttribute('data-commit-offer'),offer.offerId);
     await button.click();
     await page.waitForFunction(()=>document.getElementById('orders')?.classList.contains('active'));
     const commits=calls.filter(c=>c.p==='/api/commit-sandbox');assert.equal(commits.length,1);assert.equal(commits[0].data.offerId,offer.offerId);assert.equal(commits[0].auth,'Bearer wfc_'+h.memberA);
     assert.equal(await page.locator('#auth-modal').isVisible(),false,'no stale guest handler opens sign-in during member commit');
   }finally{await h.context.close();}
 }],
 ['member workspace visibly exposes orders, account control and contextual membership; logout hides private destinations',async()=>{
   const h=await fixture();try{
     const {page}=h;
     assert.equal(await page.locator('[data-view="orders"]').isVisible(),false);
     assert.equal(await page.locator('[data-view="notifications"]').isVisible(),false);
     await h.signIn();
     assert.equal(await page.locator('[data-view="orders"]').isVisible(),true);
     assert.equal(await page.locator('#auth-chip').isVisible(),true);
     assert.equal(await page.locator('#membership-link').isVisible(),true);
     await page.locator('[data-view="orders"]').click();
     await page.locator('#orders-list').getByText('Member A private').waitFor();
     await page.locator('#auth-chip').click();await page.getByRole('button',{name:'Sign out'}).click();
     await page.waitForFunction(()=>document.body.dataset.memberAccess==='disabled');
     assert.equal(await page.locator('[data-view="orders"]').isVisible(),false);
     assert.equal(await page.locator('#membership-link').count(),0);
     assert.equal(await page.locator('#orders-list').getByText('Member A private').count(),0);
     assert.equal(await page.locator('#orders').evaluate(e=>e.classList.contains('active')),false);
   }finally{await h.context.close();}
 }],
 ['delayed prior-member order and notification responses cannot replace current member projections',async()=>{
   const h=await fixture({holdA:true});try{
     const {page}=h;await h.signIn();
     await page.locator('#orders-list').getByText('Member A private').waitFor({state:'attached'});
     h.hold();
     const held=page.evaluate(()=>Promise.all([window.refreshOrders(),window.refreshMemberNotifications()])).catch(()=>{});
     await h.entered.promise;
     await h.logout();
     await h.signIn(h.memberB);
     await page.locator('#orders-list').getByText('Member B private').waitFor({state:'attached'});
     await page.locator('#notifications-list').getByText('Member B private').waitFor({state:'attached'});
     h.pending.resolve();await held;
     assert.equal(await page.locator('#orders-list').getByText('Member A private').count(),0);
     assert.equal(await page.locator('#notifications-list').getByText('Member A private').count(),0);
     assert.equal(await page.locator('#orders-list').getByText('Member B private').count(),1);
   }finally{h.pending.resolve();await h.context.close();}
 }],
 ['pickup-code control uses current canonical member bearer',async()=>{
   const h=await fixture({readyOrder:true});try{
     const {page,calls}=h;await h.signIn();
     await page.evaluate(()=>window.activate('orders'));
     await page.getByRole('button',{name:'Get pickup code'}).click();
     await page.getByText(/Pickup code: SYNTHETIC-CODE/).waitFor({timeout:2500});
     assert.equal(calls.find(c=>c.p==='/api/fulfillment-release-code').auth,'Bearer wfc_'+h.memberA);
   }finally{await h.context.close();}
 }]
];
let fails=0;
try{for(const [name,fn] of cases){try{await fn();console.log('PASS: '+name);}catch(e){fails++;console.error('FAIL: '+name+' — '+e.message);}}}
finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
console.log('Member workspace UI fixture: '+(cases.length-fails)+'/'+cases.length+' passed (not hosted/backend certification)');
if(fails)process.exitCode=1;
