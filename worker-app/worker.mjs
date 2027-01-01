// Ported from the Cloudflare Worker "workersfoodclub", version 42 (7535c8dd-051e-4ac6-a5c1-c0facc63c36d), by tools/port-worker.mjs. DO NOT EDIT BY HAND:
// change source/cloudflare/worker.js (or tools/port-worker.mjs) and run `node tools/port-worker.mjs`.
// Differences from the Worker: ORIGIN, the Turnstile site key and verify URL come from environment variables; login history falls back to the
// cf-ipcountry header; the privacy text names Railway. Bindings env.DB / EMAIL / IMAGES / RL_* are provided by shim.mjs.

const ORIGIN = process.env.PUBLIC_ORIGIN || 'https://workersfoodclub.com';
const FROM = {email:'hello@workersfoodclub.com', name:'Workers Food Club'};
const TS_SITEKEY = process.env.TURNSTILE_SITEKEY || '0x4AAAAAAG_ssqhS9WNPkPKe';
const TS_VERIFY_URL = process.env.TURNSTILE_VERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TSW = '<div class="cf-turnstile" data-sitekey="'+TS_SITEKEY+'"></div><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></'+'script>';
const CSS = ":root{--ink:#1f1a17;--paper:#faf5ec;--accent:#d9481c;--green:#2f5d3a;--muted:#6b625a}*{box-sizing:border-box;margin:0}body{font-family:Georgia,'Times New Roman',serif;background:var(--paper);color:var(--ink);line-height:1.6}a{color:inherit}header{display:flex;justify-content:space-between;align-items:center;padding:1.25rem 5vw;border-bottom:2px solid var(--ink)}.logo{font:800 1.25rem system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;text-decoration:none}.logo span{color:var(--accent)}nav{display:flex;flex-wrap:wrap;gap:.25rem 1.25rem}nav a{font:600 .95rem system-ui,sans-serif;text-decoration:none;white-space:nowrap}nav a:hover{color:var(--accent)}.hero{padding:7rem 5vw 6rem;background:var(--ink);color:var(--paper);text-align:center}.hero h1{font:800 clamp(2.5rem,7vw,5rem)/1.05 system-ui,sans-serif;max-width:14ch;margin:0 auto 1.5rem;letter-spacing:-.02em}.hero h1 em{color:#ff8a5c;font-style:normal}.hero p{font-size:1.25rem;max-width:36rem;margin:0 auto 2.5rem;opacity:.85}.btn{display:inline-block;background:var(--accent);color:#fff;padding:.9rem 2rem;font:700 1rem system-ui,sans-serif;text-decoration:none;border-radius:4px;border:0;cursor:pointer}.btn:hover{background:#b83a14}.btn:disabled{opacity:.6;cursor:wait}.btn.alt{background:transparent;color:var(--ink);border:2px solid var(--ink)}section{padding:5rem 5vw;max-width:1100px;margin:auto}h2{font:800 2rem system-ui,sans-serif;margin-bottom:2rem;letter-spacing:-.01em}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1.5rem}.card{background:#fff;border:2px solid var(--ink);padding:1.75rem;border-radius:6px}.card h3{font:700 1.2rem system-ui,sans-serif;margin-bottom:.5rem}.card .n{font:800 2.5rem system-ui,sans-serif;color:var(--accent)}.menu{background:var(--green);color:var(--paper);max-width:none}.menu .card{background:transparent;border-color:var(--paper)}.menu .card p{opacity:.85}dl dt{font:700 1.1rem system-ui,sans-serif;margin-top:1.5rem}dl dd{color:var(--muted)}.join{background:#fff;border-top:2px solid var(--ink);border-bottom:2px solid var(--ink);max-width:none}.narrow{max-width:560px;margin:auto}form{display:grid;gap:1rem}label{font:600 .9rem system-ui,sans-serif;display:grid;gap:.35rem}input,textarea{font:1rem system-ui,sans-serif;padding:.75rem;border:2px solid var(--ink);border-radius:4px;background:var(--paper);width:100%}input:focus,textarea:focus{outline:3px solid var(--accent);outline-offset:1px}.hp{position:absolute;left:-9999px}.msg{font:600 1rem system-ui,sans-serif;min-height:1.5rem}.msg.ok{color:var(--green)}.msg.err{color:#b00020}.hint{font:.85rem system-ui,sans-serif;color:var(--muted)}footer{padding:2.5rem 5vw;border-top:2px solid var(--ink);text-align:center;font:.9rem system-ui,sans-serif;color:var(--muted)}dl.me{display:grid;grid-template-columns:max-content 1fr;gap:.5rem 1.5rem;font-family:system-ui,sans-serif}dl.me dt{margin:0}header{flex-wrap:wrap;gap:.75rem 1.5rem}dl.me dd,.card{overflow-wrap:anywhere;min-width:0}@media(max-width:600px){dl.me{grid-template-columns:1fr;gap:.15rem}dl.me dd{margin-bottom:.9rem}.card{padding:1.25rem}}";
const NAV = '<header><a class="logo" href="/">Workers <span>Food</span> Club</a><nav><a href="/about#how">How it works</a><a href="/about#faq">FAQ</a><a class="pl" href="/prices">Price list</a><a href="/join">Join</a><a href="/employee">Employee</a><a id="authlink" href="/signin">Member sign in</a></nav></header>';
const AUTHJS = "fetch('/api/me').then(r=>r.json()).then(j=>{if(j.user){var a=document.getElementById('authlink');a.textContent='My account';a.href='/account';if(!document.querySelector('a.pl')){var n=document.createElement('a');n.className='pl';n.href='/prices';n.textContent='Price list';a.parentNode.insertBefore(n,a)}}}).catch(()=>{});async function post(u,b){const r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b||{})});let j={};try{j=await r.json()}catch(e){}return{ok:r.ok,j}}function wire(id,url){const f=document.getElementById(id),m=f.querySelector('.msg');f.addEventListener('submit',async e=>{e.preventDefault();const b=f.querySelector('button');m.className='msg';m.textContent='';if(!f.reportValidity())return;b.disabled=true;try{const{ok,j}=await post(url,Object.fromEntries(new FormData(f)));if(ok){m.className='msg ok';m.textContent=j.message||'Done';if(j.redirect){location.href=j.redirect;return}}else{m.className='msg err';m.textContent=j.error||'Something went wrong.'}}catch(_){m.className='msg err';m.textContent='Network error. Please try again.'}try{if(window.turnstile)turnstile.reset()}catch(e){}b.disabled=false})}";
function page(title, body, js){return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+title+'</title><meta name="description" content="WorkersFoodClub organizes member household food demand and coordinates sourcing and fulfilment to improve purchasing power and price resilience in Ghana."><style>'+CSS+'</style></head><body>'+NAV+body+'<footer>&copy; 2026 Workers Food Club. All rights reserved. &middot; <a href="/privacy">Privacy policy</a></footer><script>'+AUTHJS+(js||'')+'</script></body></html>'}
const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const HOME = page('Workers Food Club — Stronger household food purchasing power',
'<div class="hero"><h1>Stronger food purchasing power for <em>member households.</em></h1><p>WorkersFoodClub is a member-centered enterprise that organizes household food demand and coordinates sourcing, inventory and fulfilment to help members achieve lower comparable food costs and greater price resilience. The proposed first pilot focuses on government-worker households in Greater Accra.</p><a class="btn" href="#join">Create a website account</a></div>'+
'<section id="how"><h2>How it works</h2><div class="grid"><div class="card"><div class="n">1</div><h3>Create an account</h3><p>You can sign in after creating an account. Account creation does not establish eligibility or active membership.</p></div><div class="card"><div class="n">2</div><h3>Organize household demand</h3><p>Members share their food requirements and purchasing preferences. Interest is not a binding order or procurement authorization.</p></div><div class="card"><div class="n">3</div><h3>Coordinate supply and fulfilment</h3><p>WorkersFoodClub assesses qualified supply, full costs and feasible collection arrangements before making authorized offers. No saving, price or availability is guaranteed.</p></div></div></section>'+
'<div class="menu"><section id="status"><h2>Where we are</h2><p>The commercial pilot has not opened. We are collecting website account registrations and planning the first collection point in Greater Accra. Prices, locations and start dates will appear here once confirmed. Payments are not open.</p></section></div>'+
'<div class="join"><section id="join" style="max-width:none"><div class="narrow"><h2>Create a website account</h2><form id="f" novalidate><label>Name<input name="name" required maxlength="100" autocomplete="name"></label><label>Email<input name="email" type="email" required maxlength="200" autocomplete="email"></label><label>Password<input name="password" type="password" required minlength="8" maxlength="200" autocomplete="new-password"></label><p class="hint">At least 8 characters. You will be logged in right away, and we will email you a link to confirm your address. A website account is not active membership.</p><label>How many people in your household?<input name="party_size" type="number" min="1" max="20" value="1"></label><label>Anything we should know? (allergies, questions)<textarea name="notes" rows="3" maxlength="1000"></textarea></label><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">'+TSW+'<button class="btn" type="submit">Create account</button><p class="msg" role="status"></p><p class="hint">Already have an account? <a href="/login">Log in</a></p></form></div></section></div>'+
'<section id="faq"><h2>Questions</h2><dl><dt>Who can join?</dt><dd>Creating a website account does not establish membership eligibility. Government-worker households are the initial market, not the permanent definition of WorkersFoodClub. Acceptance follows the governing eligibility policy.</dd><dt>What does it cost?</dt><dd>Ordinary eligible applicants require approval and confirmed settlement of the governed annual membership subscription before active membership rights are established. Nothing is charged when you create a website account.</dd><dt>When does it open?</dt><dd>No date has been set. This page will be updated when there is one.</dd></dl></section>',
"wire('f','/api/signup')");
const LOGIN = page('Log in — Workers Food Club','<section><div class="narrow"><h2>Log in</h2><form id="l" novalidate><label>Email<input name="email" type="email" required maxlength="200" autocomplete="email"></label><label>Password<input name="password" type="password" required maxlength="200" autocomplete="current-password"></label><button class="btn" type="submit">Log in</button><p class="msg" role="status"></p><p class="hint"><a href="/forgot">Forgot your password?</a> &middot; New here? <a href="/join">Join the club</a></p></form></div></section>',"wire('l','/api/login')");
const FORGOT = page('Reset your password — Workers Food Club','<section><div class="narrow"><h2>Reset your password</h2><form id="fg" novalidate><p class="hint">Enter your email and we will send you a link to choose a new password.</p><label>Email<input name="email" type="email" required maxlength="200" autocomplete="email"></label>'+TSW+'<button class="btn" type="submit">Send reset link</button><p class="msg" role="status"></p></form></div></section>',"wire('fg','/api/forgot')");
function resetPage(token){return page('Choose a new password — Workers Food Club','<section><div class="narrow"><h2>Choose a new password</h2><form id="rs" novalidate><input type="hidden" name="token" value="'+esc(token)+'"><label>New password<input name="password" type="password" required minlength="8" maxlength="200" autocomplete="new-password"></label><button class="btn" type="submit">Save password</button><p class="msg" role="status"></p></form></div></section>',"wire('rs','/api/reset')")}
const PRIVACY = page('Privacy policy \u2014 Workers Food Club', '<section><div class="narrow"><h2>Privacy policy</h2><p class="hint">Last updated 28 December 2026</p>'
+'<h3>Who we are</h3><p>Workers Food Club runs this website. The club has not opened yet. To reach us about your data, email <a href="mailto:hello@workersfoodclub.com">hello@workersfoodclub.com</a>.</p>'
+'<h3>What we collect</h3><ul>'
+'<li><strong>When you register:</strong> your name, email address, household size, an optional note, and a password. We store the password only as a salted hash, never in readable form.</li>'
+'<li><strong>When you use your account:</strong> a login session cookie, and a count of failed login attempts so we can lock an account after repeated failures. We also keep a short record of recent sign-in attempts: the time, whether it worked, the browser and device type, the country, and a short code derived from the network address. You can see yours on your account page.</li><li>When an administrator posts an announcement, we can email it to verified members, using your name and email address. You can switch these emails off on your account page or with the unsubscribe link in each email; that link contains a random key stored with your account.</li>'
+'<li><strong>When you vote on the price list:</strong> members vote as their account. Visitors get a random identifier cookie named <code>vid</code>, kept for one year and stored on our side only as a hash. We also store a shortened hash of your network address with each vote, to cap votes per network per day.</li>'
+'<li><strong>Technical logs:</strong> our hosting provider records requests to the site (such as time, page and response status) for security and troubleshooting. Query strings are redacted because verification and reset links carry a secret.</li></ul>'
+'<h3>Why we use it</h3><p>To create and secure your account, send the verification and password reset emails you ask for, show opening details on your account page once they are set, and show vote counts on the price list. We do not sell your data, and we do not use it for advertising.</p>'
+'<h3>Who can see it</h3><p>Club administrators can see members\u2019 names, email addresses and registration details. Visitors and other members cannot. Vote counts are shown without names. Administrator actions, such as changing prices or roles, are recorded in an audit log with the administrator\u2019s employee identifier, not their email address. Entries older than one year are deleted when the next administrator action is recorded.</p>'
+'<h3>Services we use</h3><p>' + (function () {   var e = process.env, cut = e.PRIVACY_STATE === "cutover", rw = !!e.RAILWAY_ENVIRONMENT_ID, ts = !!e.TURNSTILE_SITEKEY || cut;   var host = ""; try { host = new URL(e.S3_ENDPOINT || "").hostname; } catch (x) {}   var photos = !!e.S3_BUCKET, r2 = /(^|\.)r2\.cloudflarestorage\.com$/.test(host), rwb = /(^|\.)railway\.app$/.test(host);   var t = rw ? "The site and its database run on Railway, which hosts the code and stores our data." : "The site and its database run on the server that operates this deployment.";   t += photos ? " Item photos are stored in " + (r2 ? "Cloudflare R2 object storage" : rwb ? "a Railway storage bucket" : "an S3-compatible object storage bucket") + "." : " This deployment stores no item photos (no image storage is configured).";   if (cut) t += " Cloudflare provides our domain name service and traffic protection and sends our emails.";   if (ts) t += " Cloudflare Turnstile runs the spam check on the sign-up and forgot-password forms; it checks the browser and may process your network address.";   var who = []; if (rw) who.push("Railway"); if (ts || r2) who.push("Cloudflare");   if (who.length) t += " " + who.join(" and ") + " may process data outside Ghana.";   return t; })() + '</p>'
+'<h3>Cookies</h3><p>' + (function () {   var t = "We use these cookies: <code>session</code> keeps you logged in (it is set when you sign in as a member), and <code>vid</code> remembers a visitor\u2019s votes for one year.";   t += " Staff who enter the administration area also receive <code>emp_session</code>, a separate cookie that members and visitors never receive.";   if (process.env.SITE_PASSWORD) t += " This test copy also sets <code>wfc_site_gate</code>, which remembers the shared password for the test site.";   return t + " We do not use advertising or analytics cookies."; })() + '</p>'
+'<h3>How long we keep it</h3><p>Account details are kept while your account exists. Login sessions expire automatically, as do verification and reset links. Votes are kept until the item is removed or you take your vote back. Sign-in records older than 90 days are deleted the next time anyone signs in successfully, or with your account.</p>'
+'<h3>Your rights</h3><p>You can ask us to show you the data we hold about you, correct it, or delete your account and the data with it. You can delete your account yourself with the Delete my account button on your account page; that removes your details and your votes. To see or correct your data, email us from the address on your account. Ghana\u2019s Data Protection Act, 2012 (Act 843) also lets you complain to the Data Protection Commission.</p>'
+'<h3>Changes</h3><p>If we change how we use your data, we will update this page and its date.</p>'
+'<p style="margin-top:1.5rem"><a href="/">Back to the home page</a></p></div></section>');
const notice = (t,m) => page(t,'<section><div class="narrow"><h2>'+t+'</h2><p>'+m+'</p><p style="margin-top:1.5rem"><a class="btn" href="/account">Go to my account</a></p></div></section>');
const INP = 'font:inherit;padding:.5rem;border:2px solid var(--ink);max-width:100%;width:100%';
function account(u, mailFailed){
  const banner = u.email_verified ? '' : '<div class="card" style="margin-bottom:1.5rem;border-color:#d9481c"><strong>Please verify your email.</strong><p class="hint" style="margin:.5rem 0 1rem">'+(mailFailed ? 'We could not send an email to '+esc(u.email)+'. Press the button below to try again.' : 'We sent a link to '+esc(u.email)+'. It may take a minute to arrive; check your spam folder too.')+'</p><button class="btn alt" id="rv">Resend the email</button><p class="msg" id="rvm" role="status"></p></div>';
  const js = "document.getElementById('out').onclick=async()=>{await post('/api/logout');location.href='/'};document.getElementById('nt').onchange=async function(){var m=document.getElementById('ntm');var r=await post('/api/account/notify',{on:this.checked});m.className='msg '+(r.ok?'ok':'err');m.textContent=r.ok?'Saved':(r.j.error||'Something went wrong.')};function wire(b,m,u,g,ok){var B=document.getElementById(b),M=document.getElementById(m);B.onclick=async()=>{var body=g();M.className='msg';M.textContent='';B.disabled=true;var r=await post(u,body);B.disabled=false;M.className='msg '+(r.ok?'ok':'err');M.textContent=r.ok?(r.j.message||'Saved'):(r.j.error||'Something went wrong.');if(r.ok&&ok)ok()}}var v=function(i){return document.getElementById(i).value};wire('sv','svm','/api/account/update',function(){return{name:v('fn'),party_size:v('fp'),notes:v('fo')}},function(){setTimeout(function(){location.reload()},700)});wire('pwb','pwm','/api/account/password',function(){return{current:v('pc'),next:v('pn')}},function(){document.getElementById('pc').value='';document.getElementById('pn').value=''});wire('emb','emm','/api/account/email',function(){return{password:v('ep'),email:v('ee')}},function(){document.getElementById('ep').value=''});var del=document.getElementById('del');if(del)del.onclick=async()=>{const pw=document.getElementById('delpw').value;const dm=document.getElementById('delm');if(!pw){dm.className='msg err';dm.textContent='Enter your password to confirm.';return}if(!confirm('Delete your account permanently? This cannot be undone.'))return;del.disabled=true;const{ok,j}=await post('/api/account/delete',{password:pw});if(ok)location.href='/';else{del.disabled=false;dm.className='msg err';dm.textContent=j.error||'Something went wrong.'}};var rv=document.getElementById('rv');if(rv)rv.onclick=async()=>{rv.disabled=true;const{ok,j}=await post('/api/resend-verification');const m=document.getElementById('rvm');m.className='msg '+(ok?'ok':'err');m.textContent=ok?j.message:(j.error||'Something went wrong.');setTimeout(()=>{rv.disabled=false},5000)}";
  return page('My account — Workers Food Club','<section><div class="narrow"><h2>Welcome, '+esc(u.name)+'</h2>'+banner+'<div class="card"><dl class="me"><dt>Email</dt><dd>'+esc(u.email)+(u.email_verified?' (verified)':' (not verified)')+'</dd><dt>Household size</dt><dd>'+esc(u.party_size)+'</dd><dt>Notes</dt><dd>'+(esc(u.notes)||'None')+'</dd><dt>Account created</dt><dd>'+esc(String(u.created_at).slice(0,10))+'</dd></dl></div><p style="margin:1.5rem 0"><a class="btn" href="/prices">View the price list</a></p><p style="margin:1.5rem 0"><button class="btn alt" id="out">Log out</button></p><p style="margin:1.5rem 0"><a href="/account/logins">Recent sign-ins</a></p><p style="margin:1.5rem 0"><label><input type="checkbox" id="nt"'+(u.notify_announcements?' checked':'')+'> Email me when an announcement is posted</label> <span class="msg" id="ntm" role="status"></span></p><details style="margin:1.5rem 0"><summary>Edit my details</summary><div style="margin-top:.7rem"><p><label>Name<br><input id="fn" value="'+esc(u.name)+'" maxlength="100" style="'+INP+'"></label></p><p><label>Household size<br><input id="fp" type="number" min="1" max="20" value="'+esc(u.party_size)+'" style="'+INP+'"></label></p><p><label>Notes<br><textarea id="fo" rows="3" maxlength="1000" style="'+INP+'">'+esc(u.notes||'')+'</textarea></label></p><button class="btn alt" id="sv" type="button">Save details</button><p class="msg" id="svm" role="status"></p></div></details><details style="margin:1.5rem 0"><summary>Change my password</summary><div style="margin-top:.7rem"><p><label>Current password<br><input id="pc" type="password" autocomplete="current-password" style="'+INP+'"></label></p><p><label>New password (8 or more characters)<br><input id="pn" type="password" autocomplete="new-password" style="'+INP+'"></label></p><button class="btn alt" id="pwb" type="button">Change password</button><p class="msg" id="pwm" role="status"></p></div></details><details style="margin:1.5rem 0"><summary>Change my email</summary><div style="margin-top:.7rem">'+(u.pending_email?'<p class="hint">Waiting for you to confirm '+esc(u.pending_email)+'. Use the link we emailed there.</p>':'')+'<p><label>New email<br><input id="ee" type="email" autocomplete="email" style="'+INP+'"></label></p><p><label>Current password<br><input id="ep" type="password" autocomplete="current-password" style="'+INP+'"></label></p><button class="btn alt" id="emb" type="button">Send confirmation link</button><p class="msg" id="emm" role="status"></p></div></details><details style="margin:1.5rem 0"><summary>Delete my account</summary><p class="hint" style="margin:.7rem 0">This permanently removes your details and your votes. It cannot be undone. Enter your password to confirm.</p><input type="password" id="delpw" autocomplete="current-password" aria-label="Password" style="font:inherit;padding:.5rem;border:2px solid var(--ink);max-width:100%"> <button class="btn alt" id="del" type="button">Delete my account</button><p class="msg" id="delm" role="status"></p></details><p class="hint">You are registered. Opening details will appear on this page once they are set.</p></div></section>',js)}

