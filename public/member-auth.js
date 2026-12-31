(() => {
  const upstream = window.fetch.bind(window);
  const protectedPaths = new Set(['/api/member-orders', '/api/member-notifications', '/api/commit-sandbox', '/api/pay-sandbox', '/api/accept-fulfillment', '/api/fulfillment-release-code', '/api/offer-intent', '/api/club-session']);
  const remediationPaths = new Set(['/api/membership-status']);
  let token = null;
  let memberAccess = false;
  let status = null;
  // The club (account pages) session is a second representation of the same member session. This module owns both:
  //   club: none | pending | ok | review | restricted | denied | unavailable | unmounted
  let club = 'none', clubHint = false, notice = null, generation = 0, inflight = null, retries = 0, retryTimer = null, bridgeCtl = null, queue = Promise.resolve(), lastReconcile = 0, reconcileOwed = false;
  const el = id => document.getElementById(id);
  let verificationAttempt = 0;
  // An asynchronous answer owns only the identity that sent it, never whatever identity is current when it arrives.
  const current = (gen, sent) => generation === gen && token === sent;
  function pathOf(input) { try { const u = typeof input === 'string' ? new URL(input, location.origin) : input instanceof Request ? new URL(input.url) : null; return u?.origin === location.origin ? u.pathname : ''; } catch { return ''; } }
  window.fetch = (input, init = {}) => {
    const path = pathOf(input);
    if (!(token && ((memberAccess && protectedPaths.has(path)) || remediationPaths.has(path)))) return upstream(input, init);
    const sent = token, gen = generation, headers = new Headers(init.headers || {}); headers.set('Authorization', `Bearer ${sent}`);
    return upstream(input, { ...init, headers }).then(async response => { if (response.status === 401 && current(gen, sent) && path !== '/api/club-session' && await sessionInvalid(response, sent) && current(gen, sent)) sessionEnded(); return response; });
  };
  // A 401 from an endpoint is not by itself the end of the member session: an endpoint can refuse this credential type, or a gateway can answer 401. The session ends only when the
  // server says so about the session (MEMBER_SESSION_INVALID / MEMBER_SESSION_EXPIRED), or, for any other 401, when the authoritative session check (/api/membership-status) says so.
  // Anything else leaves the session as it is; the refused request itself still fails closed for its caller.
  const SESSION_CODES = new Set(['MEMBER_SESSION_INVALID', 'MEMBER_SESSION_EXPIRED']);
  async function sessionInvalid(response, sent, outer) {
    const body = await response.clone().json().catch(() => null);
    if (SESSION_CODES.has(body?.error)) return true;
    try { return await bounded(async signal => { const r = await upstream('/api/membership-status', { headers: { Accept: 'application/json', Authorization: `Bearer ${sent}` }, cache: 'no-store', signal }); const b = r.status === 401 ? await r.json().catch(() => null) : null; return r.status === 401 && SESSION_CODES.has(b?.error); }, outer); } catch { return false; }
  }
  // The browser applies Set-Cookie when a response's headers arrive, whether or not this script still wants the result, and aborting a request does not prove the server or the
  // cookie jar stopped. So no response can be trusted to be harmless, and the cookie jar is treated as shared state that only ONE request at a time may change:
  // every request that can set or clear the club cookie (open, end, drop) runs through this queue, a request that is superseded is aborted, and whatever cleanup it needs is
  // queued BEHIND it. Cleanup names the member session it is for (Bearer), so it can never end another account's session even if the cookie jar holds one.
  function exclusive(task) { const run = queue.then(task, task); queue = run.then(() => {}, () => {}); return run; }
  function abortBridge() { try { bridgeCtl?.abort(); } catch { /* already settled */ } bridgeCtl = null; }
  // Ends the club sessions opened by one specific member session, and that member session. The server clears the cookie only when the cookie was that session's.
  // Ending is asynchronous by design: the page stops acting as the old account at once (its credential is dropped from the request path), and the server-side end follows. That end is
  // never silently lost: a failed or interrupted request is retried a bounded number of times, the outcome is visible in document.body.dataset.sessionEnd (pending | retrying | done | failed),
  // and after the last attempt the page says so and offers one explicit retry. The credential kept for this is held only in this queue; it is attached to no request except the end request
  // that names it, and it is dropped as soon as the server confirms (or says it is already gone).
  // Every request that can change the club cookie is bounded: it is abandoned after REQUEST_TIMEOUT_MS (or sooner when it is superseded), so a request that never answers cannot hold the queue
  // forever. The whole budget is declared in FoodClubAuth.budget and documented in docs/consolidation/SESSION_TRANSITIONS.md; tests derive their deadlines from it.
  const REQUEST_TIMEOUT_MS = 8000, RETRY_DELAY_MS = 1500, SLACK_MS = 2000;
  async function bounded(work, outer) {
    const ctl = new AbortController(), stop = () => ctl.abort(), timer = setTimeout(stop, REQUEST_TIMEOUT_MS);
    if (outer) { if (outer.aborted) ctl.abort(); else outer.addEventListener('abort', stop, { once: true }); }
    try { return await work(ctl.signal); } finally { clearTimeout(timer); outer?.removeEventListener('abort', stop); }
  }
  const ending = new Map(), END_DELAYS = [500, 1500, 4000];
  const END_FAILED = 'Your previous session could not be confirmed as ended on the server. It ends on its own at its expiry time; you can try ending it now.';
  const endExhausted = () => [...ending.values()].some(e => e.tries > END_DELAYS.length);
  // What counts as "the server ended it": only the server's own explicit answer, 200 with {"ok":true}. The end endpoints are idempotent and answer 200 for a live, an already-ended and an unknown
  // credential alike, so they never need 401 or 404 to say "gone". A 401, 403 or 404 here comes from a gateway, a proxy or an unrelated authentication layer and proves nothing about the session;
  // it is retried and, if it persists, reported as a failure. The one exception is a platform that does not mount the club route (404/405 for that path): the member session is then ended through
  // its own endpoint, and only that endpoint's explicit answer confirms it.
  async function endConfirmed(bearer) {
    const call = path => bounded(async signal => {
      const r = await upstream(path, { method: 'POST', headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store', keepalive: true, signal });
      const b = r.ok ? await r.json().catch(() => null) : null; return { status: r.status, confirmed: r.ok && b?.ok === true };
    });
    const first = await call('/api/club-session-end');
    if (first.confirmed) return true;
    if (first.status === 404 || first.status === 405) return (await call('/api/member-session-end')).confirmed;
    return false;
  }
  // One end per credential at a time: a timer, an explicit retry and a second click all join the attempt that is already queued or in flight instead of adding another request.
  function endClubFor(bearer) { if (!bearer) return Promise.resolve(); if (!ending.has(bearer)) ending.set(bearer, { tries: 0, timer: null, busy: null }); return attemptEnd(bearer); }
  function attemptEnd(bearer) {
    const entry = ending.get(bearer); if (!entry) return Promise.resolve();
    if (entry.busy) return entry.busy;
    clearTimeout(entry.timer); entry.tries += 1; document.body.dataset.sessionEnd = entry.tries === 1 ? 'pending' : 'retrying';
    entry.busy = exclusive(async () => {
      let confirmed = false;
      try { confirmed = await endConfirmed(bearer); } catch { confirmed = false; }
      if (confirmed) { ending.delete(bearer); document.body.dataset.sessionEnd = endExhausted() ? 'failed' : ending.size ? 'retrying' : 'done'; if (!endExhausted() && notice === END_FAILED) notice = null; render(); return; }
      if (entry.tries <= END_DELAYS.length) { entry.timer = setTimeout(() => attemptEnd(bearer), END_DELAYS[entry.tries - 1]); return; }
      document.body.dataset.sessionEnd = 'failed'; if (!token) notice = END_FAILED; render();
    }).finally(() => { entry.busy = null; });
    return entry.busy;
  }
  function retryEnds() { for (const [bearer, entry] of ending) { if (entry.tries > END_DELAYS.length && !entry.busy) { entry.tries = 0; attemptEnd(bearer); } } }
  // The server no longer accepts this member session (expired, revoked, signed out elsewhere): the page must not keep showing a signed-in state.
  function sessionEnded() { const ended = token; generation += 1; reconcileOwed = false; abortBridge(); inflight = null; token = null; memberAccess = false; status = null; club = 'none'; notice = 'Your session has ended. Sign in again to continue.'; if (ended) endClubFor(ended); emit(); render(); }
  function emit() {
    const authenticated = Boolean(token);
    if (authenticated) delete document.body.dataset.identityChange;
    document.body.dataset.authState = authenticated ? 'verified' : 'anonymous';
    document.body.dataset.memberAccess = memberAccess ? 'enabled' : 'disabled'; document.body.dataset.clubSession = club;
    window.dispatchEvent(new CustomEvent('foodclub:auth-state', { detail: { identityVerified: authenticated, memberAccessAvailable: memberAccess, clubSession: club, clubSignedIn: club === 'ok' || (clubHint && !authenticated), operatorAccessAvailable: false, superUserAccessAvailable: false, accessState: status?.accessState || null, route: status?.route || null, invoice: status?.invoice || null, authenticationMethod: authenticated ? 'WFC_MEMBER_SESSION' : null } }));
    const label = el('auth-chip-label'), chip = el('auth-chip');
    if (label) label.textContent = memberAccess ? 'Member account' : authenticated ? 'Membership payment required' : clubHint ? 'Account signed in' : notice ? 'Signed out · sign in again' : 'Member sign in';
    if (chip) chip.className = authenticated || clubHint ? 'auth-chip signed-in' : 'auth-chip';
  }
  function close() { const modal = el('auth-modal'); if (modal) modal.hidden = true; document.querySelectorAll('.app-shell').forEach(node => { node.inert = false; }); }
  function open() { const modal = el('auth-modal'); if (!modal) return; modal.hidden = false; document.querySelectorAll('.app-shell').forEach(node => { node.inert = true; }); render(); }
  async function signOut() {
    const ended = token; generation += 1; reconcileOwed = false; abortBridge(); inflight = null; clearTimeout(retryTimer); retries = 0;
    const gen = generation; token = null; memberAccess = false; status = null; club = 'none'; clubHint = false; notice = null; emit(); render();
    // one sign-out, both representations: the club cookie and the canonical member session. Each call is idempotent and tolerates the other already being gone.
    const headers = ended ? { Authorization: `Bearer ${ended}` } : {}; let failed = false;
    // queued behind any open request, so a Set-Cookie that request already caused is cleared by this one rather than left behind
    // the club end is confirmed by 200 {ok:true}; 404 only says this platform has no club route. The member-session end is confirmed by 200 {ok:true} alone: with a credential it never answers 401 or 404.
    await exclusive(async () => { try { await bounded(async signal => { const r = await upstream('/api/club-session-end', { method: 'POST', headers, credentials: 'same-origin', cache: 'no-store', signal }); const b = r.ok ? await r.json().catch(() => null) : null; if (!(r.ok && b?.ok === true) && r.status !== 404) failed = true; }); } catch { failed = true; } });
    if (ended) { try { await bounded(async signal => { const r = await upstream('/api/member-session-end', { method: 'POST', headers, cache: 'no-store', signal }); const b = r.ok ? await r.json().catch(() => null) : null; if (!(r.ok && b?.ok === true)) failed = true; }); } catch { failed = true; } }
    announce();
    if (failed && current(gen, null)) { notice = 'You are signed out on this device, but the server could not confirm it. Your session ends on its own at its expiry time.'; render(); }
  }
  const CLUB_NOTES = { review: 'A club account with your details needs a staff check before it can be linked. Your membership is not affected.', restricted: 'Your account pages open once your membership is active.', denied: 'Your club account is disabled. Contact support.', unavailable: 'We could not open your account pages. Your member session is fine; try again.', unmounted: 'Account pages are not available yet.' };
  function classify(status, error) {
    if (status === 200) return 'ok'; if (status === 401) return SESSION_CODES.has(error) ? 'expired' : 'unavailable'; if (status === 409) return 'review';
    if (status === 403) return error === 'MEMBERSHIP_NOT_ACTIVE' ? 'restricted' : error === 'CLUB_ACCOUNT_DISABLED' ? 'denied' : 'unavailable';
    if (status === 404 || status === 405) return 'unmounted'; return 'unavailable';
  }
  // Opens the club session and proves it. Runs inside the queue. A browser profile has ONE club cookie and so one active member identity. Success is reported only when the server
  // says the cookie this browser now holds belongs to THIS member session (/api/club-session-check). If it does not, another account's response or another tab won the cookie:
  // that is an identity change, reported as 'conflict', and this page does not fight for the cookie (no second attempt).
  async function openClub(sent, signal) {
    if (signal.aborted) return 'unavailable';
    const opened = await bounded(async sig => { const r = await upstream('/api/club-session', { method: 'POST', headers: { Authorization: `Bearer ${sent}`, Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store', signal: sig }); const b = await r.json().catch(() => null); return classify(r.status, b?.error); }, signal);
    if (opened !== 'ok') return opened;
    if (signal.aborted) return 'unavailable';
    return bounded(async sig => {
      const c = await upstream('/api/club-session-check', { method: 'POST', headers: { Authorization: `Bearer ${sent}`, Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store', signal: sig });
      if (c.status === 401) return await sessionInvalid(c, sent, sig) ? 'expired' : 'unavailable';
      const verdict = c.ok ? await c.json().catch(() => null) : null;
      if (verdict?.ok === true && verdict.bound === true) return 'ok';
      return verdict?.ok === true ? 'conflict' : 'unavailable';
    }, signal);
  }
  // The single, awaited, idempotent owner of POST /api/club-session. check() calls it once member access is confirmed; concurrent callers share one request.
  function bridge() {
    if (!token || !memberAccess) return Promise.resolve(club);
    if (club === 'ok') return Promise.resolve(club);
    if (inflight) return inflight;
    const gen = generation, sent = token, ctl = new AbortController(); bridgeCtl = ctl; club = 'pending'; lastReconcile = Date.now(); emit();
    const run = exclusive(async () => {
      let outcome = 'unavailable';
      try { outcome = await openClub(sent, ctl.signal); } catch { outcome = 'unavailable'; }
      // Signed out or switched account meanwhile: this result belongs to nobody, and whoever superseded it queued the cleanup for it.
      if (gen !== generation) return club;
      if (outcome === 'expired') { sessionEnded(); return club; }
      if (outcome === 'conflict') { identityChanged('other'); return club; }
      club = outcome; if (outcome === 'ok') announce();
      if (outcome === 'unavailable' && retries < 1) { retries += 1; retryTimer = setTimeout(() => { if (club === 'unavailable') retryClub(); }, RETRY_DELAY_MS); }
      emit(); render();
      // A change announced (or a focus) while this open was still pending could not be checked then, and what this open just proved may predate it: ask the server once more, now.
      if (outcome === 'ok' && reconcileOwed) { reconcileOwed = false; lastReconcile = 0; reconcile(); }
      return club;
    });
    inflight = run; run.finally(() => { if (inflight === run) inflight = null; });
    return run;
  }
  // One active member identity per browser profile. When this window comes back into view, or another tab says it changed the club session, ask the server whose cookie the
  // browser holds. This is READ-ONLY: it never opens a club session and never takes the cookie back. If the cookie is not this member session's (another account signed in,
  // the session was ended in another tab, or the cookie is gone) this page stops acting as that account and the person must sign in again to switch.
  function reconcile() {
    if (token && memberAccess && club === 'pending' && document.visibilityState !== 'hidden') reconcileOwed = true;   // not lost: bridge() asks again as soon as this open settles
    if (!token || !memberAccess || club !== 'ok' || document.visibilityState === 'hidden' || Date.now() - lastReconcile < 1000) return Promise.resolve(club);
    lastReconcile = Date.now(); const gen = generation, sent = token, ctl = new AbortController();
    return exclusive(async () => {
      if (gen !== generation) return club;
      let verdict = null, expired = false;
      try {
        await bounded(async signal => { const c = await upstream('/api/club-session-check', { method: 'POST', headers: { Authorization: `Bearer ${sent}`, Accept: 'application/json' }, credentials: 'same-origin', cache: 'no-store', signal }); expired = c.status === 401 && await sessionInvalid(c, sent, signal); verdict = c.ok ? await c.json().catch(() => null) : null; }, ctl.signal);
      } catch { return club; /* unreachable is not evidence of a change: keep what was verified */ }
      if (gen !== generation) return club;
      if (expired) { sessionEnded(); return club; }
      if (verdict?.ok === true && verdict.bound !== true) identityChanged(verdict.state === 'other' ? 'other' : 'ended');
      return club;
    });
  }
  // The browser's club identity changed under this page. Stop acting as this account: end THIS member session (named by its own Bearer, so it can never end the other account's
  // session or clear its cookie), drop the in-memory credential, and say why. Switching back is an explicit sign-in.
  function identityChanged(kind) {
    const ended = token; generation += 1; reconcileOwed = false; abortBridge(); inflight = null; clearTimeout(retryTimer); retries = 0;
    token = null; memberAccess = false; status = null; club = 'none'; clubHint = kind === 'other';
    notice = kind === 'other' ? 'Another account is now signed in in this browser. This tab has signed out of your account. Sign in again to switch.' : 'Your account was signed out in another tab. Sign in again to continue.';
    document.body.dataset.identityChange = kind; if (ended) endClubFor(ended); emit(); render();
  }
  // Other tabs of this browser learn that the club cookie changed. The message carries no identity and no credential; each tab asks the server for the truth.
  let channel = null; try { channel = 'BroadcastChannel' in window ? new BroadcastChannel('wfc-club-identity') : null; } catch { channel = null; }
  function announce() { try { channel?.postMessage('changed'); } catch { /* best effort */ } }
  if (channel) channel.onmessage = () => { lastReconcile = 0; reconcile(); };
  window.addEventListener('focus', reconcile); document.addEventListener('visibilitychange', reconcile);
  function retryClub() { if (!token || !memberAccess || inflight || club === 'ok' || club === 'pending') return Promise.resolve(club); club = 'none'; return bridge(); }
  async function check(gen = generation, sent = token) {
    if (!sent || !current(gen, sent)) return;
    const { response, body } = await bounded(async signal => { const response = await upstream('/api/membership-status', { headers: { Accept: 'application/json', Authorization: `Bearer ${sent}` }, cache: 'no-store', signal }); return { response, body: await response.json().catch(() => null) }; });
    if (!current(gen, sent)) return;
    if (!response.ok || body?.ok !== true) throw new Error(body?.error || 'MEMBERSHIP_STATUS_FAILED');
    status = body; memberAccess = body.memberAccessAvailable === true; emit(); if (memberAccess) { close(); await bridge(); } else render();
  }
  async function begin(memberId, body) {
    const gen = generation, attempt = ++verificationAttempt;
    const response = await upstream('/api/member-auth-challenge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ memberId, channel: 'PHONE' }) });
    const challenge = await response.json().catch(() => null);
    if (gen !== generation || attempt !== verificationAttempt) return;
    if (!response.ok) throw new Error(challenge?.error || 'CHALLENGE_FAILED'); renderCode(challenge, body, gen, attempt);
  }
  async function verify(challengeId, code) {
    const gen = generation, attempt = ++verificationAttempt;
    const response = await upstream('/api/member-auth-verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challengeId, code }) });
    const body = await response.json().catch(() => null);
    // Verification may have minted a session even after logout or a newer attempt. End just that superseded credential.
    if (gen !== generation || attempt !== verificationAttempt) {
      if (response.ok && body?.sessionToken && body.sessionToken !== token) endClubFor(body.sessionToken);
      return;
    }
    if (!response.ok || !body?.sessionToken) throw new Error(body?.error || 'VERIFY_FAILED');
    const previous = token; generation += 1; reconcileOwed = false; abortBridge(); inflight = null; clearTimeout(retryTimer);
    club = 'none'; clubHint = false; retries = 0; memberAccess = false; status = null;
    if (previous && previous !== body.sessionToken) endClubFor(previous);
    notice = null; token = body.sessionToken; emit(); await check(generation, token);
  }
  function renderCode(challenge, body, gen, attempt) {
    body.innerHTML = ''; const message = document.createElement('p'); message.textContent = 'Enter the 6-digit code sent to your registered phone.';
    const input = document.createElement('input'); input.inputMode = 'numeric'; input.autocomplete = 'one-time-code'; input.maxLength = 6; input.placeholder = '6-digit code';
    const button = document.createElement('button'); button.className = 'primary'; button.textContent = 'Verify and sign in';
    button.onclick = async () => { if (gen !== generation || attempt !== verificationAttempt) return; button.disabled = true; try { const result = verify(challenge.challengeId, input.value); attempt = verificationAttempt; await result; } catch { message.textContent = 'Verification failed. Check the code and try again.'; } finally { button.disabled = false; } };
    body.append(message, input, button); if (challenge.previewCode) { const hint = document.createElement('code'); hint.textContent = `Preview code: ${challenge.previewCode}`; body.appendChild(hint); }
  }
  function recovery(body, subtitle) {
    body.innerHTML = ''; subtitle.textContent = 'Recover your permanent Member Number using the phone supplied with your membership.';
    const contact = document.createElement('input'); contact.placeholder = 'Registered phone number'; contact.autocomplete = 'tel';
    const send = document.createElement('button'); send.className = 'primary'; send.textContent = 'Send recovery code'; const message = document.createElement('p');
    send.onclick = async () => { send.disabled = true; try { const response = await upstream('/api/member-number-recovery-start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contact: contact.value, channel: 'PHONE' }) }); const result = await response.json().catch(() => null); message.textContent = result?.message || 'If this phone is associated with a membership, a verification code will be sent.'; if (result?.challengeId) recoveryCode(body, subtitle, result); } catch { message.textContent = 'Recovery is temporarily unavailable.'; } finally { send.disabled = false; } };
    const back = document.createElement('button'); back.className = 'secondary'; back.textContent = 'Back to sign in'; back.onclick = render; body.append(contact, send, message, back);
  }
  function recoveryCode(body, subtitle, challenge) {
    body.innerHTML = ''; subtitle.textContent = 'Verify your phone to reveal your Member Number.';
    const input = document.createElement('input'); input.placeholder = '6-digit code'; input.inputMode = 'numeric'; input.maxLength = 6; input.autocomplete = 'one-time-code';
    const message = document.createElement('p'), button = document.createElement('button'); button.className = 'primary'; button.textContent = 'Verify and recover Member Number';
    button.onclick = async () => { button.disabled = true; try { const response = await upstream('/api/member-number-recovery-verify', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ challengeId: challenge.challengeId, code: input.value }) }); const result = await response.json().catch(() => null); if (!response.ok || !result?.publicMemberId) throw new Error(); body.innerHTML = ''; subtitle.textContent = 'Member Number recovered.'; const paragraph = document.createElement('p'); paragraph.textContent = `Your Member Number is ${result.publicMemberId}.`; const go = document.createElement('button'); go.className = 'primary'; go.textContent = 'Continue to sign in'; go.onclick = () => { const url = new URL(location.href); url.searchParams.set('memberId', result.publicMemberId); history.replaceState(null, '', url.pathname + url.search); render(); }; body.append(paragraph, go); } catch { message.textContent = 'Verification failed. Check the code and try again.'; } finally { button.disabled = false; } };
    body.append(input, button, message); if (challenge.previewCode) { const hint = document.createElement('code'); hint.textContent = `Preview code: ${challenge.previewCode}`; body.appendChild(hint); }
  }
  function sandboxRequestId(invoiceId) {
    const key = `wfc:sandbox-subscription-request:${invoiceId}`;
    let existing;
    try { existing = localStorage.getItem(key); } catch { throw new Error('DURABLE_REQUEST_ID_STORAGE_UNAVAILABLE'); }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existing || '')) return existing;
    if (typeof crypto.randomUUID !== 'function') throw new Error('SECURE_REQUEST_ID_UNAVAILABLE');
    const created = crypto.randomUUID();
    try { localStorage.setItem(key, created); } catch { throw new Error('DURABLE_REQUEST_ID_STORAGE_UNAVAILABLE'); }
    return created;
  }
  async function paySandbox(invoiceId, message, button, gen, sent) {
    if (!sent || !current(gen, sent)) return;
    button.disabled = true;
    try {
      const response = await upstream('/api/membership-subscription-pay-sandbox', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sent}`, 'X-Request-ID': sandboxRequestId(invoiceId) }, body: JSON.stringify({ invoiceId }) });
      const result = await response.json().catch(() => null);
      if (!current(gen, sent)) return;
      if (!response.ok || result?.ok !== true) throw new Error(result?.error || 'SANDBOX_PAYMENT_FAILED');
      message.textContent = 'Sandbox payment simulated. Refreshing membership status…'; await check(gen, sent);
    } catch (error) { message.textContent = `Sandbox payment failed: ${error.message}`; button.disabled = false; }
  }
  function renderRestricted(body, title, subtitle) {
    title.textContent = 'Membership payment required'; subtitle.textContent = 'Your phone is verified, but member-area access remains disabled until the annual membership invoice is settled.';
    const invoiceId = status?.invoice?.invoiceId || null;
    const invoice = document.createElement('p'); invoice.textContent = `Annual membership invoice: ${invoiceId || 'pending invoice'}.`;
    const unavailable = document.createElement('p'); unavailable.textContent = 'Online subscription payment is not yet certified. No payment has been taken.';
    const out = document.createElement('button'); out.className = 'secondary'; out.textContent = 'Sign out'; out.onclick = signOut; body.append(invoice, unavailable);
    if (status?.sandboxPaymentAvailable === true && invoiceId) {
      const message = document.createElement('p');
      const pay = document.createElement('button'); pay.className = 'primary'; pay.textContent = 'Pay now (sandbox)';
      const gen = generation, sent = token; pay.onclick = () => paySandbox(invoiceId, message, pay, gen, sent);
      body.append(pay, message);
    }
    body.append(out);
  }
  function render() {
    const body = el('auth-modal-body'), title = el('auth-modal-title'), subtitle = el('auth-modal-subtitle'); if (!body || !title || !subtitle) return; body.innerHTML = '';
    if (token && !memberAccess) return renderRestricted(body, title, subtitle);
    title.textContent = 'Member sign in';
    if (notice) { const n = document.createElement('p'); n.setAttribute('role', 'status'); n.textContent = notice; body.appendChild(n); }
    if (!token && endExhausted()) { const retry = document.createElement('button'); retry.id = 'session-end-retry'; retry.className = 'secondary'; retry.textContent = 'Try ending the previous session again'; retry.onclick = retryEnds; body.appendChild(retry); }
    if (!token && clubHint) { subtitle.textContent = 'Your account pages are signed in. To place orders, verify your Member Number and phone again.'; const out = document.createElement('button'); out.className = 'secondary'; out.textContent = 'Sign out'; out.onclick = signOut; const again = document.createElement('button'); again.className = 'primary'; again.textContent = 'Verify to place orders'; again.onclick = () => { clubHint = false; render(); }; body.append(again, out); return; }
    if (memberAccess) { subtitle.textContent = 'You are signed in with your WorkersFoodClub member session.'; const out = document.createElement('button'); out.className = 'secondary'; out.textContent = 'Sign out'; out.onclick = signOut; body.appendChild(out); return; }
    subtitle.textContent = 'Use your WorkersFoodClub Member Number and registered phone. Google is not required.';
    const member = document.createElement('input'); member.placeholder = 'Member Number'; member.autocomplete = 'username'; const requested = new URLSearchParams(location.search).get('memberId'); if (requested) member.value = requested;
    const go = document.createElement('button'); go.className = 'primary'; go.textContent = 'Send phone verification code'; go.onclick = async () => { go.disabled = true; try { await begin(member.value, body); } catch { subtitle.textContent = 'We could not start phone verification. Check your Member Number and registered phone.'; } finally { go.disabled = false; } };
    const forgot = document.createElement('button'); forgot.className = 'secondary'; forgot.textContent = 'Forgot your Member Number?'; forgot.onclick = () => recovery(body, subtitle); body.append(member, go, forgot);
    const join = document.createElement('a'); join.href = '/join'; join.textContent = 'Not a member? Join Food Club'; body.appendChild(join);
  }
  async function restoreClubState() {
    // A reload drops the in-memory member token but not the club cookie. Ask the server which is true, so /app, /account and the homepage agree.
    const gen = generation, attempt = verificationAttempt;
    try { const r = await upstream('/api/me', { credentials: 'same-origin', cache: 'no-store' }); const j = r.ok ? await r.json().catch(() => null) : null; if (j?.user && current(gen, null) && attempt === verificationAttempt) { club = 'ok'; clubHint = true; emit(); } } catch { /* unmounted or offline: stay anonymous */ }
  }
  function init() { restoreClubState(); el('auth-chip')?.addEventListener('click', open); el('auth-modal-close')?.addEventListener('click', close); el('auth-modal')?.addEventListener('click', event => { if (event.target === el('auth-modal')) close(); }); emit(); const query = new URLSearchParams(location.search); if (query.get('auth') === 'member') { open(); if (history.replaceState) { const clean = new URL(location.href); clean.searchParams.delete('auth'); history.replaceState(null, '', clean.pathname + clean.search + clean.hash); } } }
  window.FoodClubAuth = Object.freeze({ budget: Object.freeze({ requestTimeoutMs: REQUEST_TIMEOUT_MS, retryDelayMs: RETRY_DELAY_MS, endDelaysMs: Object.freeze([...END_DELAYS]), slackMs: SLACK_MS, endBudgetMs: (END_DELAYS.length + 1) * REQUEST_TIMEOUT_MS + END_DELAYS.reduce((a, b) => a + b, 0) + SLACK_MS }), retryClub, get clubSession() { return club; }, get hasToken() { return Boolean(token); }, get mode() { return 'WFC_MEMBER_SESSION'; }, get memberAccessAvailable() { return memberAccess; }, get operatorAccessAvailable() { return false; }, get superUserAccessAvailable() { return false; }, signOut });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
})();
