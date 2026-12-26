// Ported from the Cloudflare Worker "workersfoodclub" (uploaded 2026-12-26). The request handling, pages and
// SQL are unchanged. Only these things differ from the Worker:
//   ORIGIN, TS_SITEKEY and the Turnstile verify URL come from environment variables;
//   env.DB / env.EMAIL / env.IMAGES / env.RL_* are provided by shim.mjs (Postgres, Cloudflare Email API, S3, in-memory).
const ORIGIN = process.env.PUBLIC_ORIGIN || 'https://workersfoodclub.com';
const FROM = {email:'hello@workersfoodclub.com', name:'Workers Food Club'};
const TS_SITEKEY = process.env.TURNSTILE_SITEKEY || '0x4AAAAAAG_ssqhS9WNPkPKe';
const TS_VERIFY_URL = process.env.TURNSTILE_VERIFY_URL || 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TSW = '<div class="cf-turnstile" data-sitekey="'+TS_SITEKEY+'"></div><script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></'+'script>';
const CSS = ":root{--ink:#1f1a17;--paper:#faf5ec;--accent:#d9481c;--green:#2f5d3a;--muted:#6b625a}*{box-sizing:border-box;margin:0}body{font-family:Georgia,'Times New Roman',serif;background:var(--paper);color:var(--ink);line-height:1.6}a{color:inherit}header{display:flex;justify-content:space-between;align-items:center;padding:1.25rem 5vw;border-bottom:2px solid var(--ink)}.logo{font:800 1.25rem system-ui,sans-serif;letter-spacing:.04em;text-transform:uppercase;text-decoration:none}.logo span{color:var(--accent)}nav{display:flex;flex-wrap:wrap;gap:.25rem 1.25rem}nav a{font:600 .95rem system-ui,sans-serif;text-decoration:none;white-space:nowrap}nav a:hover{color:var(--accent)}.hero{padding:7rem 5vw 6rem;background:var(--ink);color:var(--paper);text-align:center}.hero h1{font:800 clamp(2.5rem,7vw,5rem)/1.05 system-ui,sans-serif;max-width:14ch;margin:0 auto 1.5rem;letter-spacing:-.02em}.hero h1 em{color:#ff8a5c;font-style:normal}.hero p{font-size:1.25rem;max-width:36rem;margin:0 auto 2.5rem;opacity:.85}.btn{display:inline-block;background:var(--accent);color:#fff;padding:.9rem 2rem;font:700 1rem system-ui,sans-serif;text-decoration:none;border-radius:4px;border:0;cursor:pointer}.btn:hover{background:#b83a14}.btn:disabled{opacity:.6;cursor:wait}.btn.alt{background:transparent;color:var(--ink);border:2px solid var(--ink)}section{padding:5rem 5vw;max-width:1100px;margin:auto}h2{font:800 2rem system-ui,sans-serif;margin-bottom:2rem;letter-spacing:-.01em}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1.5rem}.card{background:#fff;border:2px solid var(--ink);padding:1.75rem;border-radius:6px}.card h3{font:700 1.2rem system-ui,sans-serif;margin-bottom:.5rem}.card .n{font:800 2.5rem system-ui,sans-serif;color:var(--accent)}.menu{background:var(--green);color:var(--paper);max-width:none}.menu .card{background:transparent;border-color:var(--paper)}.menu .card p{opacity:.85}dl dt{font:700 1.1rem system-ui,sans-serif;margin-top:1.5rem}dl dd{color:var(--muted)}.join{background:#fff;border-top:2px solid var(--ink);border-bottom:2px solid var(--ink);max-width:none}.narrow{max-width:560px;margin:auto}form{display:grid;gap:1rem}label{font:600 .9rem system-ui,sans-serif;display:grid;gap:.35rem}input,textarea{font:1rem system-ui,sans-serif;padding:.75rem;border:2px solid var(--ink);border-radius:4px;background:var(--paper);width:100%}input:focus,textarea:focus{outline:3px solid var(--accent);outline-offset:1px}.hp{position:absolute;left:-9999px}.msg{font:600 1rem system-ui,sans-serif;min-height:1.5rem}.msg.ok{color:var(--green)}.msg.err{color:#b00020}.hint{font:.85rem system-ui,sans-serif;color:var(--muted)}footer{padding:2.5rem 5vw;border-top:2px solid var(--ink);text-align:center;font:.9rem system-ui,sans-serif;color:var(--muted)}dl.me{display:grid;grid-template-columns:max-content 1fr;gap:.5rem 1.5rem;font-family:system-ui,sans-serif}dl.me dt{margin:0}header{flex-wrap:wrap;gap:.75rem 1.5rem}dl.me dd,.card{overflow-wrap:anywhere;min-width:0}@media(max-width:600px){dl.me{grid-template-columns:1fr;gap:.15rem}dl.me dd{margin-bottom:.9rem}.card{padding:1.25rem}}";
const NAV = '<header><a class="logo" href="/">Workers <span>Food</span> Club</a><nav><a href="/#how">How it works</a><a href="/#status">Where we are</a><a href="/#faq">FAQ</a><a href="/#join">Join</a><a class="pl" href="/prices">Price list</a><a id="authlink" href="/login">Log in</a></nav></header>';
const AUTHJS = "fetch('/api/me').then(r=>r.json()).then(j=>{if(j.user){var a=document.getElementById('authlink');a.textContent='My account';a.href='/account';if(!document.querySelector('a.pl')){var n=document.createElement('a');n.className='pl';n.href='/prices';n.textContent='Price list';a.parentNode.insertBefore(n,a)}}}).catch(()=>{});async function post(u,b){const r=await fetch(u,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b||{})});let j={};try{j=await r.json()}catch(e){}return{ok:r.ok,j}}function wire(id,url){const f=document.getElementById(id),m=f.querySelector('.msg');f.addEventListener('submit',async e=>{e.preventDefault();const b=f.querySelector('button');m.className='msg';m.textContent='';if(!f.reportValidity())return;b.disabled=true;try{const{ok,j}=await post(url,Object.fromEntries(new FormData(f)));if(ok){m.className='msg ok';m.textContent=j.message||'Done';if(j.redirect){location.href=j.redirect;return}}else{m.className='msg err';m.textContent=j.error||'Something went wrong.'}}catch(_){m.className='msg err';m.textContent='Network error. Please try again.'}try{if(window.turnstile)turnstile.reset()}catch(e){}b.disabled=false})}";
function page(title, body, js){return '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>'+title+'</title><meta name="description" content="Workers Food Club: a member-based food purchasing club for working households in Ghana, starting with government workers in Greater Accra."><style>'+CSS+'</style></head><body>'+NAV+body+'<footer>&copy; 2026 Workers Food Club. All rights reserved. &middot; <a href="/privacy">Privacy policy</a></footer><script>'+AUTHJS+(js||'')+'</script></body></html>'}
const esc = s => String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const HOME = page('Workers Food Club — Buying food together for working households',
'<div class="hero"><h1>Buying food together, for <em>working households.</em></h1><p>Workers Food Club is a member-based food purchasing club in Ghana. Members combine their buying and the club buys on their behalf. We are starting with government workers in Greater Accra.</p><a class="btn" href="#join">Register as a member</a></div>'+
'<section id="how"><h2>How it works</h2><div class="grid"><div class="card"><div class="n">1</div><h3>Register</h3><p>Create an account in a minute. You can log in straight away.</p></div><div class="card"><div class="n">2</div><h3>Order together</h3><p>Members place their food orders ahead of time, so the club buys what is already wanted.</p></div><div class="card"><div class="n">3</div><h3>Collect</h3><p>The club buys in bulk and members collect from a collection point near them.</p></div></div></section>'+
'<div class="menu"><section id="status"><h2>Where we are</h2><p>The club has not opened yet. We are registering members and planning the first collection point in Greater Accra. Prices, locations and start dates will appear here once they are confirmed.</p></section></div>'+
'<div class="join"><section id="join" style="max-width:none"><div class="narrow"><h2>Join the club</h2><form id="f" novalidate><label>Name<input name="name" required maxlength="100" autocomplete="name"></label><label>Email<input name="email" type="email" required maxlength="200" autocomplete="email"></label><label>Password<input name="password" type="password" required minlength="8" maxlength="200" autocomplete="new-password"></label><p class="hint">At least 8 characters. You will be logged in right away, and we will email you a link to confirm your address.</p><label>How many people in your household?<input name="party_size" type="number" min="1" max="20" value="1"></label><label>Anything we should know? (allergies, questions)<textarea name="notes" rows="3" maxlength="1000"></textarea></label><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">'+TSW+'<button class="btn" type="submit">Sign me up</button><p class="msg" role="status"></p><p class="hint">Already a member? <a href="/login">Log in</a></p></form></div></section></div>'+
'<section id="faq"><h2>Questions</h2><dl><dt>Who can join?</dt><dd>Registering is open to anyone. The first collection point will serve government workers in Greater Accra.</dd><dt>What does it cost?</dt><dd>Membership terms have not been set yet. Nothing is charged when you register.</dd><dt>When does it open?</dt><dd>No date has been set. This page will be updated when there is one.</dd></dl></section>',
"wire('f','/api/signup')");
const LOGIN = page('Log in — Workers Food Club','<section><div class="narrow"><h2>Log in</h2><form id="l" novalidate><label>Email<input name="email" type="email" required maxlength="200" autocomplete="email"></label><label>Password<input name="password" type="password" required maxlength="200" autocomplete="current-password"></label><button class="btn" type="submit">Log in</button><p class="msg" role="status"></p><p class="hint"><a href="/forgot">Forgot your password?</a> &middot; New here? <a href="/#join">Join the club</a></p></form></div></section>',"wire('l','/api/login')");
const FORGOT = page('Reset your password — Workers Food Club','<section><div class="narrow"><h2>Reset your password</h2><form id="fg" novalidate><p class="hint">Enter your email and we will send you a link to choose a new password.</p><label>Email<input name="email" type="email" required maxlength="200" autocomplete="email"></label>'+TSW+'<button class="btn" type="submit">Send reset link</button><p class="msg" role="status"></p></form></div></section>',"wire('fg','/api/forgot')");
function resetPage(token){return page('Choose a new password — Workers Food Club','<section><div class="narrow"><h2>Choose a new password</h2><form id="rs" novalidate><input type="hidden" name="token" value="'+esc(token)+'"><label>New password<input name="password" type="password" required minlength="8" maxlength="200" autocomplete="new-password"></label><button class="btn" type="submit">Save password</button><p class="msg" role="status"></p></form></div></section>',"wire('rs','/api/reset')")}
const PRIVACY = page('Privacy policy \u2014 Workers Food Club', '<section><div class="narrow"><h2>Privacy policy</h2><p class="hint">Last updated 26 December 2026</p>'
+'<h3>Who we are</h3><p>Workers Food Club runs this website. The club has not opened yet. To reach us about your data, email <a href="mailto:hello@workersfoodclub.com">hello@workersfoodclub.com</a>.</p>'
+'<h3>What we collect</h3><ul>'
+'<li><strong>When you register:</strong> your name, email address, household size, an optional note, and a password. We store the password only as a salted hash, never in readable form.</li>'
+'<li><strong>When you use your account:</strong> a login session cookie, and a count of failed login attempts so we can lock an account after repeated failures.</li>'
+'<li><strong>When you vote on the price list:</strong> members vote as their account. Visitors get a random identifier cookie named <code>vid</code>, kept for one year and stored on our side only as a hash. We also store a shortened hash of your network address with each vote, to cap votes per network per day.</li>'
+'<li><strong>Technical logs:</strong> our hosting provider records requests to the site (such as time, page and response status) for security and troubleshooting. Query strings are redacted because verification and reset links carry a secret.</li></ul>'
+'<h3>Why we use it</h3><p>To create and secure your account, send the verification and password reset emails you ask for, show opening details on your account page once they are set, and show vote counts on the price list. We do not sell your data, and we do not use it for advertising.</p>'
+'<h3>Who can see it</h3><p>Club administrators can see members\u2019 names, email addresses and registration details. Visitors and other members cannot. Vote counts are shown without names.</p>'
+'<h3>Services we use</h3><p>The site runs on Cloudflare, which hosts the code, stores our database and item photos, sends our emails and runs the Turnstile spam check on the sign-up and forgot-password forms. Turnstile checks the browser and may process your network address. Cloudflare may process data outside Ghana.</p>'
+'<h3>Cookies</h3><p>We use only two cookies: <code>session</code> keeps you logged in, and <code>vid</code> remembers a visitor\u2019s votes. We do not use advertising or analytics cookies.</p>'
+'<h3>How long we keep it</h3><p>Account details are kept while your account exists. Login sessions expire automatically, as do verification and reset links. Votes are kept until the item is removed or you take your vote back.</p>'
+'<h3>Your rights</h3><p>You can ask us to show you the data we hold about you, correct it, or delete your account and the data with it. You can delete your account yourself with the Delete my account button on your account page; that removes your details and your votes. To see or correct your data, email us from the address on your account. Ghana\u2019s Data Protection Act, 2012 (Act 843) also lets you complain to the Data Protection Commission.</p>'
+'<h3>Changes</h3><p>If we change how we use your data, we will update this page and its date.</p>'
+'<p style="margin-top:1.5rem"><a href="/">Back to the home page</a></p></div></section>');
const notice = (t,m) => page(t,'<section><div class="narrow"><h2>'+t+'</h2><p>'+m+'</p><p style="margin-top:1.5rem"><a class="btn" href="/account">Go to my account</a></p></div></section>');
function account(u, mailFailed){
  const banner = u.email_verified ? '' : '<div class="card" style="margin-bottom:1.5rem;border-color:#d9481c"><strong>Please verify your email.</strong><p class="hint" style="margin:.5rem 0 1rem">'+(mailFailed ? 'We could not send an email to '+esc(u.email)+'. Press the button below to try again.' : 'We sent a link to '+esc(u.email)+'. It may take a minute to arrive; check your spam folder too.')+'</p><button class="btn alt" id="rv">Resend the email</button><p class="msg" id="rvm" role="status"></p></div>';
  const js = "document.getElementById('out').onclick=async()=>{await post('/api/logout');location.href='/'};var del=document.getElementById('del');if(del)del.onclick=async()=>{const pw=document.getElementById('delpw').value;const dm=document.getElementById('delm');if(!pw){dm.className='msg err';dm.textContent='Enter your password to confirm.';return}if(!confirm('Delete your account permanently? This cannot be undone.'))return;del.disabled=true;const{ok,j}=await post('/api/account/delete',{password:pw});if(ok)location.href='/';else{del.disabled=false;dm.className='msg err';dm.textContent=j.error||'Something went wrong.'}};var rv=document.getElementById('rv');if(rv)rv.onclick=async()=>{rv.disabled=true;const{ok,j}=await post('/api/resend-verification');const m=document.getElementById('rvm');m.className='msg '+(ok?'ok':'err');m.textContent=ok?j.message:(j.error||'Something went wrong.');setTimeout(()=>{rv.disabled=false},5000)}";
  return page('My account — Workers Food Club','<section><div class="narrow"><h2>Welcome, '+esc(u.name)+'</h2>'+banner+'<div class="card"><dl class="me"><dt>Email</dt><dd>'+esc(u.email)+(u.email_verified?' (verified)':' (not verified)')+'</dd><dt>Household size</dt><dd>'+esc(u.party_size)+'</dd><dt>Notes</dt><dd>'+(esc(u.notes)||'None')+'</dd><dt>Member since</dt><dd>'+esc(String(u.created_at).slice(0,10))+'</dd></dl></div><p style="margin:1.5rem 0"><a class="btn" href="/prices">View the price list</a></p><p style="margin:1.5rem 0"><button class="btn alt" id="out">Log out</button></p><details style="margin:1.5rem 0"><summary>Delete my account</summary><p class="hint" style="margin:.7rem 0">This permanently removes your details and your votes. It cannot be undone. Enter your password to confirm.</p><input type="password" id="delpw" autocomplete="current-password" aria-label="Password" style="font:inherit;padding:.5rem;border:2px solid var(--ink);max-width:100%"> <button class="btn alt" id="del" type="button">Delete my account</button><p class="msg" id="delm" role="status"></p></details><p class="hint">You are registered. Opening details will appear on this page once they are set.</p></div></section>',js)}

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
function memberNav(h){return h.replace('<a id="authlink" href="/login">Log in</a>','<a id="authlink" href="/account">My account</a>')}
function noJoin(h){return h.replace('<a href="/#join">Join</a>','')}
function memberHome(h){h=noJoin(h).replace('<a class="btn" href="#join">Register as a member</a>','<a class="btn" href="/account">My account</a>');const a=h.indexOf('<div class="join">'),b=h.indexOf('<section id="faq">');return a>0&&b>a?h.slice(0,a)+h.slice(b):h}
async function currentUser(req, env){ const t = getToken(req); if(!t) return null; return await env.DB.prepare('SELECT u.id,u.name,u.email,u.party_size,u.notes,u.created_at,u.email_verified,u.is_admin FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').bind(await sha(t), Date.now()).first(); }
async function startSession(env, userId){ const token = rndToken(); await env.DB.prepare('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (?,?,?)').bind(await sha(token), userId, Date.now()+SESSION_MS).run(); env.DB.prepare('DELETE FROM sessions WHERE expires_at<?').bind(Date.now()).run().catch(()=>{}); return cookie(token, SESSION_MS/1000); }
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
  const body = '<section><h2>Price list</h2>'+TBL+(items.length ? '<div class="wrap"><table><thead><tr><th>Item</th><th>Retail benchmark (GH\u20b5)</th>'+(isMember ? '<th>Member price (GH\u20b5)</th><th>Below benchmark</th>' : '')+'</tr></thead><tbody>'+rows+'</tbody></table></div><p class="hint" style="margin-top:1rem">Prices are in Ghana cedis (GH\u20b5). '+(isMember ? 'The retail benchmark is the price the member price is compared against.' : 'The retail benchmark is the typical shop price. Member prices are shown to logged-in members only. <a href="/login">Log in</a> or <a href="/#join">register</a> to see them.')+' Press \u25b2 to vote an item up; press again to take your vote back. <a href="'+(byVotes?'/prices':'/prices?sort=votes')+'">'+(byVotes?'Default order':'Sort by votes')+'</a></p><p class="msg" id="vm" role="status"></p>' : '<p>The price list has not been published yet.</p>')+(isAdmin ? '<p style="margin-top:1.5rem"><a class="btn alt" href="/admin/items">Manage items</a> <a class="btn alt" href="/admin/members">Manage members</a></p>' : '')+'</section>';
  const js = "document.querySelectorAll('button.vote').forEach(b=>b.onclick=async()=>{const m=document.getElementById('vm');b.disabled=true;const{ok,j}=await post('/api/items/vote',{id:b.dataset.id});b.disabled=false;if(ok){b.classList.toggle('on',j.voted);b.setAttribute('aria-pressed',j.voted?'true':'false');b.querySelector('span').textContent=j.count;m.className='msg';m.textContent=''}else{m.className='msg err';m.textContent=j.error||'Something went wrong.'}});";
  return page('Price list \u2014 Workers Food Club', body, js);
}
function membersPage(users, me){
  const rows = users.map(u => '<tr data-id="'+u.id+'"><td data-l="Name">'+esc(u.name)+(u.id===me?' <small>(you)</small>':'')+'</td><td data-l="Email">'+esc(u.email)+(u.email_verified?'':' <small>(not verified)</small>')+'</td><td data-l="Joined">'+esc(String(u.created_at).slice(0,10))+'</td><td data-l="Role">'+(u.is_admin?'Admin':'Member')+'</td><td>'+(u.id===me ? '' : (u.is_admin ? '<button class="btn alt role" data-to="0" type="button">Remove admin</button>' : (u.email_verified ? '<button class="btn alt role" data-to="1" type="button">Make admin</button>' : '<small>Email must be verified first</small>')))+'</td></tr>').join('');
  const body = '<section><h2>Members</h2>'+TBL+ADMCSS+'<p class="hint">Admins can edit the price list and manage roles. Only members with a verified email can be made admin. You cannot change your own role; ask another admin.</p><p class="msg" id="am" role="status"></p><div class="wrap adm"><table><thead><tr><th>Name</th><th>Email</th><th>Joined</th><th>Role</th><th></th></tr></thead><tbody>'+rows+'</tbody></table></div><p style="margin-top:1.5rem"><a href="/admin/items">Manage items</a> &middot; <a href="/prices">Price list</a></p></section>';
  const js = "document.querySelectorAll('button.role').forEach(b=>b.onclick=async()=>{const tr=b.closest('tr'),m=document.getElementById('am'),to=b.dataset.to==='1';if(!confirm((to?'Make ':'Remove admin from ')+tr.children[0].textContent.replace(' (you)','')+(to?' an admin?':'?')))return;b.disabled=true;const{ok,j}=await post('/api/members/role',{id:tr.dataset.id,admin:to});if(ok)location.reload();else{b.disabled=false;m.className='msg err';m.textContent=j.error||'Something went wrong.'}});";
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

export default { async fetch(request, env, ctx) {
  const url = new URL(request.url), p = url.pathname;
  if (url.hostname === 'www.workersfoodclub.com') { url.hostname = 'workersfoodclub.com'; return Response.redirect(url.toString(), 301); }
  if (request.method === 'GET') {
    if (p === '/') { const u = await currentUser(request, env); return HTMLR(u ? memberNav(memberHome(HOME)) : HOME); }
    if (p === '/privacy') return HTMLR(PRIVACY);
    if (p === '/login') { return (await currentUser(request, env)) ? Response.redirect(url.origin+'/account', 302) : HTMLR(LOGIN); }
    if (p === '/forgot') return HTMLR(FORGOT);
    if (p === '/reset') { const t = url.searchParams.get('token')||''; return (await findToken(env, t, 'reset')) ? HTMLR(resetPage(t)) : HTMLR(page('Link expired — Workers Food Club','<section><div class="narrow"><h2>That link has expired</h2><p>Reset links work once and expire after an hour.</p><p style="margin-top:1.5rem"><a class="btn" href="/forgot">Get a new link</a></p></div></section>'), 400); }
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
      const h = pricesPage(results, !!(u && u.is_admin), byVotes, !!u);
      return HTMLR(u ? memberNav(noJoin(h)) : h);
    }
    if (p === '/admin/members') { const u = await currentUser(request, env); if (u && u.is_admin) { const {results} = await env.DB.prepare('SELECT id,name,email,email_verified,is_admin,created_at FROM users ORDER BY is_admin DESC, created_at DESC LIMIT 500').all(); return HTMLR(memberNav(membersPage(results, u.id))); } }
    if (p === '/admin/items.csv') {
      const u = await currentUser(request, env);
      if (u && u.is_admin) {
        const {results} = await env.DB.prepare('SELECT i.id,i.name,i.unit,i.benchmark_pesewas,i.member_pesewas,i.available,i.sort,(SELECT COUNT(*) FROM votes v WHERE v.item_id=i.id) AS votes FROM items i ORDER BY i.sort, i.name').all();
        const cell = v => { let s = v==null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'"+s; return /[",\r\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; };
        const rows = [['id','name','unit','retail_benchmark_ghs','member_price_ghs','listed','sort','votes']].concat(results.map(i => [i.id, i.name, i.unit, i.benchmark_pesewas==null?'':num(i.benchmark_pesewas), i.member_pesewas==null?'':num(i.member_pesewas), i.available?'yes':'no', i.sort, i.votes]));
        console.log('price list export by user '+u.id);
        return new Response('\ufeff'+rows.map(r => r.map(cell).join(',')).join('\r\n')+'\r\n', {headers:{'content-type':'text/csv;charset=utf-8','content-disposition':'attachment; filename="price-list-'+new Date().toISOString().slice(0,10)+'.csv"','cache-control':'no-store','x-content-type-options':'nosniff'}});
      }
    }
    if (p === '/admin/items') { const u = await currentUser(request, env); if (u && u.is_admin) { const {results} = await env.DB.prepare('SELECT * FROM items ORDER BY sort, name').all(); return HTMLR(memberNav(adminPage(results))); } }
    { const m = p.match(/^\/img\/(\d+)$/); if (m) {
      const u = await currentUser(request, env); const nf = () => new Response('Not found', {status:404});
      const row = await env.DB.prepare('SELECT available FROM items WHERE id=? AND image_v>0').bind(parseInt(m[1],10)).first();
      if (!row || (!row.available && !(u && u.is_admin))) return nf();
      const obj = await env.IMAGES.get('items/'+m[1]); if (!obj) return nf();
      return new Response(obj.body, {headers:{'content-type':(obj.httpMetadata && obj.httpMetadata.contentType) || 'application/octet-stream', 'cache-control':'private, max-age=86400', 'x-content-type-options':'nosniff', 'content-security-policy':"default-src 'none'"}});
    } }
    if (p === '/api/me') { const u = await currentUser(request, env); return J({user: u ? {name:u.name} : null}); }
    return HTMLR(page('Not found — Workers Food Club','<section><div class="narrow"><h2>Page not found</h2><p><a href="/">Back to the home page</a></p></div></section>'), 404);
  }
  if (request.method === 'POST' && p.startsWith('/api/')) {
    const origin = request.headers.get('origin');
    if (origin !== ORIGIN) return J({error:'Forbidden'}, 403);
    const limiter = {'/api/signup':env.RL_SIGNUP, '/api/forgot':env.RL_FORGOT, '/api/resend-verification':env.RL_FORGOT, '/api/login':env.RL_LOGIN, '/api/items/vote':env.RL_LOGIN, '/api/account/delete':env.RL_LOGIN}[p];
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
      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);
      const iid = parseInt(url.searchParams.get('id'),10)||0;
      if (!(await env.DB.prepare('SELECT id FROM items WHERE id=?').bind(iid).first())) return J({error:'Item not found.'}, 404);
      if (url.searchParams.get('remove')) { await env.IMAGES.delete('items/'+iid); await env.DB.prepare('UPDATE items SET image_v=0 WHERE id=?').bind(iid).run(); return J({message:'Removed'}); }
      const buf = await request.arrayBuffer();
      if (buf.byteLength === 0 || buf.byteLength > 700000) return J({error:'Image is too large. Please use one under 700 KB.'}, 413);
      const b = new Uint8Array(buf); let type = null;
      if (b[0]===0xFF && b[1]===0xD8 && b[2]===0xFF) type = 'image/jpeg';
      else if (b[0]===0x89 && b[1]===0x50 && b[2]===0x4E && b[3]===0x47) type = 'image/png';
      else if (b[0]===0x52 && b[1]===0x49 && b[2]===0x46 && b[3]===0x46 && b[8]===0x57 && b[9]===0x45 && b[10]===0x42 && b[11]===0x50) type = 'image/webp';
      if (!type) return J({error:'Please upload a JPEG, PNG or WebP image.'}, 400);
      await env.IMAGES.put('items/'+iid, buf, {httpMetadata:{contentType:type}}); await env.DB.prepare('UPDATE items SET image_v=image_v+1 WHERE id=?').bind(iid).run();
      return J({message:'Photo saved'});
    }
    let d; try { d = await request.json(); } catch { return J({error:'Invalid request.'}, 400); }
    if (p === '/api/signup' || p === '/api/forgot') { if (!(await verifyTurnstile(env, String(d['cf-turnstile-response']||''), request.headers.get('cf-connecting-ip')))) return J({error:'Please complete the verification check and try again.'}, 400); }
    if (p === '/api/members/role') {
      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);
      const tid = parseInt(d.id,10)||0, want = d.admin ? 1 : 0;
      if (tid === au.id) return J({error:'You cannot change your own role. Ask another admin.'}, 400);
      const t = await env.DB.prepare('SELECT id,email_verified,is_admin FROM users WHERE id=?').bind(tid).first();
      if (!t) return J({error:'Member not found.'}, 404);
      if (want && !t.email_verified) return J({error:'That member has not verified their email yet.'}, 400);
      await env.DB.prepare('UPDATE users SET is_admin=? WHERE id=?').bind(want, tid).run();
      console.log('role change by user '+au.id+' on user '+tid+' to admin='+want);
      return J({message:'Updated'});
    }
    if (p === '/api/items/import') {
      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);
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
      await env.DB.batch(stmts); console.log('price list import by user '+au.id+': '+updated+' updated, '+created+' created');
      return J({created, updated});
    }
    if (p === '/api/items/save' || p === '/api/items/delete') {
      const au = await currentUser(request, env); if (!au || !au.is_admin) return J({error:'Forbidden'}, 403);
      const iid = parseInt(d.id,10)||0;
      if (p === '/api/items/delete') { await env.IMAGES.delete('items/'+iid); await env.DB.batch([env.DB.prepare('DELETE FROM votes WHERE item_id=?').bind(iid), env.DB.prepare('DELETE FROM items WHERE id=?').bind(iid)]); return J({message:'Deleted'}); }
      const iname = String(d.name||'').trim().slice(0,100), iunit = String(d.unit||'').trim().slice(0,30), ib = toPes(d.benchmark), im = toPes(d.member), isort = parseInt(d.sort,10)||0, iav = d.available ? 1 : 0;
      if (!iname) return J({error:'Item name is required.'}, 400);
      if (Number.isNaN(ib) || Number.isNaN(im)) return J({error:'Prices must be numbers such as 12.50.'}, 400);
      if (iid) await env.DB.prepare('UPDATE items SET name=?,unit=?,benchmark_pesewas=?,member_pesewas=?,sort=?,available=? WHERE id=?').bind(iname,iunit,ib,im,isort,iav,iid).run();
      else await env.DB.prepare('INSERT INTO items (name,unit,benchmark_pesewas,member_pesewas,sort,available) VALUES (?,?,?,?,?,?)').bind(iname,iunit,ib,im,isort,iav).run();
      return J({message:'Saved'});
    }
    if (p === '/api/account/delete') {
      const u = await currentUser(request, env); if (!u) return J({error:'Please log in.'}, 401);
      const pw = String(d.password||'').slice(0,200);
      const row = await env.DB.prepare('SELECT pw_hash,pw_salt FROM users WHERE id=?').bind(u.id).first();
      if (!row || !same(await hashPw(pw, unb64(row.pw_salt)), row.pw_hash)) return J({error:'Incorrect password.'}, 403);
      if (u.is_admin) { const c = await env.DB.prepare('SELECT COUNT(*) n FROM users WHERE is_admin=1 AND id<>?').bind(u.id).first(); if (!c || !c.n) return J({error:'You are the only admin. Make another member an admin first.'}, 400); }
      await env.DB.batch([env.DB.prepare('DELETE FROM votes WHERE voter=?').bind('u:'+u.id), env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(u.id), env.DB.prepare('DELETE FROM tokens WHERE user_id=?').bind(u.id), env.DB.prepare('DELETE FROM users WHERE id=?').bind(u.id)]);
      console.log('account deleted: user '+u.id);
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
      return J({message: failed ? 'Welcome to the club! We could not send the confirmation email yet. Use Resend on your account page.' : 'Welcome to the club! Check your email to confirm your address.', redirect: failed ? '/account?mail=failed' : '/account'}, 200, {'set-cookie': await startSession(env, id)});
    }
    if (p === '/api/login') {
      const email = String(d.email||'').trim().toLowerCase().slice(0,200), pw = String(d.password||'').slice(0,200);
      const u = await env.DB.prepare('SELECT id,pw_hash,pw_salt,failed_attempts,locked_until FROM users WHERE email=?').bind(email).first();
      if (!u) { await hashPw(pw, DUMMY_SALT); return J({error:'Incorrect email or password.'}, 401); }
      if (u.locked_until > Date.now()) return J({error:'Too many attempts. Please try again in 15 minutes.'}, 429);
      const ok = same(await hashPw(pw, unb64(u.pw_salt)), u.pw_hash);
      if (!ok) { const n = u.failed_attempts+1; if (n >= MAX_FAILS) await env.DB.prepare('UPDATE users SET failed_attempts=0, locked_until=? WHERE id=?').bind(Date.now()+LOCK_MS, u.id).run(); else await env.DB.prepare('UPDATE users SET failed_attempts=? WHERE id=?').bind(n, u.id).run(); return J({error:'Incorrect email or password.'}, 401); }
      await env.DB.prepare('UPDATE users SET failed_attempts=0, locked_until=0 WHERE id=?').bind(u.id).run();
      return J({message:'Logged in', redirect:'/account'}, 200, {'set-cookie': await startSession(env, u.id)});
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
        const u = await env.DB.prepare('SELECT id,name,email FROM users WHERE email=?').bind(email).first();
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
} };