const ITER = 100000, SESSION_MS = 30*24*3600*1000, LOCK_MS = 15*60*1000, MAX_FAILS = 10, VERIFY_MS = 24*3600*1000, RESET_MS = 3600*1000, THROTTLE_MS = 60*1000;
const enc = new TextEncoder();
const b64 = buf => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = s => Uint8Array.from(atob(s), c=>c.charCodeAt(0));
async function hashPw(pw, salt){ const k = await crypto.subtle.importKey('raw', enc.encode(pw), 'PBKDF2', false, ['deriveBits']); return b64(await crypto.subtle.deriveBits({name:'PBKDF2', hash:'SHA-256', salt, iterations:ITER}, k, 256)); }
function same(a,b){ if(a.length!==b.length) return false; let d=0; for(let i=0;i<a.length;i++) d|=a.charCodeAt(i)^b.charCodeAt(i); return d===0; }
async function sha(s){ return b64(await crypto.subtle.digest('SHA-256', enc.encode(s))); }
const rndToken = () => b64(crypto.getRandomValues(new Uint8Array(32))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const J = (o, s=200, h={}) => new Response(JSON.stringify(o), {status:s, headers:Object.assign({'content-type':'application/json','cache-control':'no-store'}, h)});
const HTMLR = (b, s=200) => new Response(b, {status:s, headers:{'content-type':'text/html;charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer'}});
const cookie = (v, age) => 'session='+v+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age='+age;
function getToken(req){ const m = (req.headers.get('cookie')||'').match(/(?:^|;\s*)session=([A-Za-z0-9_-]+)/); return m?m[1]:null; }
async function audit(env, actor, action, target, detail){ try { await env.DB.prepare('INSERT INTO audit_log (actor_id,actor_email,action,target,detail) VALUES (?,?,?,?,?)').bind(actor.id, actor.email, action, String(target||'').slice(0,200), String(detail||'').slice(0,500)).run(); await env.DB.prepare("DELETE FROM audit_log WHERE at < datetime('now','-365 days')").run(); } catch (e) { console.log('audit write failed'); } }
function auditPage(rows){
  const tr = rows.map(r => '<tr><td data-l="Time (UTC)">'+esc(r.at)+'</td><td data-l="Admin">'+esc(r.actor_email)+'</td><td data-l="Action">'+esc(r.action)+'</td><td data-l="Target">'+esc(r.target)+'</td><td data-l="Detail">'+esc(r.detail)+'</td></tr>').join('');
  const body = '<section><h2>Audit log</h2>'+TBL+ADMCSS+'<p class="hint">The latest 200 administrator actions, newest first. Entries cannot be edited or deleted from the site; entries older than a year are removed automatically.</p>'+(rows.length ? '<div class="wrap adm"><table><thead><tr><th>Time (UTC)</th><th>Admin</th><th>Action</th><th>Target</th><th>Detail</th></tr></thead><tbody>'+tr+'</tbody></table></div>' : '<p>No actions recorded yet.</p>')+'<p style="margin-top:1.5rem"><a href="/admin/items">Manage items</a> &middot; <a href="/admin/members">Manage members</a> &middot; <a href="/prices">Price list</a></p></section>';
  return page('Audit log \u2014 Workers Food Club', body, '');
}
function sessionsPage(rows, cur){
  const fmt = ms => new Date(ms).toISOString().slice(0,16).replace('T',' ');
  const groups = {}; rows.forEach(r => { (groups[r.uid] = groups[r.uid] || {name:r.name, email:r.email, s:[]}).s.push(r); });
  const body0 = Object.keys(groups).map(uid => { const g = groups[uid];
    return '<tr><td data-l="Member"><strong>'+esc(g.name)+'</strong><br><small>'+esc(g.email)+' &middot; '+g.s.length+' session'+(g.s.length===1?'':'s')+'</small></td><td></td><td></td><td><button class="btn alt rv" data-all="1" data-u="'+esc(uid)+'" type="button">Revoke all'+(g.s.some(x=>x.token_hash===cur)?' except this one':'')+'</button></td></tr>'
      + g.s.map(r => '<tr><td></td><td data-l="Started (UTC)">'+fmt(r.expires_at - SESSION_MS)+'</td><td data-l="Expires (UTC)">'+fmt(r.expires_at)+'</td><td>'+(r.token_hash===cur ? '<small>This is your current session</small>' : '<button class="btn alt rv" data-id="'+esc(r.rid)+'" type="button">Revoke</button>')+'</td></tr>').join(''); }).join('');
  const body = '<section><h2>Member sessions</h2>'+TBL+ADMCSS+'<p class="hint">Active logins, grouped by member. Revoking a session signs that device out at its next request. Members can log in again unless you also change their password or remove them.</p><p class="msg" id="sm" role="status"></p>'+(rows.length ? '<div class="wrap adm"><table><thead><tr><th>Member</th><th>Started (UTC)</th><th>Expires (UTC)</th><th></th></tr></thead><tbody>'+body0+'</tbody></table></div>' : '<p>No active sessions.</p>')+'<p style="margin-top:1.5rem"><a href="/admin/members">Manage members</a> &middot; <a href="/admin/audit">Audit log</a> &middot; <a href="/prices">Price list</a></p></section>';
  const js = "document.querySelectorAll('button.rv').forEach(b=>b.onclick=async()=>{const m=document.getElementById('sm');if(!confirm(b.dataset.all?'Sign this member out of all devices?':'Revoke this session?'))return;b.disabled=true;const body=b.dataset.all?{user_id:b.dataset.u}:{id:b.dataset.id};const{ok,j}=await post('/api/sessions/revoke',body);if(ok)location.reload();else{b.disabled=false;m.className='msg err';m.textContent=j.error||'Something went wrong.'}});";
  return page('Member sessions \u2014 Workers Food Club', body, js);
}
function deviceOf(ua){ ua = String(ua||''); const b = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Other browser';
  const o = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'unknown system'; return b+' on '+o; }
async function logLogin(env, request, userId, result){ try {
  const net = (await sha('ip:'+(request.headers.get('cf-connecting-ip')||'unknown'))).slice(0,6);
  await env.DB.prepare('INSERT INTO login_events (user_id,result,device,country,net) VALUES (?,?,?,?,?)').bind(userId, result, deviceOf(request.headers.get('user-agent')), String((request.cf && request.cf.country) || request.headers.get('cf-ipcountry') || ''), net).run();
  if (result === 'success') await env.DB.prepare("DELETE FROM login_events WHERE at < datetime('now','-90 days')").run();
} catch (e) { console.log('login history write failed'); } }
function loginsPage(rows, heading, who, backHref, backText){
  const label = {success:'Signed in', failed:'Wrong password', locked:'Blocked: too many attempts', disabled:'Blocked: account disabled'};
  const tr = rows.map(r => '<tr><td data-l="Time (UTC)">'+esc(r.at)+'</td><td data-l="Result">'+esc(label[r.result]||r.result)+'</td><td data-l="Device">'+esc(r.device)+'</td><td data-l="Country">'+esc(r.country||'unknown')+'</td><td data-l="Network code">'+esc(r.net)+'</td></tr>').join('');
  const body = '<section><h2>'+esc(heading)+'</h2>'+TBL+ADMCSS+(who?'<p>'+who+'</p>':'')+'<p class="hint">The latest 50 sign-in attempts, kept for 90 days. The network code is a short fingerprint of the connection, so you can tell whether two entries came from the same network. It is not an address.</p>'+(rows.length ? '<div class="wrap adm"><table><thead><tr><th>Time (UTC)</th><th>Result</th><th>Device</th><th>Country</th><th>Network code</th></tr></thead><tbody>'+tr+'</tbody></table></div>' : '<p>No sign-in attempts recorded yet.</p>')+'<p style="margin-top:1.5rem"><a href="'+backHref+'">'+esc(backText)+'</a></p></section>';
  return page(esc(heading)+' \u2014 Workers Food Club', body, '');
}
function annBody(t){ return esc(t).split(/\n{2,}/).map(x => '<p>'+x.replace(/\n/g,'<br>')+'</p>').join(''); }
function announcementsPage(rows, isAdmin){
  const items = rows.map(r => '<article class="card" style="margin-bottom:1.2rem"><h3>'+esc(r.title)+'</h3><p class="hint">'+esc(String(r.created_at).slice(0,10))+(r.pinned?' &middot; Pinned':'')+'</p>'+annBody(r.body)+'</article>').join('');
  const body = '<section><div class="narrow"><h2>Announcements</h2>'+(rows.length ? items : '<p>No announcements yet.</p>')+(isAdmin ? '<p style="margin-top:1.5rem"><a class="btn alt" href="/admin/announcements">Manage announcements</a></p>' : '')+'</div></section>';
  return page('Announcements \u2014 Workers Food Club', body, '');
}
function annAdminPage(rows){
  const card = r => { const id = r ? r.id : ''; return '<div class="card ann" data-id="'+id+'" style="margin-bottom:1.2rem"><h3>'+(r ? 'Edit announcement' : 'New announcement')+'</h3><p><label>Title<br><input class="a-t" maxlength="120" value="'+(r?esc(r.title):'')+'" style="'+INP+'"></label></p><p><label>Message (a blank line starts a new paragraph)<br><textarea class="a-b" rows="5" maxlength="5000" style="'+INP+'">'+(r?esc(r.body):'')+'</textarea></label></p><p><label><input type="checkbox" class="a-p"'+(!r||r.published?' checked':'')+'> Published (visible to members)</label> &nbsp; <label><input type="checkbox" class="a-n"'+(r&&r.pinned?' checked':'')+'> Pin to top</label></p>'+(r && r.emailed_at ? '<p class="hint">Emailed to members on '+esc(String(r.emailed_at).slice(0,10))+'.</p>' : '<p><label><input type="checkbox" class="a-m"'+(r?'':' checked')+'> Email members when published</label></p>')+'<button class="btn alt a-s" type="button">'+(r?'Save changes':'Post announcement')+'</button>'+(r?' <button class="btn alt a-d" type="button">Delete</button>':'')+'<p class="msg" role="status"></p>'+(r?'<p class="hint">Posted '+esc(String(r.created_at).slice(0,10))+(r.author_email?' by '+esc(r.author_email):'')+'</p>':'')+'</div>'; };
  const body = '<section><div class="narrow"><h2>Manage announcements</h2><p class="hint">Members see published announcements at /announcements. Unpublish to hide one without deleting it. Plain text only.</p>'+card(null)+rows.map(card).join('')+'<p style="margin-top:1.5rem"><a href="/announcements">View as a member</a> &middot; <a href="/admin/members">Manage members</a> &middot; <a href="/prices">Price list</a></p></div></section>';
  const js = "document.querySelectorAll('.ann').forEach(c=>{const q=s=>c.querySelector(s),m=q('.msg');q('.a-s').onclick=async()=>{m.className='msg';m.textContent='';const{ok,j}=await post('/api/announcements/save',{id:c.dataset.id,title:q('.a-t').value,body:q('.a-b').value,published:q('.a-p').checked,pinned:q('.a-n').checked,notify:q('.a-m')?q('.a-m').checked:false});if(ok){m.className='msg ok';m.textContent=j.message;setTimeout(()=>location.reload(),1500)}else{m.className='msg err';m.textContent=j.error||'Something went wrong.'}};const d=q('.a-d');if(d)d.onclick=async()=>{if(!confirm('Delete this announcement?'))return;const{ok,j}=await post('/api/announcements/delete',{id:c.dataset.id});if(ok)location.reload();else{m.className='msg err';m.textContent=j.error||'Something went wrong.'}}});";
  return page('Manage announcements \u2014 Workers Food Club', body, js);
}
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'], DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
function evWhen(s){ const d = new Date(String(s).replace(' ','T')+':00Z'); return DAYS[d.getUTCDay()]+' '+d.getUTCDate()+' '+MONTHS[d.getUTCMonth()]+' '+d.getUTCFullYear()+', '+String(s).slice(11,16); }
const icsEsc = t => String(t).replace(/\\/g,'\\\\').replace(/;/g,'\\;').replace(/,/g,'\\,').replace(/\r?\n/g,'\\n');
function icsFold(line){ const enc = new TextEncoder(); let out = '', cur = '', n = 0; for (const ch of line) { const b = enc.encode(ch).length; if (n + b > 74) { out += cur + '\r\n '; cur = ''; n = 0; } cur += ch; n += b; } return out + cur; }
function icsCalendar(rows){
  const stamp = new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d+/,'');
  const L = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Workers Food Club//Events//EN','CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:Workers Food Club events'];
  rows.forEach(r => { const s = String(r.starts_at); const dt = s.slice(0,4)+s.slice(5,7)+s.slice(8,10)+'T'+s.slice(11,13)+s.slice(14,16)+'00';
    L.push('BEGIN:VEVENT','UID:event-'+r.id+'@workersfoodclub.com','DTSTAMP:'+stamp,'DTSTART:'+dt,'DURATION:PT1H','SUMMARY:'+icsEsc(r.title));
    if (r.location) L.push('LOCATION:'+icsEsc(r.location));
    L.push('DESCRIPTION:'+icsEsc((r.description ? r.description+'\n\n' : '')+'Members only: '+ORIGIN+'/events'),'END:VEVENT'); });
  L.push('END:VCALENDAR');
  return L.map(icsFold).join('\r\n')+'\r\n';
}
const ICS = (body, name) => new Response(body, {headers:{'content-type':'text/calendar; charset=utf-8','content-disposition':'attachment; filename="'+name+'"','cache-control':'no-store'}});
function eventsPage(up, past, isAdmin){
  const card = r => '<article class="card" style="margin-bottom:1.2rem"><h3>'+esc(r.title)+'</h3><p class="hint">'+esc(evWhen(r.starts_at))+(r.location?' &middot; '+esc(r.location):'')+'</p>'+(r.description?annBody(r.description):'')+'<p><a href="/events/'+r.id+'.ics">Add to calendar</a></p></article>';
  let cur = '', upHtml = '';
  up.forEach(r => { const m = MONTHS[parseInt(String(r.starts_at).slice(5,7),10)-1]+' '+String(r.starts_at).slice(0,4); if (m !== cur) { cur = m; upHtml += '<h3 style="margin:1.6rem 0 .6rem">'+esc(m)+'</h3>'; } upHtml += card(r); });
  const body = '<section><div class="narrow"><h2>Events</h2><p class="hint">Times are shown as the organisers entered them, in the local time of the event.</p>'+(up.length ? upHtml : '<p>No upcoming events yet.</p>')+(up.length ? '<p style="margin-top:1.2rem"><a href="/events.ics">Download all upcoming events (.ics)</a></p>' : '')+(past.length ? '<details style="margin:1.5rem 0"><summary>Past events</summary><div style="margin-top:.8rem">'+past.map(card).join('')+'</div></details>' : '')+(isAdmin ? '<p style="margin-top:1.5rem"><a class="btn alt" href="/admin/events">Manage events</a></p>' : '')+'</div></section>';
  return page('Events \u2014 Workers Food Club', body, '');
}
function eventsAdminPage(rows){
  const card = r => { const id = r ? r.id : ''; return '<div class="card evt" data-id="'+id+'" style="margin-bottom:1.2rem"><h3>'+(r ? 'Edit event' : 'New event')+'</h3><p><label>Title<br><input class="e-t" maxlength="120" value="'+(r?esc(r.title):'')+'" style="'+INP+'"></label></p><p><label>Date and time (local time of the event)<br><input class="e-s" type="datetime-local" value="'+(r?esc(String(r.starts_at).replace(' ','T')):'')+'" style="'+INP+'"></label></p><p><label>Where<br><input class="e-l" maxlength="200" value="'+(r?esc(r.location):'')+'" style="'+INP+'"></label></p><p><label>Details (a blank line starts a new paragraph)<br><textarea class="e-d" rows="4" maxlength="3000" style="'+INP+'">'+(r?esc(r.description):'')+'</textarea></label></p><p><label><input type="checkbox" class="e-p"'+(!r||r.published?' checked':'')+'> Published (visible to members)</label></p><button class="btn alt e-s2" type="button">'+(r?'Save changes':'Add event')+'</button>'+(r?' <button class="btn alt e-x" type="button">Delete</button>':'')+'<p class="msg" role="status"></p></div>'; };
  const body = '<section><div class="narrow"><h2>Manage events</h2><p class="hint">Members see published events at /events. Past events move to a collapsed list. Unpublish to hide one without deleting it. Plain text only.</p>'+card(null)+rows.map(card).join('')+'<p style="margin-top:1.5rem"><a href="/events">View as a member</a> &middot; <a href="/admin/announcements">Announcements</a> &middot; <a href="/admin/members">Manage members</a></p></div></section>';
  const js = "document.querySelectorAll('.evt').forEach(c=>{const q=s=>c.querySelector(s),m=q('.msg');q('.e-s2').onclick=async()=>{m.className='msg';m.textContent='';const{ok,j}=await post('/api/events/save',{id:c.dataset.id,title:q('.e-t').value,starts_at:q('.e-s').value,location:q('.e-l').value,description:q('.e-d').value,published:q('.e-p').checked});if(ok)location.reload();else{m.className='msg err';m.textContent=j.error||'Something went wrong.'}};const d=q('.e-x');if(d)d.onclick=async()=>{if(!confirm('Delete this event?'))return;const{ok,j}=await post('/api/events/delete',{id:c.dataset.id});if(ok)location.reload();else{m.className='msg err';m.textContent=j.error||'Something went wrong.'}}});";
  return page('Manage events \u2014 Workers Food Club', body, js);
}
function memberNav(h){return h.replace('<a id="authlink" href="/signin">Member sign in</a>','<a href="/announcements">Announcements</a><a href="/events">Events</a><a id="authlink" href="/account">My account</a>')}
function noJoin(h){return h.replace('<a href="/#join">Join</a>','')}
function memberHome(h){h=noJoin(h).replace('<a class="btn" href="#join">Create a website account</a>','<a class="btn" href="/account">My account</a>');const a=h.indexOf('<div class="join">'),b=h.indexOf('<section id="faq">');return a>0&&b>a?h.slice(0,a)+h.slice(b):h}
async function currentUser(req, env){ const t = getToken(req); if(!t) return null; return await env.DB.prepare('SELECT u.id,u.name,u.email,u.party_size,u.notes,u.created_at,u.email_verified,0 AS is_admin,u.pending_email,u.notify_announcements FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.disabled=0').bind(await sha(t), Date.now()).first(); }
async function startSession(env, userId){ const token = rndToken(); await env.DB.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)').bind(await sha(token), userId, Date.now()+SESSION_MS).run(); env.DB.prepare('DELETE FROM sessions WHERE expires_at<?').bind(Date.now()).run().catch(()=>{}); return cookie(token, SESSION_MS/1000); }
// Club administration is EMPLOYEE authority. The host (worker-app/employee-access.mjs) authenticates the employee session actually presented on this
// request and passes the scopes it verified; this returns an actor for one exact scope, or null. A member session never reaches this.
async function adminFor(request, env, scope){ const h = request.headers.get('x-club-employee'); if (!h || !globalThis.__clubEmployee) return null; return (await globalThis.__clubEmployee(h, scope)) || null; }
const DUMMY_SALT = new Uint8Array(16);
const validPw = pw => pw.length >= 8 && pw.length <= 200;

async function issueToken(env, userId, purpose, ttl){
  const now = Date.now();
  const last = await env.DB.prepare('SELECT created_at FROM tokens WHERE user_id=? AND purpose=? ORDER BY created_at DESC LIMIT 1').bind(userId, purpose).first();
  if (last && now - last.created_at < THROTTLE_MS) return null;
  await env.DB.prepare('DELETE FROM tokens WHERE user_id=? AND purpose=?').bind(userId, purpose).run();
  env.DB.prepare('DELETE FROM tokens WHERE expires_at<?').bind(now).run().catch(()=>{});
  const raw = rndToken();
  await env.DB.prepare('INSERT INTO tokens (token_hash,user_id,purpose,expires_at,created_at) VALUES (?,?,?,?,?)').bind(await sha(raw), userId, purpose, now+ttl, now).run();
  return raw;
}
async function findToken(env, raw, purpose){ if(!raw || !/^[A-Za-z0-9_-]{20,100}$/.test(raw)) return null; return await env.DB.prepare('SELECT token_hash,user_id FROM tokens WHERE token_hash=? AND purpose=? AND expires_at>?').bind(await sha(raw), purpose, Date.now()).first(); }
async function sendMail(env, to, subject, text, html){
  try { await env.EMAIL.send({from: FROM, to, subject, text, html}); return true; }
  catch (e) { console.log('email send failed: ' + String(e && e.message || e)); return false; }
}
async function mailAnnouncement(env, rcpts, title, text){
  const subj = 'New announcement: '+String(title).replace(/[\r\n]+/g,' ');
  for (const r of rcpts) {
    let key = r.unsub_key;
    if (!key) { try { await env.DB.prepare('UPDATE users SET unsub_key=? WHERE id=? AND unsub_key IS NULL').bind(rndToken(), r.id).run(); const k = await env.DB.prepare('SELECT unsub_key FROM users WHERE id=?').bind(r.id).first(); key = k && k.unsub_key; } catch (e) { console.log('unsub key failed'); } }
    const un = key ? ORIGIN+'/unsubscribe?u='+r.id+'&k='+key : ORIGIN+'/account';
    const t = 'Hi '+r.name+',\n\nA new announcement was posted for Workers Food Club members:\n\n'+title+'\n\n'+text+'\n\nAll announcements: '+ORIGIN+'/announcements\n\nYou get this email because you are a member. To stop announcement emails, open this link and press the button: '+un+'\n\nWorkers Food Club';
    const h = mailHtml(esc(title), esc(text).replace(/\n/g,'<br>'), 'See all announcements', ORIGIN+'/announcements', 'You get this email because you are a member. <a href="'+un+'">Stop announcement emails</a>.');
    const msg = {from: FROM, to: r.email, subject: subj, text: t, html: h};
    try { await env.EMAIL.send(key ? Object.assign({headers: {'List-Unsubscribe': '<'+un+'>', 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click'}}, msg) : msg); }
    catch (e) { await sendMail(env, r.email, subj, t, h); }
  }
}
function mailHtml(heading, intro, label, link, outro){ return '<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;padding:24px;color:#1f1a17"><h2 style="margin:0 0 16px">'+heading+'</h2><p>'+intro+'</p><p style="margin:24px 0"><a href="'+link+'" style="background:#d9481c;color:#fff;padding:12px 24px;border-radius:4px;text-decoration:none;font-weight:700">'+label+'</a></p><p style="color:#6b625a;font-size:14px">Or paste this link into your browser:<br>'+link+'</p><p style="color:#6b625a;font-size:14px">'+outro+'</p></div>'; }
async function sendVerify(env, user){
  const t = await issueToken(env, user.id, 'verify', VERIFY_MS); if(!t) return 'throttled';
  const link = ORIGIN+'/verify?token='+t;
  const ok = await sendMail(env, user.email, 'Confirm your email for Workers Food Club', 'Hi '+user.name+',\n\nConfirm your email address to finish setting up your Workers Food Club account:\n\n'+link+'\n\nThis link expires in 24 hours. If you did not sign up, you can ignore this email.\n\nWorkers Food Club', mailHtml('Confirm your email','Hi '+esc(user.name)+', confirm your email address to finish setting up your Workers Food Club account.','Confirm my email',link,'This link expires in 24 hours. If you did not sign up, you can ignore this email.'));
  return ok ? 'sent' : 'failed';
}
async function sendReset(env, user){
  const t = await issueToken(env, user.id, 'reset', RESET_MS); if(!t) return;
  const link = ORIGIN+'/reset?token='+t;
  await sendMail(env, user.email, 'Reset your Workers Food Club password', 'Hi '+user.name+',\n\nUse this link to choose a new password:\n\n'+link+'\n\nThis link expires in 1 hour. If you did not ask for this, you can ignore this email; your password has not changed.\n\nWorkers Food Club', mailHtml('Reset your password','Hi '+esc(user.name)+', use the button below to choose a new password.','Choose a new password',link,'This link expires in 1 hour. If you did not ask for this, ignore this email; your password has not changed.'));
}

async function verifyTurnstile(env, token, ip){
  if (!env.TURNSTILE_SECRET) { console.log('turnstile secret missing'); return false; }
  if (!token || token.length > 2048) return false;
  try {
    const fd = new FormData(); fd.append('secret', env.TURNSTILE_SECRET); fd.append('response', token); if (ip) fd.append('remoteip', ip);
    const r = await fetch(TS_VERIFY_URL, {method:'POST', body:fd});
    const j = await r.json();
    if (j.success !== true) console.log('turnstile rejected: ' + (j['error-codes']||[]).join(','));
    return j.success === true;
  } catch (e) { console.log('turnstile error ' + e); return false; }
}

const money = n => n==null ? '' : 'GH\u20b5\u00a0'+(n/100).toFixed(2);
const num = n => (n/100).toFixed(2);
const toPes = v => { const s = String(v==null?'':v).trim().replace(/,/g,''); if(s==='') return null; if(!/^\d{1,7}(\.\d{1,2})?$/.test(s)) return NaN; return Math.round(parseFloat(s)*100); };
const TBL = '<style>table{width:100%;border-collapse:collapse;background:#fff;border:2px solid var(--ink)}th,td{text-align:left;padding:.7rem .9rem;border-bottom:1px solid #ddd;font-family:system-ui,sans-serif;font-size:.95rem}th{background:var(--paper)}.wrap{overflow-x:auto}.wrap td input{min-width:6rem}td small{color:var(--muted)}.vote{margin-top:.3rem;font:inherit;font-size:.8rem;padding:.15rem .55rem;border:1.5px solid var(--ink);background:#fff;border-radius:999px;cursor:pointer}.vote.on{background:var(--ink);color:#fff}.th{width:44px;height:44px;object-fit:cover;border-radius:4px;vertical-align:middle}.it{display:flex;gap:.6rem;align-items:center}.it img{width:44px;height:44px;object-fit:cover;border-radius:4px;flex:none}@media(max-width:600px){th,td{padding:.5rem .45rem;font-size:.85rem}}</style>';
function pricesPage(items, isAdmin, byVotes, isMember){
  const rows = items.map(i=>{ const s = (i.benchmark_pesewas>0 && i.member_pesewas!=null) ? Math.round((i.benchmark_pesewas-i.member_pesewas)/i.benchmark_pesewas*100)+'%' : ''; return '<tr><td><div class="it">'+(i.image_v>0?'<img src="/img/'+i.id+'?v='+i.image_v+'" alt="'+esc(i.name)+'">':'')+'<div>'+esc(i.name)+'<br><small>'+esc(i.unit)+'</small><br><button class="vote'+(i.mine?' on':'')+'" type="button" data-id="'+i.id+'" aria-pressed="'+(i.mine?'true':'false')+'" title="Vote this item up">\u25b2 <span>'+(i.votes||0)+'</span></button></div></div></td><td>'+(i.benchmark_pesewas==null?'':num(i.benchmark_pesewas))+'</td>'+(isMember ? '<td>'+(i.member_pesewas==null?'Not set':num(i.member_pesewas))+'</td><td>'+s+'</td>' : '')+'</tr>'; }).join('');
  const body = '<section><h2>Price list</h2>'+TBL+(items.length ? '<div class="wrap"><table><thead><tr><th>Item</th><th>Retail benchmark (GH\u20b5)</th>'+(isMember ? '<th>Member price (GH\u20b5)</th><th>Below benchmark</th>' : '')+'</tr></thead><tbody>'+rows+'</tbody></table></div><p class="hint" style="margin-top:1rem">Prices are in Ghana cedis (GH\u20b5). '+(isMember ? 'The retail benchmark is the price the member price is compared against. These are illustrative sample figures, not current offers, and no saving is guaranteed.' : 'The retail benchmark is an illustrative shop price, not a quote. These are sample items, not current offers, and no saving is guaranteed. <a href="/signin">Member sign in</a> or <a href="/join">apply to join</a>.')+' Press \u25b2 to vote an item up; press again to take your vote back. <a href="'+(byVotes?'/prices':'/prices?sort=votes')+'">'+(byVotes?'Default order':'Sort by votes')+'</a></p><p class="msg" id="vm" role="status"></p>' : '<p>The price list has not been published yet.</p>')+(isAdmin ? '<p style="margin-top:1.5rem"><a class="btn alt" href="/admin/items">Manage items</a> <a class="btn alt" href="/admin/members">Manage members</a> <a class="btn alt" href="/admin/events">Events</a> <a class="btn alt" href="/admin/announcements">Announcements</a> <a class="btn alt" href="/admin/sessions">Sessions</a> <a class="btn alt" href="/admin/audit">Audit log</a></p>' : '')+'</section>';
  const js = "document.querySelectorAll('button.vote').forEach(b=>b.onclick=async()=>{const m=document.getElementById('vm');b.disabled=true;const{ok,j}=await post('/api/items/vote',{id:b.dataset.id});b.disabled=false;if(ok){b.classList.toggle('on',j.voted);b.setAttribute('aria-pressed',j.voted?'true':'false');b.querySelector('span').textContent=j.count;m.className='msg';m.textContent=''}else{m.className='msg err';m.textContent=j.error||'Something went wrong.'}});";
  return page('Price list \u2014 Workers Food Club', body, js);
}
function membersPage(users, me){
  const rows = users.map(u => '<tr data-id="'+u.id+'"><td data-l="Name">'+esc(u.name)+(u.id===me?' <small>(you)</small>':'')+'<br><small><a href="/admin/members/'+u.id+'/logins">Login history</a></small></td><td data-l="Email">'+esc(u.email)+(u.email_verified?'':' <small>(not verified)</small>')+'</td><td data-l="Joined">'+esc(String(u.created_at).slice(0,10))+'</td><td data-l="Role">'+(u.is_admin?'Admin':'Member')+(u.disabled?' <small>(disabled)</small>':'')+'</td><td>'+(u.id===me ? '' : (u.is_admin ? '<button class="btn alt role" data-to="0" type="button">Remove admin</button>' : (u.email_verified ? '<button class="btn alt role" data-to="1" type="button">Make admin</button>' : '<small>Email must be verified first</small>')))+(u.id===me||u.is_admin ? '' : ' <button class="btn alt dis" data-to="'+(u.disabled?0:1)+'" type="button">'+(u.disabled?'Enable account':'Disable account')+'</button>')+'</td></tr>').join('');
  const body = '<section><h2>Members</h2>'+TBL+ADMCSS+'<p class="hint">Admins can edit the price list and manage roles. A disabled account is signed out everywhere and cannot log in until you enable it again. Only members with a verified email can be made admin. You cannot change your own role; ask another admin.</p><p class="msg" id="am" role="status"></p><div class="wrap adm"><table><thead><tr><th>Name</th><th>Email</th><th>Joined</th><th>Role</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div><p style="margin-top:1.5rem"><a href="/admin/items">Manage items</a> &middot; <a href="/admin/sessions">Sessions</a> &middot; <a href="/admin/audit">Audit log</a> &middot; <a href="/prices">Price list</a></p></section>';
  const js = "document.querySelectorAll('button.dis').forEach(b=>b.onclick=async()=>{const tr=b.closest('tr'),m=document.getElementById('am'),to=b.dataset.to==='1';if(!confirm((to?'Disable the account of ':'Enable the account of ')+tr.children[0].textContent.replace(' (you)','')+'?'+(to?' They will be signed out everywhere and cannot log in.':'')))return;b.disabled=true;const{ok,j}=await post('/api/members/disable',{id:tr.dataset.id,disabled:to});if(ok)location.reload();else{b.disabled=false;m.className='msg err';m.textContent=j.error||'Something went wrong.'}});document.querySelectorAll('button.role').forEach(b=>b.onclick=async()=>{const tr=b.closest('tr'),m=document.getElementById('am'),to=b.dataset.to==='1';if(!confirm((to?'Make ':'Remove admin from ')+tr.children[0].textContent.replace(' (you)','')+(to?' an admin?':'?')))return;b.disabled=true;const{ok,j}=await post('/api/members/role',{id:tr.dataset.id,admin:to});if(ok)location.reload();else{b.disabled=false;m.className='msg err';m.textContent=j.error||'Something went wrong.'}});";
  return page('Members \u2014 Workers Food Club', body, js);
}
function parseCsv(t){ t = t.replace(/^\ufeff/, ''); const rows = []; let r = [], c = '', q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"') { if (t[i+1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { r.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i+1] === '\n') i++; r.push(c); c = ''; rows.push(r); r = []; }
    else c += ch; }
  if (c !== '' || r.length) { r.push(c); rows.push(r); }
  return rows.filter(x => x.some(y => y.trim() !== '')); }
const ADMCSS = '<style>.adm table{background:transparent}@media(max-width:600px){.adm table{border:0}.adm thead{display:none}.adm table,.adm tbody,.adm tr,.adm td{display:block;width:100%}.adm tr{border:2px solid var(--ink);margin-bottom:1rem;padding:.5rem;background:#fff}.adm td{border:0;padding:.35rem .25rem}.adm td[data-l]::before{content:attr(data-l);display:block;font-weight:700;font-size:.8rem;margin-bottom:.2rem}.adm td input.f-s{width:100%!important}.adm td .btn{margin:.25rem .25rem 0 0}.adm td label{display:flex;align-items:center;gap:.5rem}}</style>';
function adminPage(items){
  const row = i => '<tr data-id="'+(i?i.id:'')+'"><td data-l="Item"><input class="f-name" maxlength="100" value="'+esc(i?i.name:'')+'" placeholder="Item name"></td><td data-l="Unit"><input class="f-unit" maxlength="30" value="'+esc(i?i.unit:'')+'" placeholder="e.g. 1 kg"></td><td data-l="Retail benchmark (GH\u20b5)"><input class="f-b" inputmode="decimal" value="'+(i&&i.benchmark_pesewas!=null?(i.benchmark_pesewas/100).toFixed(2):'')+'" placeholder="0.00"></td><td data-l="Member price (GH\u20b5)"><input class="f-m" inputmode="decimal" value="'+(i&&i.member_pesewas!=null?(i.member_pesewas/100).toFixed(2):'')+'" placeholder="0.00"></td><td data-l="Sort"><input class="f-s" inputmode="numeric" value="'+(i?i.sort:0)+'" style="width:5rem"></td><td data-l="Photo">'+(i?(i.image_v>0?'<img class="th" src="/img/'+i.id+'?v='+i.image_v+'" alt=""> ':'')+'<input class="f-img" type="file" accept="image/*">'+(i.image_v>0?' <button class="btn alt rmimg" type="button">Remove photo</button>':''):'Save the item first, then add a photo.')+'</td><td><label><input class="f-a" type="checkbox"'+(!i||i.available?' checked':'')+' style="width:auto"> Listed</label></td><td><button class="btn alt save">'+(i?'Save':'Add item')+'</button>'+(i?' <button class="btn alt del">Delete</button>':'')+'</td></tr>';
  const body = '<section><h2>Manage items</h2>'+TBL+ADMCSS+'<p class="hint">Prices in GH\u20b5, for example 12.50. Leave the member price empty until it is set. Unticking Listed hides an item from members. Lower sort numbers show first. <a href="/admin/items.csv">Download as CSV</a> (includes member prices and votes).</p><p class="hint"><label>Import a CSV: <input type="file" id="csvf" accept=".csv,text/csv"></label><br>Use the downloaded file as the template. Rows with an id update that item; rows with an empty id are added. Items missing from the file are left alone, and you confirm before anything changes.</p><p class="msg" id="am" role="status"></p><div class="wrap adm"><table><thead><tr><th>Item</th><th>Unit</th><th>Retail benchmark</th><th>Member price</th><th>Sort</th><th>Photo</th><th></th><th></th></tr></thead><tbody>'+items.map(row).join('')+row(null)+'</tbody></table></div><p style="margin-top:1.5rem"><a href="/prices">Back to the price list</a> &middot; <a href="/admin/members">Manage members</a></p></section>';
  const js = "(function(){var f=document.getElementById('csvf'),m=document.getElementById('am');if(!f)return;f.onchange=async()=>{var file=f.files[0];if(!file)return;m.className='msg';m.textContent='Checking...';var csv=await file.text();var a=await post('/api/items/import',{csv:csv,dry:true});if(!a.ok){m.className='msg err';m.textContent=a.j.error||'Import failed.';f.value='';return}if(!confirm('Import '+file.name+'? This updates '+a.j.updated+' item(s) and adds '+a.j.created+' new item(s). Items not in the file are left alone.')){m.textContent='';f.value='';return}var b=await post('/api/items/import',{csv:csv});if(b.ok){location.reload()}else{m.className='msg err';m.textContent=b.j.error||'Import failed.';f.value=''}}})();async function shrink(f){const bmp=await createImageBitmap(f);const s=Math.min(1,900/Math.max(bmp.width,bmp.height));const c=document.createElement('canvas');c.width=Math.round(bmp.width*s);c.height=Math.round(bmp.height*s);c.getContext('2d').drawImage(bmp,0,0,c.width,c.height);return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(new Error('x')),'image/jpeg',0.8))}document.querySelectorAll('tr[data-id]').forEach(tr=>{const q=c=>tr.querySelector(c),m=document.getElementById('am');q('.save').onclick=async()=>{const b={id:tr.dataset.id||undefined,name:q('.f-name').value,unit:q('.f-unit').value,benchmark:q('.f-b').value,member:q('.f-m').value,sort:q('.f-s').value,available:q('.f-a').checked};const{ok,j}=await post('/api/items/save',b);m.className='msg '+(ok?'ok':'err');m.textContent=ok?'Saved':(j.error||'Something went wrong.');if(ok)setTimeout(()=>location.reload(),400)};const fi=q('.f-img');if(fi)fi.onchange=async()=>{const f=fi.files[0];if(!f)return;m.className='msg';m.textContent='Uploading...';try{const blob=await shrink(f);const r=await fetch('/api/items/image?id='+tr.dataset.id,{method:'POST',headers:{'content-type':blob.type},body:blob});let j={};try{j=await r.json()}catch(e){}m.className='msg '+(r.ok?'ok':'err');m.textContent=r.ok?'Photo saved':(j.error||'Upload failed.');if(r.ok)setTimeout(()=>location.reload(),400)}catch(e){m.className='msg err';m.textContent='Could not read that image.'}};const rm=q('.rmimg');if(rm)rm.onclick=async()=>{const{ok,j}=await post('/api/items/image?id='+tr.dataset.id+'&remove=1');if(ok)location.reload();else{m.className='msg err';m.textContent=j.error||'Something went wrong.'}};const d=q('.del');if(d)d.onclick=async()=>{if(!confirm('Delete this item?'))return;const{ok,j}=await post('/api/items/delete',{id:tr.dataset.id});if(ok)location.reload();else{m.className='msg err';m.textContent=j.error||'Something went wrong.'}}});";
  return page('Manage items \u2014 Workers Food Club', body, js);
}

async function unsubRow(env, url){
  const id = parseInt(url.searchParams.get('u'),10)||0, k = String(url.searchParams.get('k')||'').slice(0,100);
  if (!id || !k) return null;
  const row = await env.DB.prepare('SELECT id,unsub_key,notify_announcements FROM users WHERE id=?').bind(id).first();
  return row && row.unsub_key && same(row.unsub_key, k) ? row : null;
}
const unsubPage = (h, m, extra) => page('Announcement emails — Workers Food Club','<section><div class="narrow"><h2>'+h+'</h2><p>'+m+'</p>'+(extra||'')+'</div></section>');
const SEC = {
  'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'",
  'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
};
const NO_HEAD = ['/verify', '/confirm-email'];
export default { async fetch(request, env, ctx) {
  const head = request.method === 'HEAD', p0 = new URL(request.url).pathname;
  let res;
  if (head && NO_HEAD.includes(p0)) res = new Response(null, {status: 200, headers: {'cache-control': 'no-store'}});
  else { res = await handle(head ? new Request(request.url, {method: 'GET', headers: request.headers}) : request, env, ctx); res = new Response(head ? null : res.body, res); }
  for (const k in SEC) res.headers.set(k, SEC[k]);
  return res;
} };
async function handle(request, env, ctx) {
  const url = new URL(request.url), p = url.pathname;
  if (url.hostname === 'www.workersfoodclub.com') { url.hostname = 'workersfoodclub.com'; return Response.redirect(url.toString(), 301); }
  if (request.method === 'GET') {
    if (p === '/') { const u = await currentUser(request, env); return HTMLR(u ? memberNav(memberHome(HOME)) : HOME); }
    if (p === '/privacy') return HTMLR(PRIVACY);
    if (p === '/login') { return (await currentUser(request, env)) ? Response.redirect(url.origin+'/account', 302) : HTMLR(LOGIN); }
    if (p === '/forgot') return HTMLR(FORGOT);
    if (p === '/reset') { const t = url.searchParams.get('token')||''; return (await findToken(env, t, 'reset')) ? HTMLR(resetPage(t)) : HTMLR(page('Link expired — Workers Food Club','<section><div class="narrow"><h2>That link has expired</h2><p>Reset links work once and expire after an hour.</p><p style="margin-top:1.5rem"><a class="btn" href="/forgot">Get a new link</a></p></div></section>'), 400); }
    if (p === '/unsubscribe') {
      const ip = request.headers.get('cf-connecting-ip') || 'unknown'; if (!(await env.RL_LOGIN.limit({key:'unsub:'+ip})).success) return HTMLR(unsubPage('Too many requests','Please wait a minute and try again.'), 429);
      const row = await unsubRow(env, url);
      if (!row) return HTMLR(unsubPage('Link not valid','This link is not valid. Log in and use the checkbox on your account page to change which emails you get.'), 400);
      return HTMLR(unsubPage('Stop announcement emails?', row.notify_announcements ? 'You will no longer get an email when an announcement is posted. You can still read announcements on the site, and you can turn the emails back on from your account page.' : 'You already do not get announcement emails.', row.notify_announcements ? '<form method="post" action="/unsubscribe?u='+row.id+'&amp;k='+esc(row.unsub_key)+'"><button class="btn" type="submit">Stop announcement emails</button></form>' : ''));
    }
    if (p === '/confirm-email') {
      const t = url.searchParams.get('token')||''; const row = await findToken(env, t, 'newemail');
      const pe = row ? await env.DB.prepare('SELECT pending_email FROM users WHERE id=?').bind(row.user_id).first() : null;
      if (!row || !pe || !pe.pending_email) return HTMLR(notice('Link expired','This confirmation link is invalid or has expired. Log in and ask for the email change again from your account page.'), 400);
      try { await env.DB.prepare('UPDATE users SET email=?, email_verified=1, pending_email=NULL WHERE id=?').bind(pe.pending_email, row.user_id).run(); }
      catch (e) { return HTMLR(notice('Address in use','That email address is already used by another account.'), 409); }
      await env.DB.prepare('DELETE FROM tokens WHERE user_id=? AND purpose=?').bind(row.user_id, 'newemail').run();
      return HTMLR(notice('Email updated','Your account now uses '+esc(pe.pending_email)+'.'));
    }
    if (p === '/verify') {
      const t = url.searchParams.get('token')||''; const row = await findToken(env, t, 'verify');
      if (!row) return HTMLR(notice('Link expired','This verification link is invalid or has expired. Log in and use "Resend the email" on your account page to get a new one.'), 400);
      await env.DB.prepare('UPDATE users SET email_verified=1 WHERE id=?').bind(row.user_id).run();
      await env.DB.prepare('DELETE FROM tokens WHERE user_id=? AND purpose=?').bind(row.user_id, 'verify').run();
      return HTMLR(notice('Email verified','Thanks, your email address is confirmed.'));
    }
    if (p === '/account') { const u = await currentUser(request, env); return u ? HTMLR(memberNav(noJoin(account(u, url.searchParams.get('mail')==='failed')))) : Response.redirect(url.origin+'/login', 302); }
    if (p === '/prices') {
      const u = await currentUser(request, env);
      let voter = null; if (u) voter = 'u:'+u.id; else { const cm = (request.headers.get('cookie')||'').match(/(?:^|;\s*)vid=([A-Za-z0-9_-]{16,64})/); if (cm) voter = 'a:'+(await sha(cm[1])); }
      const byVotes = url.searchParams.get('sort') === 'votes';
      const {results} = await env.DB.prepare('SELECT i.*, (SELECT COUNT(*) FROM votes v WHERE v.item_id=i.id) AS votes, (SELECT 1 FROM votes v WHERE v.item_id=i.id AND v.voter=?) AS mine FROM items i WHERE i.available=1 ORDER BY '+(byVotes?'votes DESC, ':'')+'i.sort, i.name').bind(voter||'').all();
      const h = pricesPage(results, !!(await adminFor(request, env, 'operator:catalog.manage')), byVotes, !!u);
      return HTMLR(u ? memberNav(noJoin(h)) : h);
    }
    if (p === '/admin/members') { const u = await adminFor(request, env, 'operator:support.manage'); if (u) { const {results} = await env.DB.prepare('SELECT id,name,email,email_verified,0 AS is_admin,disabled,created_at FROM users ORDER BY is_admin DESC, created_at DESC LIMIT 500').all(); return HTMLR(memberNav(membersPage(results, u.id))); } }
    if (p === '/account/logins') { const u = await currentUser(request, env); if (!u) return Response.redirect(url.origin+'/login', 302); const {results} = await env.DB.prepare('SELECT at,result,device,country,net FROM login_events WHERE user_id=? ORDER BY id DESC LIMIT 50').bind(u.id).all(); return HTMLR(memberNav(noJoin(loginsPage(results, 'Recent sign-ins', '', '/account', 'Back to my account')))); }
    { const m = p.match(/^\/admin\/members\/(\d+)\/logins$/); if (m) { const u = await adminFor(request, env, 'operator:support.manage'); if (u) { const tid = parseInt(m[1],10); const t = await env.DB.prepare('SELECT id,name,email FROM users WHERE id=?').bind(tid).first(); if (t) { const {results} = await env.DB.prepare('SELECT at,result,device,country,net FROM login_events WHERE user_id=? ORDER BY id DESC LIMIT 50').bind(tid).all(); await audit(env, u, 'member.logins.view', 'user '+tid+' '+t.email, ''); return HTMLR(memberNav(loginsPage(results, 'Login history', '<strong>'+esc(t.name)+'</strong> ('+esc(t.email)+')', '/admin/members', 'Back to members'))); } } } }
    if (p === '/events.ics' || /^\/events\/\d+\.ics$/.test(p)) {
      const u = await currentUser(request, env); if (!u) return Response.redirect(url.origin+'/login', 302);
      if (p === '/events.ics') { const cut = new Date(Date.now()-12*3600*1000).toISOString().slice(0,16).replace('T',' '); const {results} = await env.DB.prepare('SELECT id,title,starts_at,location,description FROM events WHERE published=1 AND starts_at>=? ORDER BY starts_at LIMIT 100').bind(cut).all(); return ICS(icsCalendar(results), 'workers-food-club-events.ics'); }
      const id = parseInt(p.slice(8),10); const e = await env.DB.prepare('SELECT id,title,starts_at,location,description FROM events WHERE id=? AND published=1').bind(id).first();
      if (e) return ICS(icsCalendar([e]), 'event-'+e.id+'.ics');
    }
    if (p === '/events') { const u = await currentUser(request, env); if (!u) return Response.redirect(url.origin+'/login', 302); const cut = new Date(Date.now()-12*3600*1000).toISOString().slice(0,16).replace('T',' '); const up = (await env.DB.prepare('SELECT id,title,starts_at,location,description FROM events WHERE published=1 AND starts_at>=? ORDER BY starts_at LIMIT 100').bind(cut).all()).results; const past = (await env.DB.prepare('SELECT id,title,starts_at,location,description FROM events WHERE published=1 AND starts_at<? ORDER BY starts_at DESC LIMIT 20').bind(cut).all()).results; return HTMLR(memberNav(noJoin(eventsPage(up, past, !!u.is_admin)))); }
    if (p === '/admin/events') { const u = await adminFor(request, env, 'operator:broadcast.manage'); if (u) { const {results} = await env.DB.prepare('SELECT * FROM events ORDER BY starts_at DESC LIMIT 200').all(); return HTMLR(memberNav(eventsAdminPage(results))); } }
    if (p === '/announcements') { const u = await currentUser(request, env); if (!u) return Response.redirect(url.origin+'/login', 302); const {results} = await env.DB.prepare('SELECT title,body,pinned,created_at FROM announcements WHERE published=1 ORDER BY pinned DESC, id DESC LIMIT 50').all(); return HTMLR(memberNav(noJoin(announcementsPage(results, !!u.is_admin)))); }
    if (p === '/admin/announcements') { const u = await adminFor(request, env, 'operator:broadcast.manage'); if (u) { const {results} = await env.DB.prepare('SELECT * FROM announcements ORDER BY pinned DESC, id DESC LIMIT 100').all(); return HTMLR(memberNav(annAdminPage(results))); } }
    if (p === '/admin/sessions') { const u = await adminFor(request, env, 'operator:support.manage'); if (u) { const {results} = await env.DB.prepare('SELECT s.rowid AS rid, s.token_hash, s.expires_at, u.id AS uid, u.name, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.expires_at>? ORDER BY u.email, s.expires_at DESC LIMIT 500').bind(Date.now()).all(); const t = getToken(request); return HTMLR(memberNav(sessionsPage(results, t ? await sha(t) : ''))); } }
    if (p === '/admin/audit') { const u = await adminFor(request, env, 'operator:support.manage'); if (u) { const {results} = await env.DB.prepare('SELECT at,actor_email,action,target,detail FROM audit_log ORDER BY id DESC LIMIT 200').all(); return HTMLR(memberNav(auditPage(results))); } }
    if (p === '/admin/items.csv') {
      const u = await adminFor(request, env, 'operator:catalog.manage');
      if (u) {
        const {results} = await env.DB.prepare('SELECT i.id,i.name,i.unit,i.benchmark_pesewas,i.member_pesewas,i.available,i.sort,(SELECT COUNT(*) FROM votes v WHERE v.item_id=i.id) AS votes FROM items i ORDER BY i.sort, i.name').all();
        const cell = v => { let s = v==null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'"+s; return /[",\r\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; };
        const rows = [['id','name','unit','retail_benchmark_ghs','member_price_ghs','listed','sort','votes']].concat(results.map(i => [i.id, i.name, i.unit, i.benchmark_pesewas==null?'':num(i.benchmark_pesewas), i.member_pesewas==null?'':num(i.member_pesewas), i.available?'yes':'no', i.sort, i.votes]));
        console.log('price list export by user '+u.id); await audit(env, u, 'items.export', 'price list', results.length+' items');
        return new Response('\ufeff'+rows.map(r => r.map(cell).join(',')).join('\r\n')+'\r\n', {headers:{'content-type':'text/csv;charset=utf-8','content-disposition':'attachment; filename="price-list-'+new Date().toISOString().slice(0,10)+'.csv"','cache-control':'no-store','x-content-type-options':'nosniff'}});
      }
    }
    if (p === '/admin/items') { const u = await adminFor(request, env, 'operator:catalog.manage'); if (u) { const {results} = await env.DB.prepare('SELECT * FROM items ORDER BY sort, name').all(); return HTMLR(memberNav(adminPage(results))); } }
    { const m = p.match(/^\/img\/(\d+)$/); if (m) {
      const u = await currentUser(request, env); const nf = () => new Response('Not found', {status:404});
      const row = await env.DB.prepare('SELECT available FROM items WHERE id=? AND image_v>0').bind(parseInt(m[1],10)).first();
      if (!row || (!row.available && !(await adminFor(request, env, 'operator:catalog.manage')))) return nf();
      const obj = await env.IMAGES.get('items/'+m[1]); if (!obj) return nf();
      return new Response(obj.body, {headers:{'content-type':(obj.httpMetadata && obj.httpMetadata.contentType) || 'application/octet-stream', 'cache-control':'private, max-age=86400', 'x-content-type-options':'nosniff', 'content-security-policy':"default-src 'none'"}});
    } }
    if (p === '/api/me') { const u = await currentUser(request, env); return J({user: u ? {name:u.name} : null}); }
    return HTMLR(page('Not found — Workers Food Club','<section><div class="narrow"><h2>Page not found</h2><p><a href="/">Back to the home page</a></p></div></section>'), 404);
  }
  if (request.method === 'POST' && p === '/unsubscribe') {
    const ip = request.headers.get('cf-connecting-ip') || 'unknown'; if (!(await env.RL_LOGIN.limit({key:'unsub:'+ip})).success) return HTMLR(unsubPage('Too many requests','Please wait a minute and try again.'), 429);
    const row = await unsubRow(env, url);
    if (!row) return HTMLR(unsubPage('Link not valid','This link is not valid. Log in and use the checkbox on your account page to change which emails you get.'), 400);
    await env.DB.prepare('UPDATE users SET notify_announcements=0 WHERE id=?').bind(row.id).run();
    return HTMLR(unsubPage('You are unsubscribed','You will no longer get announcement emails. You can turn them back on from your account page.', '<p style="margin-top:1.5rem"><a href="/announcements">Announcements</a></p>'));
  }
  if (request.method === 'POST' && p.startsWith('/api/')) {
    const origin = request.headers.get('origin');
    if (origin !== ORIGIN) return J({error:'Forbidden'}, 403);
    const limiter = {'/api/signup':env.RL_SIGNUP, '/api/forgot':env.RL_FORGOT, '/api/resend-verification':env.RL_FORGOT, '/api/login':env.RL_LOGIN, '/api/items/vote':env.RL_LOGIN, '/api/account/delete':env.RL_LOGIN, '/api/account/password':env.RL_LOGIN, '/api/account/email':env.RL_LOGIN}[p];
    if (limiter) { const ip = request.headers.get('cf-connecting-ip') || 'unknown'; const {success} = await limiter.limit({key: p+':'+ip}); if (!success) return J({error:'Too many requests. Please wait a minute and try again.'}, 429, {'retry-after':'60'}); }
    if (p === '/api/items/vote') {
      let b; try { b = await request.json(); } catch { return J({error:'Invalid request.'}, 400); }
      const iid = parseInt(b.id,10)||0;
      if (!(await env.DB.prepare('SELECT id FROM items WHERE id=? AND available=1').bind(iid).first())) return J({error:'Item not found.'}, 404);
      const u = await currentUser(request, env);
      const iph = (await sha('ip:'+(request.headers.get('cf-connecting-ip')||'unknown'))).slice(0,16);
      let voter, fresh = null;
      if (u) voter = 'u:'+u.id;
      else { const cm = (request.headers.get('cookie')||'').match(/(?:^|;\s*)vid=([A-Za-z0-9_-]{16,64})/); let v = cm && cm[1]; if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(x=>x.toString(16).padStart(2,'0')).join(''); fresh = v; } voter = 'a:'+(await sha(v)); }
      const ex = await env.DB.prepare('SELECT 1 x FROM votes WHERE item_id=? AND voter=?').bind(iid, voter).first();
      if (ex) await env.DB.prepare('DELETE FROM votes WHERE item_id=? AND voter=?').bind(iid, voter).run();
      else {
        if (!u) { const c = await env.DB.prepare("SELECT COUNT(*) n FROM votes WHERE voter LIKE 'a:%' AND ip_hash=? AND created_at > datetime('now','-1 day')").bind(iph).first(); if (c && c.n >= 30) return J({error:'Too many votes from this network today. Please try again tomorrow.'}, 429); }
        await env.DB.prepare('INSERT INTO votes (item_id,voter,ip_hash) VALUES (?,?,?)').bind(iid, voter, iph).run();
      }
      const n = await env.DB.prepare('SELECT COUNT(*) n FROM votes WHERE item_id=?').bind(iid).first();
      return J({voted: !ex, count: n.n}, 200, fresh ? {'set-cookie':'vid='+fresh+'; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax'} : {});
    }
    if (p === '/api/items/image') {
      const au = await adminFor(request, env, 'operator:catalog.manage'); if (!au) return J({error:'Forbidden'}, 403);
      const iid = parseInt(url.searchParams.get('id'),10)||0;
      if (!(await env.DB.prepare('SELECT id FROM items WHERE id=?').bind(iid).first())) return J({error:'Item not found.'}, 404);
      if (url.searchParams.get('remove')) { await env.IMAGES.delete('items/'+iid); await env.DB.prepare('UPDATE items SET image_v=0 WHERE id=?').bind(iid).run(); await audit(env, au, 'item.photo.remove', 'item '+iid, ''); return J({message:'Removed'}); }
      const buf = await request.arrayBuffer();
      if (buf.byteLength === 0 || buf.byteLength > 700000) return J({error:'Image is too large. Please use one under 700 KB.'}, 413);
      const b = new Uint8Array(buf); let type = null;
      if (b[0]===0xFF && b[1]===0xD8 && b[2]===0xFF) type = 'image/jpeg';
      else if (b[0]===0x89 && b[1]===0x50 && b[2]===0x4E && b[3]===0x47) type = 'image/png';
      else if (b[0]===0x52 && b[1]===0x49 && b[2]===0x46 && b[3]===0x46 && b[8]===0x57 && b[9]===0x45 && b[10]===0x42 && b[11]===0x50) type = 'image/webp';
      if (!type) return J({error:'Please upload a JPEG, PNG or WebP image.'}, 400);
      await env.IMAGES.put('items/'+iid, buf, {httpMetadata:{contentType:type}}); await env.DB.prepare('UPDATE items SET image_v=image_v+1 WHERE id=?').bind(iid).run();
      await audit(env, au, 'item.photo', 'item '+iid, type+', '+buf.byteLength+' bytes'); return J({message:'Photo saved'});
    }
    let d; try { d = await request.json(); } catch { return J({error:'Invalid request.'}, 400); }
    if (p === '/api/signup' || p === '/api/forgot') { if (!(await verifyTurnstile(env, String(d['cf-turnstile-response']||''), request.headers.get('cf-connecting-ip')))) return J({error:'Please complete the verification check and try again.'}, 400); }
    if (p === '/api/events/save' || p === '/api/events/delete') {
      const au = await adminFor(request, env, 'operator:broadcast.manage'); if (!au) return J({error:'Forbidden'}, 403);
      const eid = parseInt(d.id,10)||0;
      if (p === '/api/events/delete') {
        const o = await env.DB.prepare('SELECT title FROM events WHERE id=?').bind(eid).first(); if (!o) return J({error:'Event not found.'}, 404);
        await env.DB.prepare('DELETE FROM events WHERE id=?').bind(eid).run();
        await audit(env, au, 'event.delete', 'event '+eid+' '+o.title, ''); return J({message:'Deleted'});
      }
      const title = String(d.title||'').trim().slice(0,120), loc = String(d.location||'').trim().slice(0,200), desc = String(d.description||'').trim().slice(0,3000), pub = d.published ? 1 : 0;
      const m = String(d.starts_at||'').match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
      if (!title) return J({error:'Please enter a title.'}, 400);
      const dt = m && new Date(m[0].replace(' ','T')+':00Z');
      if (!m || isNaN(dt) || dt.toISOString().slice(0,16) !== m[0].replace(' ','T') || +m[1] < 2000 || +m[1] > 2100) return J({error:'Please enter a valid date and time.'}, 400);
      const at = m[1]+'-'+m[2]+'-'+m[3]+' '+m[4]+':'+m[5];
      if (eid) {
        if (!(await env.DB.prepare('SELECT 1 x FROM events WHERE id=?').bind(eid).first())) return J({error:'Event not found.'}, 404);
        await env.DB.prepare('UPDATE events SET title=?, starts_at=?, location=?, description=?, published=? WHERE id=?').bind(title, at, loc, desc, pub, eid).run();
        await audit(env, au, 'event.update', 'event '+eid+' '+title, at+(pub ? ', published' : ', draft'));
      } else {
        const r = await env.DB.prepare('INSERT INTO events (title,starts_at,location,description,published) VALUES (?,?,?,?,?)').bind(title, at, loc, desc, pub).run();
        await audit(env, au, 'event.create', 'event '+(r.meta && r.meta.last_row_id)+' '+title, at+(pub ? ', published' : ', draft'));
      }
      return J({message:'Saved'});
    }
    if (p === '/api/announcements/save' || p === '/api/announcements/delete') {
      const au = await adminFor(request, env, 'operator:broadcast.manage'); if (!au) return J({error:'Forbidden'}, 403);
      const aid = parseInt(d.id,10)||0; let nid = aid;
      if (p === '/api/announcements/delete') {
        const o = await env.DB.prepare('SELECT title FROM announcements WHERE id=?').bind(aid).first(); if (!o) return J({error:'Announcement not found.'}, 404);
        await env.DB.prepare('DELETE FROM announcements WHERE id=?').bind(aid).run();
        await audit(env, au, 'announcement.delete', 'announcement '+aid+' '+o.title, ''); return J({message:'Deleted'});
      }
      const title = String(d.title||'').trim().slice(0,120), text = String(d.body||'').trim().slice(0,5000), pub = d.published ? 1 : 0, pin = d.pinned ? 1 : 0;
      if (!title) return J({error:'Please enter a title.'}, 400);
      if (!text) return J({error:'Please enter a message.'}, 400);
      if (aid) {
        const o = await env.DB.prepare('SELECT title FROM announcements WHERE id=?').bind(aid).first(); if (!o) return J({error:'Announcement not found.'}, 404);
        await env.DB.prepare("UPDATE announcements SET title=?, body=?, published=?, pinned=?, updated_at=datetime('now') WHERE id=?").bind(title, text, pub, pin, aid).run();
        await audit(env, au, 'announcement.update', 'announcement '+aid+' '+title, (pub ? 'published' : 'draft')+(pin ? ', pinned' : ''));
      } else {
        const r = await env.DB.prepare('INSERT INTO announcements (title,body,published,pinned,author_email) VALUES (?,?,?,?,?)').bind(title, text, pub, pin, au.email).run(); nid = r.meta && r.meta.last_row_id;
        await audit(env, au, 'announcement.create', 'announcement '+(r.meta && r.meta.last_row_id)+' '+title, (pub ? 'published' : 'draft')+(pin ? ', pinned' : ''));
      }
      let note = '';
      if (d.notify && pub && nid) {
        const cl = await env.DB.prepare("UPDATE announcements SET emailed_at=datetime('now') WHERE id=? AND emailed_at IS NULL").bind(nid).run();
        if (cl.meta && cl.meta.changes) {
          const {results: rc} = await env.DB.prepare('SELECT id,name,email,unsub_key FROM users WHERE email_verified=1 AND disabled=0 AND notify_announcements=1 ORDER BY id LIMIT 500').all();
          ctx.waitUntil(mailAnnouncement(env, rc, title, text).catch(e => console.log('announcement mail error '+e)));
          await audit(env, au, 'announcement.email', 'announcement '+nid+' '+title, rc.length+' recipients');
          note = ' Emailing '+rc.length+' member'+(rc.length===1?'':'s')+'.';
        } else note = ' This one was already emailed, so no new email was sent.';
      }
      return J({message:'Saved.'+note});
    }
    if (p === '/api/sessions/revoke') {
      const au = await adminFor(request, env, 'operator:support.manage'); if (!au) return J({error:'Forbidden'}, 403);
      const cur = await sha(getToken(request));
      if (d.user_id) {
        const uid = parseInt(d.user_id,10)||0; const t = await env.DB.prepare('SELECT email FROM users WHERE id=?').bind(uid).first(); if (!t) return J({error:'Member not found.'}, 404);
        const r = await env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').bind(uid, cur).run();
        await audit(env, au, 'session.revoke_all', 'user '+uid+' '+t.email, ((r.meta && r.meta.changes) || 0)+' sessions');
        return J({message:'Signed out'});
      }
      const rid = parseInt(d.id,10)||0;
      const row = await env.DB.prepare('SELECT s.token_hash, u.id AS uid, u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.rowid=?').bind(rid).first();
      if (!row) return J({error:'That session no longer exists.'}, 404);
      if (row.token_hash === cur) return J({error:'That is your current session. Use Log out instead.'}, 400);
      await env.DB.prepare('DELETE FROM sessions WHERE rowid=?').bind(rid).run();
      await audit(env, au, 'session.revoke', 'user '+row.uid+' '+row.email, '1 session');
      return J({message:'Revoked'});
    }
    if (p === '/api/members/disable') {
      const au = await adminFor(request, env, 'operator:support.manage'); if (!au) return J({error:'Forbidden'}, 403);
      const tid = parseInt(d.id,10)||0, want = d.disabled ? 1 : 0;
      if (tid === au.id) return J({error:'You cannot disable your own account.'}, 400);
      const t = await env.DB.prepare('SELECT id,email,is_admin FROM users WHERE id=?').bind(tid).first();
      if (!t) return J({error:'Member not found.'}, 404);
      if (want && globalThis.__clubProtected && await globalThis.__clubProtected(tid, au)) return J({error:'This account belongs to an Owner or to the person making the request and cannot be disabled here.'}, 403);
      await env.DB.prepare('UPDATE users SET disabled=? WHERE id=?').bind(want, tid).run();
      if (want) await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(tid).run();
      await audit(env, au, want ? 'member.disable' : 'member.enable', 'user '+tid+' '+t.email, want ? 'signed out everywhere; login blocked' : 'login allowed again');
      return J({message:'Updated'});
    }
    if (p === '/api/members/role') {
      const au = await adminFor(request, env, 'operator:support.manage'); if (!au) return J({error:'Forbidden'}, 403);
      return J({error:'Roles are not managed here. Club administration comes from canonical employee authority.'}, 409);
      const tid = parseInt(d.id,10)||0, want = d.admin ? 1 : 0;
      if (tid === au.id) return J({error:'You cannot change your own role. Ask another admin.'}, 400);
      const t = await env.DB.prepare('SELECT id,email,email_verified,is_admin,disabled FROM users WHERE id=?').bind(tid).first();
      if (!t) return J({error:'Member not found.'}, 404);
      if (want && t.disabled) return J({error:'Enable this member\u2019s account before making them an admin.'}, 400);
      if (want && !t.email_verified) return J({error:'That member has not verified their email yet.'}, 400);
      await env.DB.prepare('UPDATE users SET is_admin=? WHERE id=?').bind(want, tid).run();
      console.log('role change by user '+au.id+' on user '+tid+' to admin='+want); await audit(env, au, want ? 'role.grant' : 'role.revoke', 'user '+tid+' '+t.email, want ? 'member → admin' : 'admin → member');
      return J({message:'Updated'});
    }
    if (p === '/api/items/import') {
      const au = await adminFor(request, env, 'operator:catalog.manage'); if (!au) return J({error:'Forbidden'}, 403);
      const csv = String(d.csv||''); if (csv.length > 400000) return J({error:'That file is too large.'}, 413);
      const rows = parseCsv(csv); if (rows.length < 2) return J({error:'The file has no item rows.'}, 400);
      if (rows.length > 501) return J({error:'At most 500 items per import.'}, 400);
      const head = rows.shift().map(h => h.trim().toLowerCase()); const col = {}; head.forEach((h,i) => { if (!(h in col)) col[h] = i; });
      if (!('name' in col)) return J({error:'The first row must be a header that includes a "name" column.'}, 400);
      const {results: ex} = await env.DB.prepare('SELECT id FROM items').all(); const known = new Set(ex.map(x => x.id));
      const get = (r, k) => (k in col && r[col[k]] != null) ? r[col[k]].trim() : '';
      const unf = s => /^'[=+\-@]/.test(s) ? s.slice(1) : s;
      const errs = [], seen = new Set(), stmts = []; let created = 0, updated = 0;
      rows.forEach((r, n) => { const line = n + 2, bad = m => { if (errs.length < 10) errs.push('Row '+line+': '+m); };
        const idr = get(r, 'id'); let id = 0;
        if (idr) { if (!/^\d+$/.test(idr) || !known.has(parseInt(idr,10))) return bad('id '+idr+' does not match an existing item.'); id = parseInt(idr,10); if (seen.has(id)) return bad('id '+id+' appears twice.'); seen.add(id); }
        const name = unf(get(r, 'name')).slice(0,100); if (!name) return bad('name is required.');
        const unit = unf(get(r, 'unit')).slice(0,30);
        const ib = 'retail_benchmark_ghs' in col ? toPes(get(r,'retail_benchmark_ghs')) : undefined, im = 'member_price_ghs' in col ? toPes(get(r,'member_price_ghs')) : undefined;
        if (Number.isNaN(ib) || Number.isNaN(im)) return bad('prices must be numbers such as 12.50.');
        let av; if ('listed' in col) { const l = get(r,'listed').toLowerCase(); if (!['yes','no','1','0','true','false'].includes(l)) return bad('listed must be yes or no.'); av = (l==='yes'||l==='1'||l==='true') ? 1 : 0; }
        let so; if ('sort' in col) { const s = get(r,'sort'); if (s !== '' && !/^-?\d{1,6}$/.test(s)) return bad('sort must be a whole number.'); so = parseInt(s,10)||0; }
        if (id) { const sets = ['name=?'], vals = [name]; if ('unit' in col) { sets.push('unit=?'); vals.push(unit); } if (ib !== undefined) { sets.push('benchmark_pesewas=?'); vals.push(ib); } if (im !== undefined) { sets.push('member_pesewas=?'); vals.push(im); } if (av !== undefined) { sets.push('available=?'); vals.push(av); } if (so !== undefined) { sets.push('sort=?'); vals.push(so); }
          stmts.push(env.DB.prepare('UPDATE items SET '+sets.join(',')+' WHERE id=?').bind(...vals, id)); updated++; }
        else { stmts.push(env.DB.prepare('INSERT INTO items (name,unit,benchmark_pesewas,member_pesewas,sort,available) VALUES (?,?,?,?,?,?)').bind(name, unit, ib===undefined?null:ib, im===undefined?null:im, so===undefined?0:so, av===undefined?1:av)); created++; } });
      if (errs.length) return J({error:'Nothing was imported. '+errs.join(' ')}, 400);
      if (d.dry) return J({created, updated});
      await env.DB.batch(stmts); console.log('price list import by user '+au.id+': '+updated+' updated, '+created+' created'); await audit(env, au, 'items.import', 'price list', updated+' updated, '+created+' created');
      return J({created, updated});
    }
    if (p === '/api/items/save' || p === '/api/items/delete') {
      const au = await adminFor(request, env, 'operator:catalog.manage'); if (!au) return J({error:'Forbidden'}, 403);
      const iid = parseInt(d.id,10)||0;
      if (p === '/api/items/delete') { const o = await env.DB.prepare('SELECT name FROM items WHERE id=?').bind(iid).first(); await env.IMAGES.delete('items/'+iid); await env.DB.batch([env.DB.prepare('DELETE FROM votes WHERE item_id=?').bind(iid), env.DB.prepare('DELETE FROM items WHERE id=?').bind(iid)]); await audit(env, au, 'item.delete', 'item '+iid+' '+(o?o.name:''), ''); return J({message:'Deleted'}); }
      const iname = String(d.name||'').trim().slice(0,100), iunit = String(d.unit||'').trim().slice(0,30), ib = toPes(d.benchmark), im = toPes(d.member), isort = parseInt(d.sort,10)||0, iav = d.available ? 1 : 0;
      if (!iname) return J({error:'Item name is required.'}, 400);
      if (Number.isNaN(ib) || Number.isNaN(im)) return J({error:'Prices must be numbers such as 12.50.'}, 400);
      if (iid) {
        const old = await env.DB.prepare('SELECT * FROM items WHERE id=?').bind(iid).first();
        await env.DB.prepare('UPDATE items SET name=?,unit=?,benchmark_pesewas=?,member_pesewas=?,sort=?,available=? WHERE id=?').bind(iname,iunit,ib,im,isort,iav,iid).run();
        if (old) { const ch = [], cmp = (k, a, b) => { if (String(a==null?'':a) !== String(b==null?'':b)) ch.push(k+': '+(a==null?'':a)+' \u2192 '+(b==null?'':b)); };
          cmp('name', old.name, iname); cmp('unit', old.unit, iunit); cmp('retail', old.benchmark_pesewas==null?null:num(old.benchmark_pesewas), ib==null?null:num(ib)); cmp('member', old.member_pesewas==null?null:num(old.member_pesewas), im==null?null:num(im)); cmp('sort', old.sort, isort); cmp('listed', old.available?'yes':'no', iav?'yes':'no');
          await audit(env, au, 'item.update', 'item '+iid+' '+old.name, ch.join('; ') || 'no change'); }
      } else { const r = await env.DB.prepare('INSERT INTO items (name,unit,benchmark_pesewas,member_pesewas,sort,available) VALUES (?,?,?,?,?,?)').bind(iname,iunit,ib,im,isort,iav).run(); await audit(env, au, 'item.create', 'item '+(r.meta && r.meta.last_row_id)+' '+iname, ''); }
      return J({message:'Saved'});
    }
    if (p === '/api/account/notify') {
      const u = await currentUser(request, env); if (!u) return J({error:'Please log in.'}, 401);
      await env.DB.prepare('UPDATE users SET notify_announcements=? WHERE id=?').bind(d.on ? 1 : 0, u.id).run();
      return J({message:'Saved'});
    }
    if (p === '/api/account/update' || p === '/api/account/password' || p === '/api/account/email') {
      const u = await currentUser(request, env); if (!u) return J({error:'Please log in.'}, 401);
      if (p === '/api/account/update') {
        const name = String(d.name||'').trim().slice(0,100), notes = String(d.notes||'').trim().slice(0,1000), size = Math.min(20, Math.max(1, parseInt(d.party_size,10)||1));
        if (!name) return J({error:'Please enter your name.'}, 400);
        await env.DB.prepare('UPDATE users SET name=?, party_size=?, notes=? WHERE id=?').bind(name, size, notes, u.id).run();
        return J({message:'Your details have been saved.'});
      }
      const pwNow = String(p === '/api/account/password' ? d.current : d.password || '').slice(0,200);
      const row = await env.DB.prepare('SELECT pw_hash,pw_salt FROM users WHERE id=?').bind(u.id).first();
      if (!row || !same(await hashPw(pwNow, unb64(row.pw_salt)), row.pw_hash)) return J({error:'Your current password is incorrect.'}, 403);
      if (p === '/api/account/password') {
        const next = String(d.next||''); if (!validPw(next)) return J({error:'The new password must be at least 8 characters.'}, 400);
        const salt = crypto.getRandomValues(new Uint8Array(16));
        await env.DB.prepare('UPDATE users SET pw_hash=?, pw_salt=?, failed_attempts=0, locked_until=0 WHERE id=?').bind(await hashPw(next, salt), b64(salt), u.id).run();
        await env.DB.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').bind(u.id, await sha(getToken(request))).run();
        await sendMail(env, u.email, 'Your Workers Food Club password was changed', 'Hi '+u.name+',\n\nThe password on your Workers Food Club account was just changed, and you were signed out on your other devices. If this was not you, reset your password at '+ORIGIN+'/forgot and contact hello@workersfoodclub.com.\n\nWorkers Food Club', '<p>Hi '+esc(u.name)+',</p><p>The password on your Workers Food Club account was just changed, and you were signed out on your other devices. If this was not you, <a href="'+ORIGIN+'/forgot">reset your password</a> and contact hello@workersfoodclub.com.</p>');
        return J({message:'Password changed. Other devices have been signed out.'});
      }
      const ne = String(d.email||'').trim().toLowerCase().slice(0,200);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ne)) return J({error:'Please enter a valid email.'}, 400);
      if (ne === u.email) return J({error:'That is already your email address.'}, 400);
      const gen = 'If that address can be used, we have sent a confirmation link to it. Your email changes once you open the link.';
      if (await env.DB.prepare('SELECT 1 x FROM users WHERE email=?').bind(ne).first()) return J({message: gen});
      const t = await issueToken(env, u.id, 'newemail', VERIFY_MS); if (!t) return J({error:'Please wait a minute before asking for another email.'}, 429);
      await env.DB.prepare('UPDATE users SET pending_email=? WHERE id=?').bind(ne, u.id).run();
      const link = ORIGIN+'/confirm-email?token='+t;
      const ok = await sendMail(env, ne, 'Confirm your new email for Workers Food Club', 'Hi '+u.name+',\n\nConfirm this address to use it for your Workers Food Club account:\n\n'+link+'\n\nThis link expires in 24 hours. If you did not ask for this, ignore this email.\n\nWorkers Food Club', mailHtml('Confirm your new email','Hi '+esc(u.name)+', confirm this address to use it for your Workers Food Club account.','Confirm new email',link,'This link expires in 24 hours. If you did not ask for this, ignore this email.'));
      if (!ok) return J({error:'We could not send the email. Please try again later.'}, 502);
      await sendMail(env, u.email, 'Email change requested on Workers Food Club', 'Hi '+u.name+',\n\nSomeone asked to change the email on your Workers Food Club account to '+ne+'. Nothing changes until that address is confirmed. If this was not you, change your password on your account page.\n\nWorkers Food Club', '<p>Hi '+esc(u.name)+',</p><p>Someone asked to change the email on your Workers Food Club account to '+esc(ne)+'. Nothing changes until that address is confirmed. If this was not you, change your password on your account page.</p>');
      return J({message: gen});
    }
    if (p === '/api/account/delete') {
      const u = await currentUser(request, env); if (!u) return J({error:'Please log in.'}, 401);
      const pw = String(d.password||'').slice(0,200);
      const row = await env.DB.prepare('SELECT pw_hash,pw_salt FROM users WHERE id=?').bind(u.id).first();
      if (!row || !same(await hashPw(pw, unb64(row.pw_salt)), row.pw_hash)) return J({error:'Incorrect password.'}, 403);
      if (u.is_admin) { const c = await env.DB.prepare('SELECT COUNT(*) n FROM users WHERE is_admin=1 AND id<>?').bind(u.id).first(); if (!c || !c.n) return J({error:'You are the only admin. Make another member an admin first.'}, 400); }
      await env.DB.batch([env.DB.prepare('DELETE FROM votes WHERE voter=?').bind('u:'+u.id), env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id), env.DB.prepare('DELETE FROM tokens WHERE user_id=?').bind(u.id), env.DB.prepare('DELETE FROM login_events WHERE user_id=?').bind(u.id), env.DB.prepare('DELETE FROM users WHERE id=?').bind(u.id)]);
      console.log('account deleted: user '+u.id); if (u.is_admin) await audit(env, u, 'admin.account.delete', 'user '+u.id, 'admin deleted own account');
      return J({message:'Your account has been deleted.', redirect:'/'}, 200, {'set-cookie': cookie('', 0)});
    }
    if (p === '/api/logout') { const t = getToken(request); if (t) await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(t)).run(); return J({message:'Logged out'}, 200, {'set-cookie': cookie('', 0)}); }
    if (p === '/api/signup') {
      if (d.website) return J({error:'Could not create your account.'}, 400);
      const name = String(d.name||'').trim().slice(0,100), email = String(d.email||'').trim().toLowerCase().slice(0,200), pw = String(d.password||'');
      const notes = String(d.notes||'').trim().slice(0,1000), size = Math.min(20, Math.max(1, parseInt(d.party_size,10)||1));
      if (!name) return J({error:'Please enter your name.'}, 400);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return J({error:'Please enter a valid email.'}, 400);
      if (!validPw(pw)) return J({error:'Password must be at least 8 characters.'}, 400);
      const salt = crypto.getRandomValues(new Uint8Array(16)); const hash = await hashPw(pw, salt);
      let id;
      try { const r = await env.DB.prepare('INSERT INTO users (name,email,party_size,notes,pw_hash,pw_salt) VALUES (?,?,?,?,?,?)').bind(name,email,size,notes,hash,b64(salt)).run(); id = r.meta.last_row_id; }
      catch (e) { if (String(e).includes('UNIQUE')) return J({error:'An account with that email already exists. Please log in.'}, 409); return J({error:'Could not create your account. Please try again.'}, 500); }
      const sent = await sendVerify(env, {id, name, email}).catch(e=>{console.log('verify mail error '+e); return 'failed';});
      const failed = sent === 'failed';
      return J({message: failed ? 'Website account created. We could not send the confirmation email yet. Use Resend on your account page.' : 'Website account created. Check your email to confirm your address.', redirect: failed ? '/account?mail=failed' : '/account'}, 200, {'set-cookie': await startSession(env, id)});
    }
    if (p === '/api/login') {
      const email = String(d.email||'').trim().toLowerCase().slice(0,200), pw = String(d.password||'').slice(0,200);
      const u = await env.DB.prepare('SELECT id,pw_hash,pw_salt,failed_attempts,locked_until,disabled FROM users WHERE email=?').bind(email).first();
      if (!u) { await hashPw(pw, DUMMY_SALT); return J({error:'Incorrect email or password.'}, 401); }
      if (u.locked_until > Date.now()) { await logLogin(env, request, u.id, 'locked'); return J({error:'Too many attempts. Please try again in 15 minutes.'}, 429); }
      const ok = same(await hashPw(pw, unb64(u.pw_salt)), u.pw_hash);
      if (!ok) { const n = u.failed_attempts+1; if (n >= MAX_FAILS) await env.DB.prepare('UPDATE users SET failed_attempts=0, locked_until=? WHERE id=?').bind(Date.now()+LOCK_MS, u.id).run(); else await env.DB.prepare('UPDATE users SET failed_attempts=? WHERE id=?').bind(n, u.id).run(); await logLogin(env, request, u.id, 'failed'); return J({error:'Incorrect email or password.'}, 401); }
      if (u.disabled) { await logLogin(env, request, u.id, 'disabled'); return J({error:'This account has been disabled. Please contact hello@workersfoodclub.com.'}, 403); }
      await env.DB.prepare('UPDATE users SET failed_attempts=0, locked_until=0 WHERE id=?').bind(u.id).run();
      await logLogin(env, request, u.id, 'success'); return J({message:'Logged in', redirect:'/account'}, 200, {'set-cookie': await startSession(env, u.id)});
    }
    if (p === '/api/resend-verification') {
      const u = await currentUser(request, env); if (!u) return J({error:'Please log in first.'}, 401);
      if (u.email_verified) return J({message:'Your email is already verified.'});
      const r = await sendVerify(env, u);
      if (r === 'throttled') return J({error:'Please wait a minute before asking for another email.'}, 429);
      if (r === 'failed') return J({error:'We could not send the email. Please try again later.'}, 502);
      return J({message:'Email sent. Check your inbox.'});
    }
    if (p === '/api/forgot') {
      const email = String(d.email||'').trim().toLowerCase().slice(0,200);
      if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        const u = await env.DB.prepare('SELECT id,name,email FROM users WHERE email=? AND disabled=0').bind(email).first();
        if (u) ctx.waitUntil(sendReset(env, u).catch(e=>console.log('reset mail error '+e)));
      }
      return J({message:'If that email has an account, we sent a link to reset the password.'});
    }
    if (p === '/api/reset') {
      const pw = String(d.password||''); if (!validPw(pw)) return J({error:'Password must be at least 8 characters.'}, 400);
      const row = await findToken(env, String(d.token||''), 'reset'); if (!row) return J({error:'This link has expired. Please request a new one.'}, 400);
      const salt = crypto.getRandomValues(new Uint8Array(16)); const hash = await hashPw(pw, salt);
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET pw_hash=?, pw_salt=?, failed_attempts=0, locked_until=0, email_verified=1 WHERE id=?').bind(hash, b64(salt), row.user_id),
        env.DB.prepare('DELETE FROM tokens WHERE user_id=? AND purpose=?').bind(row.user_id, 'reset'),
        env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(row.user_id)
      ]);
      return J({message:'Password updated. You are logged in.', redirect:'/account'}, 200, {'set-cookie': await startSession(env, row.user_id)});
    }
    return J({error:'Not found'}, 404);
  }
  return J({error:'Method not allowed'}, 405);
}
